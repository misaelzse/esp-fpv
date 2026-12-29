// Serial errors that leave the port open, on plain Web Streams.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PortReader} from '../port-reader.mjs';

const bytes = text => new TextEncoder().encode(text);
const text = value => new TextDecoder().decode(value);

// Like Web Serial: after such an error `readable` is a new stream, and after a lost device it is null.
function port(type) {
  const p = {
    streams: 0,
    open() {
      p.readable = new ReadableStream({type, start(input) { p.input = input; }});
      p.streams++;
    },
    fail(name, gone = false) {
      const old = p.input;
      if (gone) p.readable = null; else p.open();
      old.error(new DOMException('', name));
    },
  };
  p.open();
  return p;
}

for (const [title, type, size] of [['byte', 'bytes', 64], ['default', undefined, 64], ['unsized', 'bytes', 0]]) {
  test(`a break and an overrun do not end a ${title} stream`, async () => {
    const p = port(type), reader = new PortReader(p, size);
    p.input.enqueue(bytes('one'));
    assert.equal(text((await reader.read()).value), 'one');
    for (const [i, name] of ['BreakError', 'BufferOverrunError', 'FramingError', 'ParityError'].entries()) {
      const next = reader.read();
      p.fail(name);
      p.input.enqueue(bytes('after'));
      assert.equal(text((await next).value), 'after');
      assert.equal(reader.cuts, i + 1);
    }
    reader.releaseLock();
    assert.equal(p.readable.locked, false);
  });
}

test('a lost device ends the reading', async () => {
  const p = port('bytes'), reader = new PortReader(p, 64), next = reader.read();
  p.fail('NetworkError', true);
  await assert.rejects(next, {name: 'NetworkError'});
});

test('a passing error on a port that is gone ends the reading', async () => {
  const p = port('bytes'), reader = new PortReader(p, 64), next = reader.read();
  p.fail('BreakError', true);
  await assert.rejects(next, {name: 'BreakError'});
});

test('errors without any data between them end the reading', async () => {
  const p = port('bytes'), open = p.open;
  p.open = () => { open(); p.input.error(new DOMException('', 'BreakError')); };
  const reader = new PortReader(p, 64), next = reader.read();
  p.fail('BreakError');
  await assert.rejects(next, {name: 'BreakError'});
  assert.ok(p.streams < 40);
});

test('closing while a read waits takes no new stream', async () => {
  const p = port('bytes'), reader = new PortReader(p, 64), next = reader.read();
  await reader.cancel();
  assert.equal((await next).done, true);
  reader.releaseLock();
  assert.equal(p.streams, 1);
  assert.equal(p.readable.locked, false);
});
