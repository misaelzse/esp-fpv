// Time that passes only when a test says so. Takes the place of the timers and the clock of this process.
export class Clock {
  constructor() {
    this.now = 0;
    this.timers = new Map();
    this.next = 1;
    globalThis.setTimeout = (act, wait = 0) => this.add(act, wait, false);
    globalThis.setInterval = (act, wait) => this.add(act, wait, true);
    globalThis.clearTimeout = globalThis.clearInterval = id => this.timers.delete(id);
    Object.defineProperty(performance, 'now', {value: () => this.now, configurable: true});
  }

  add(act, wait, repeats) {
    this.timers.set(this.next, {act, wait, repeats, due: this.now + wait});
    return this.next++;
  }

  // Lets answers of the network arrive between the steps.
  async pass(ms, step = 100) {
    for (const end = this.now + ms; this.now < end;) {
      this.now += step;
      for (const [id, timer] of [...this.timers]) {
        if (timer.due > this.now || !this.timers.has(id)) continue;
        if (timer.repeats) timer.due += timer.wait;
        else this.timers.delete(id);
        timer.act();
      }
      await new Promise(done => setImmediate(done));
    }
  }
}
