// Only constructed after the USB firmware identified itself. Existing profiles
// are never replaced. A positive USB readback proves storage, not a radio link.
export class Profile {
  #phrase = '';
  constructor(send, notify, complete, fail, allowSetup = true) {
    this.send = send;
    this.notify = notify;
    this.complete = complete;
    this.fail = fail;
    this.allowSetup = allowSetup;
    this.phase = 'query';
  }
  get waiting() { return this.phase === 'empty'; }
  async check() { await this.send('ELRSUID?\n'); }
  save(phrase) {
    if (!this.waiting || typeof phrase !== 'string' ||
        !/^[ -~]{1,96}$/.test(phrase) || !phrase.trim()) return false;
    this.phase = 'confirm';
    this.#phrase = phrase;
    this.notify('saving');
    this.check().catch(() => this.fail('removed'));
    return true;
  }
  async line(value) {
    if (this.phase === 'closed' || this.waiting) return;
    if (this.phase === 'write') {
      if (value === 'OK') {
        this.phase = 'verify';
        return this.check();
      }
      if (!value.startsWith('ERR ')) return this.fail('wrong');
      // Read before offering a retry. Even an error can follow a completed write.
      this.phase = 'retry';
      return this.check();
    }
    if (value === 'ELRSUID SET') {
      const saved = this.phase === 'verify';
      this.close();
      return this.complete(saved);
    }
    if (value !== 'ELRSUID NONE') return this.fail('wrong');
    if (!this.allowSetup) return this.fail('unpaired');
    if (this.phase === 'confirm') {
      this.phase = 'write';
      const phrase = this.#phrase;
      this.#phrase = '';
      return this.send('ELRSPHRASE ' + phrase + '\n');
    }
    const initial = this.phase === 'query';
    this.phase = 'empty';
    this.notify(initial ? 'setup' : 'retrySetup');
  }
  close() {
    this.#phrase = '';
    this.phase = 'closed';
  }
}
