// How the page follows its connection, with a made-up clock, socket and network. Needs no browser.
import assert from 'node:assert/strict';
import {beforeEach, test} from 'node:test';
import {SharedReader} from '../page/shared-reader.mjs';
import {Clock} from './clock.mjs';

const STATUS = JSON.stringify({type: 'status', version: 1, state: 'no_picture', channel: 'R1', mhz: 5658, signal: 72});
let clock, sockets, told, answer, reader;

class Socket {
  static OPEN = 1;
  readyState = 1;
  sent = [];
  constructor() { sockets.push(this); }
  send(text) { this.sent.push(text); }
  close() { this.isClosed = true; }
}

beforeEach(() => {
  clock = new Clock();
  sockets = [];
  told = [];
  answer = () => Promise.resolve({status: 200});
  globalThis.WebSocket = Socket;
  globalThis.fetch = (...words) => answer(...words);
  reader = new SharedReader({draw() {}}, 'http://192.168.1.23:8080/k7m3xq/', view => told.push(view.shown));
  reader.show(true);
});

test('a source that tells its state keeps its connection', async () => {
  for (let second = 0; second < 6; second++) {
    sockets[0].onmessage({data: STATUS});
    await clock.pass(1000);
  }
  assert.equal(sockets.length, 1);
  assert.equal(told.at(-1), 'no_picture');
});

test('a silent connection is given up and opened again', async () => {
  sockets[0].onmessage({data: STATUS});
  await clock.pass(3000);
  assert.equal(sockets.length, 1);
  await clock.pass(1000);
  assert(sockets[0].isClosed);
  assert(told.includes('lost'));
  assert.equal(sockets.length, 2);
  sockets[1].onmessage({data: STATUS});
  await clock.pass(200);
  assert.equal(told.at(-1), 'no_picture');
});

test('a question that nobody answers does not hold up the next attempt', async () => {
  answer = (_, {signal}) => new Promise((_, refuse) => signal.addEventListener('abort', () => refuse(Error('no network'))));
  sockets[0].onclose({code: 1006});
  assert.equal(told.at(-1), 'lost');
  await clock.pass(3000);
  assert.equal(sockets.length, 2);
});

test('a key that is over ends the attempts', async () => {
  answer = () => Promise.resolve({status: 404});
  sockets[0].onclose({code: 1006});
  await clock.pass(5000);
  assert.equal(told.at(-1), 'ended');
  assert.equal(sockets.length, 1);
});

test('a page that is hidden meanwhile stays without a connection', async () => {
  sockets[0].onclose({code: 1006});
  reader.show(false);
  await clock.pass(5000);
  assert.equal(sockets.length, 1);
  reader.show(true);
  assert.equal(sockets.length, 2);
});
