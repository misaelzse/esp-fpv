// The C5 has three relative commands. Sending the key of the *current*
// signal mode a second time goes back to ordinary rows. Never retry a
// relative command if the new mode is unknown.
const keys = new Map([['coded','r'],['fine','q'],['samples','w']]);
export const isLineKey = key => key==='r' || key==='q' || key==='w';
export const signalKind = packet => packet.coded ? packet.fine ? 'fine' : 'coded' : 'samples';
export const lineStatus = /^USBVIDEO on (?:std=(?:NTSC|PAL|\?) )?lines=(coded|fine|samples)(?: |$)/;
const lineRate = /^USBVIDEO_RATE lines=(coded|fine|samples) rows=\d+\b/;
const rowStatus = /^USBVIDEO (?:on (?:std=\S+ depth=[48]bit|\d+x\d+\/\d+ [48]bit)|lines=off)(?: |$)/;
const rowRate = /^USBVIDEO_RATE mode=(?:fast|normal|sharp) auto=[01] test=[01] rows=\d+\b/;

export class SignalMode {
  constructor(receiver) {
    this.rx=receiver;
    this.reset();
  }
  reset() {
    this.mode='rows';
    this.wanted='rows';
    this.pending=null;
    this.failed='';
    this.waitingSince=null;
    this.unsure=false;
    this.restoreBlocked=false;
  }
  get busy() { return this.mode!=='rows' || !!this.pending || this.unsure; }
  get supported() {
    const r=this.rx;
    return r.known && r.confirmed && r.profiles.version>=30 && !r.profiles.test;
  }
  get available() {
    const r=this.rx;
    return this.supported && !r.closed && !r.tuner.busy && !r.tuner.trial &&
      !r.profiles.pending && !this.pending && !this.unsure;
  }
  choose(goal,now) {
    if (!this.available || goal===this.mode || (goal!=='rows' && !keys.has(goal))) return false;
    if (goal!=='rows' && (this.rx.phase!=='video' || this.rx.profiles.failed)) return false;
    this.failed='';
    this.request(goal,now);
    return true;
  }
  request(goal,now) {
    this.wanted=goal;
    this.pending={goal,since:now,queried:false};
    this.waitingSince=null;
    this.rx.send(keys.get(goal==='rows' ? this.mode : goal));
  }
  observe(text,now) {
    // Rate counters can describe the previous second. Use them only to
    // corroborate a pending request, never to switch a settled format.
    const kind=text.match(lineStatus)?.[1] || (this.pending && text.match(lineRate)?.[1]);
    if (kind) this.report(kind,now);
    else if (rowStatus.test(text) || (this.pending && rowRate.test(text))) this.report('rows',now);
  }
  // A complete, CRC-checked payload can confirm the format if the
  // transition message got lost. An old report can arrive before the ACK.
  report(mode,now) {
    if (this.pending && mode!==this.pending.goal) return;
    // Toggling again after a failed restore can put the board straight
    // back into a signal mode. Only rows or a new session unlock it.
    if (this.restoreBlocked && mode!=='rows') return;
    this.restoreBlocked=false;
    const changed=this.mode!==mode;
    this.mode=mode;
    this.pending=null;
    this.unsure=false;
    if (mode==='rows') {
      this.wanted='rows';
      this.waitingSince=null;
    } else if (changed) this.waitingSince=now;
  }
  // Only a real decoded line proves that the host can use the signal.
  painted() { this.waitingSince=null; }
  fallback(now,reason) {
    this.failed=reason;
    this.wanted='rows';
    this.waitingSince=null;
    if(this.mode!=='rows' && this.available) this.request('rows',now);
  }
  tick(now) {
    if(this.rx.closed) return;
    const pending=this.pending;
    if(pending) {
      if(now-pending.since>=3500) {
        this.pending=null;
        this.failed='answer';
        this.wanted='rows';
        this.unsure=true;
        this.restoreBlocked=pending.goal==='rows';
        this.rx.send('T');
      } else if(!pending.queried && now-pending.since>=900) {
        pending.queried=true;
        this.rx.send('T');
      }
      return;
    }
    if(this.mode==='rows' || !this.available) return;
    // Somebody left the receiver in a line mode, or the viewer did not
    // receive a single decodable line. Ordinary rows are the default.
    if(this.wanted==='rows') this.request('rows',now);
    else if(this.waitingSince!==null && now-this.waitingSince>=3200)
      this.fallback(now,'decoder');
  }
  close() {
    if (this.mode!=='rows' && this.supported && !this.pending && !this.unsure)
      this.rx.send(keys.get(this.mode));
  }
}
