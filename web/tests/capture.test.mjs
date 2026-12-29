import test from 'node:test';
import assert from 'node:assert/strict';
import {Capture, exportSize} from '../capture.mjs';

test('exportSize scales non-square C5 sizes to 4:3 without shrinking vertical detail', () => {
  assert.deepEqual(exportSize(160, 120, 'usb'), {width: 160, height: 120});
  assert.deepEqual(exportSize(240, 180, 'usb'), {width: 240, height: 180});
  assert.deepEqual(exportSize(320, 240, 'usb'), {width: 320, height: 240});
  assert.deepEqual(exportSize(160, 240, 'usb'), {width: 320, height: 240});
  assert.deepEqual(exportSize(160, 288, 'usb'), {width: 384, height: 288});
  assert.deepEqual(exportSize(240, 240, 'usb'), {width: 320, height: 240});
  assert.deepEqual(exportSize(240, 288, 'usb'), {width: 384, height: 288});
  assert.deepEqual(exportSize(160, 144, 'usb'), {width: 192, height: 144});
  assert.deepEqual(exportSize(320, 288, 'file'), {width: 384, height: 288});
});

test('exportSize keeps native dimensions for UVC camera sources', () => {
  assert.deepEqual(exportSize(1280, 720, 'camera'), {width: 1280, height: 720});
  assert.deepEqual(exportSize(640, 480, 'camera'), {width: 640, height: 480});
});

test('Capture.photo scales 160x240 C5 canvas to 320x240 before exporting PNG', () => {
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  const prevTimeout = globalThis.setTimeout;
  const created = [];
  const draws = [];
  let blobSize = null;
  let downloaded = null;

  try {
    globalThis.window = {MediaRecorder: class {}};
    globalThis.setTimeout = fn => { fn(); return 0; };
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => {};
    globalThis.document = {
      body: {append() {}},
      createElement(tag) {
        if (tag === 'canvas') {
          const c = {
            width: 0,
            height: 0,
            getContext() {
              return {
                imageSmoothingEnabled: false,
                drawImage(src, x, y, w, h) { draws.push({src, x, y, w, h}); },
              };
            },
            toBlob(cb) {
              blobSize = {width: c.width, height: c.height};
              cb(new Blob(['png'], {type: 'image/png'}));
            },
          };
          created.push(c);
          return c;
        }
        return {click() { downloaded = this.download; }, remove() {}};
      },
    };

    const src = {width: 160, height: 240, captureStream() {}};
    const cap = new Capture(src, () => {}, () => assert.fail('unexpected error'));
    cap.photo('usb');

    assert.equal(created.length, 1);
    assert.deepEqual(blobSize, {width: 320, height: 240});
    assert.deepEqual(draws, [{src, x: 0, y: 0, w: 320, h: 240}]);
    assert.match(downloaded, /^esp-fpv-usb-.*\.png$/);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    globalThis.setTimeout = prevTimeout;
  }
});

test('Capture.start records from a 4:3 export canvas for 160x240 and cleans up its copy timer', () => {
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const prevMR = globalThis.MediaRecorder;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  const prevTimeout = globalThis.setTimeout;
  const prevClearTimeout = globalThis.clearTimeout;
  let streamWidth = 0, streamHeight = 0, stoppedTracks = 0, draws = 0;

  class FakeRecorder {
    static isTypeSupported() { return true; }
    constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'video/webm'; }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({data: {size: 16, type: 'video/webm'}});
      this.onstop?.();
    }
  }

  try {
    globalThis.window = {MediaRecorder: FakeRecorder};
    globalThis.MediaRecorder = FakeRecorder;
    globalThis.setTimeout = () => 0;
    globalThis.clearTimeout = () => {};
    URL.createObjectURL = () => 'blob:clip';
    URL.revokeObjectURL = () => {};
    globalThis.document = {
      body: {append() {}},
      createElement(tag) {
        if (tag === 'canvas') {
          const c = {
            width: 0,
            height: 0,
            getContext() { return {drawImage() { draws++; }}; },
            captureStream() {
              streamWidth = c.width;
              streamHeight = c.height;
              return {getTracks() { return [{stop() { stoppedTracks++; }}]; }};
            },
          };
          return c;
        }
        return {click() {}, remove() {}};
      },
    };

    const src = {width: 160, height: 240, captureStream() { assert.fail('should scale before captureStream'); }};
    const cap = new Capture(src, () => {}, () => assert.fail('unexpected error'));
    cap.start('usb');
    assert.equal(streamWidth, 320);
    assert.equal(streamHeight, 240);
    assert(draws >= 1);
    cap.stop();
    assert.equal(stoppedTracks, 1);
    assert.equal(cap.recording, null);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
    globalThis.MediaRecorder = prevMR;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    globalThis.setTimeout = prevTimeout;
    globalThis.clearTimeout = prevClearTimeout;
  }
});
