// Reads the stream of docs/shared-pictures.md, draws it and tells the page what to show.
import {PackedPicture} from './packed-picture.mjs';
import {readRows} from './row-reader.mjs';

const QUIET_MS = 1000;             // an older picture must not look like the present one
const SILENT_MS = 3000;            // the source tells its state every second, so the way to it is broken
const KEY_MS = 2000;
const CHECK_MS = 200;
const RETRY_MS = [500, 1000, 2000];
const LEAST_PAUSE_MS = 13;         // a screen of 120 Hz needs no second drawing: the source sends every 8 ms
const SHARING_ENDED = 1001;

export class SharedReader {
  // `tell` gets {shown, channel, strength}: the name of a text, or 'picture', and the channel and its signal.
  constructor(shader, address, tell) {
    Object.assign(this, {shader, address, tell});
    this.picture = new PackedPicture();
    this.socket = this.timer = this.status = null;
    this.failures = this.frame = this.drawnAt = this.bytes = this.heardAt = 0;
    this.visible = false;
    this.rowAt = -Infinity;
    this.problem = '';               // 'lost' or 'ended'
    this.told = '';
    setInterval(() => this.look(), CHECK_MS);
  }

  show(visible) {
    this.visible = visible;
    if (this.problem === 'ended') return;
    clearTimeout(this.timer);
    if (visible) {
      if (!this.socket) this.connect();
      return;
    }
    this.socket?.close(1000);
    this.socket = null;
    this.rowAt = -Infinity;
    this.look();
  }

  connect() {
    const socket = new WebSocket(new URL('stream', this.address.replace(/^http/, 'ws')));
    socket.binaryType = 'arraybuffer';
    socket.onmessage = ({data}) => {
      if (this.socket !== socket) return;
      this.heardAt = performance.now();
      this.failures = 0;
      this.problem = '';
      if (typeof data === 'string') this.hear(data);
      else this.receive(new Uint8Array(data));
    };
    socket.onclose = ({code}) => { if (this.socket === socket) this.closed(code); };
    this.socket = socket;
    this.heardAt = performance.now();
    this.status = null;
    this.bytes = 0;
  }

  async closed(code) {
    this.socket = null;
    this.rowAt = -Infinity;
    this.problem = code === SHARING_ENDED ? 'ended' : 'lost';
    this.look();
    if (this.problem === 'lost' && await this.keyIsOver()) {
      this.problem = 'ended';
      this.look();
    }
    if (this.problem === 'ended' || this.socket || !this.visible) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)]);
  }

  // A socket does not tell why it was refused, but the page has the same key.
  keyIsOver() {
    const patience = new AbortController();      // without a network the question can stay open for a minute
    const timer = setTimeout(() => patience.abort(), KEY_MS);
    return fetch(this.address, {cache: 'no-store', signal: patience.signal})
      .then(answer => answer.status === 404, () => false)
      .finally(() => clearTimeout(timer));
  }

  // A phone that comes back into reach is not told that its connection is gone.
  giveUp() {
    const socket = this.socket;
    this.closed();
    socket.close();
  }

  hear(text) {
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (message?.type !== 'status') return;
    this.status = message;
    this.report();
    this.look();
  }

  receive(bytes) {
    this.bytes += bytes.length;
    if (!readRows(bytes, this.picture)) return;
    this.rowAt = performance.now();
    this.look();
    if (!this.frame) this.frame = requestAnimationFrame(time => this.paint(time));
  }

  paint(time) {
    this.frame = 0;
    if (time - this.drawnAt < LEAST_PAUSE_MS) {
      this.frame = requestAnimationFrame(later => this.paint(later));
      return;
    }
    this.drawnAt = time;
    this.shader.draw(this.picture);
    this.report();
  }

  // Tells the source how much has arrived. It sends no more than a little ahead of that.
  report() {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({type: 'seen', bytes: this.bytes}));
  }

  shown() {
    if (this.problem) return this.problem;
    const state = this.status?.state ?? 'waiting';
    if (state !== 'picture') return state;
    return performance.now() - this.rowAt < QUIET_MS ? 'picture' : 'waiting';
  }

  look() {
    if (this.socket && performance.now() - this.heardAt > SILENT_MS) {
      this.giveUp();
      return;
    }
    const view = {shown: this.shown(), channel: this.status?.channel ?? null, strength: this.status?.signal ?? null};
    const told = JSON.stringify(view);
    if (told === this.told) return;
    if (view.shown !== 'picture') this.picture.clear();   // what comes next begins with black
    this.told = told;
    this.tell(view);
  }
}
