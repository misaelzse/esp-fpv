// A control session in which the drone can arm: DRIVE65 of radio/firmware/src/drive_protocol.h. Arm is a switch. The page
// asks with it, the board checks, and only a report of the drone makes it armed. Telemetry is read as in the bench session.
import {Bench, neutral, modeNumber, modeMatches} from './bench.mjs';

export const benchLimit = 1200; // highest throttle, 20 % of the way
const lastNumber = 99999;       // 1 follows
const commandMs = 40;
const searchMs = 60000;         // the battery of the drone may be connected after the start
const pauseMs = 250;            // the board ends the session after 280 ms without a command
const silenceMs = 1100;         // of the drone. The board waits for 1000 ms
const obeyMs = 1600;            // from the switch going down to the last report of an armed drone

const acknowledgement =
  /^BA2 ([1-9]\d{0,4}) ([01]) ([01]) ([01]) (ready|armed|link|disarm|settle|center|mode|power|slow|limit) \d{1,10}$/;
// A disarmed drone ends its mode with a mark.
const armedReport = /^BF [A-Z]{2,8}$/;
const disarmedMode = /[!*?]$/;

export function driveLine(sequence, value, limit, arm, modes = 2) {
  const {roll, pitch, yaw, throttle, horizon} = value;
  const within = (number, lowest, highest) => Number.isInteger(number) && number >= lowest && number <= highest;
  if ((modes!==2 && modes!==3) || (value.air!==undefined && typeof value.air!=='boolean') ||
      (value.air && (modes!==3 || horizon)) || !within(sequence, 1, lastNumber) || ![roll, pitch, yaw].every(us => within(us, 1000, 2000)) ||
      !within(throttle, 1000, limit) || typeof horizon !== 'boolean' || typeof arm !== 'boolean') throw Error('frame');
  return ['B2', String(sequence).padStart(5, '0'), roll, pitch, yaw, throttle, modeNumber(value), Number(arm)].join(' ') + '\n';
}

const sticksRest = value => ['roll', 'pitch', 'yaw', 'throttle'].every(axis => value[axis] === neutral[axis]);

export class Drive extends Bench {
  #sentArm = false; // in the command that waits for its answer
  #loweredAt = -Infinity;

  constructor(now, limit = benchLimit, modes = 2) {
    super(now);
    this.limit = limit;
    this.modes = modes===3 ? 3 : 2;
    this.arm = 'disarmed'; // or asking, armed, disarming, refused
    this.refusal = '';
    this.objection = 'link'; // what the board waits for before it would arm
    this.raised = false;     // the arm field of the commands
  }

  get switchUp() { return this.arm === 'asking' || this.arm === 'armed'; }

  setMode(index) {
    if (!this.moving || this.reason || !Number.isInteger(index) || index<0 || index>=this.modes ||
        this.arm==='asking' || this.arm==='disarming' || index===modeNumber(this.demand)) return false;
    if (this.arm!=='armed') this.demand={...neutral};
    this.demand.horizon=index===1;
    this.demand.air=index===2;
    this.requested=undefined;
    if (this.arm==='refused' && this.refusal==='mode') {
      this.arm='disarmed';
      this.refusal='';
    }
    return true;
  }

  flick(now) {
    if (this.switchUp) this.#lower(now, 'disarming');
    else if (this.moving) this.#ask(now);
  }
  #ask(now) {
    this.refusal = '';
    if (!sticksRest(this.demand)) this.#refuse(now, 'center');
    else if (!this.#readyMode(now)) this.#refuse(now, 'mode');
    else this.arm = 'asking';
  }
  // Only a fresh matching BF report after the command counts on new
  // firmware. An ACK, a local click or a report from the previous mode cannot.
  #readyMode(now) {
    const selected=modeNumber(this.demand);
    if(this.modes!==3) return selected===0;
    return this.requested===selected && this.modeAt>=this.askedAt &&
      now>=this.modeAt && now-this.modeAt<1600 && this.mode?.endsWith('*') &&
      modeMatches(selected,this.mode);
  }
  #refuse(now, reason) {
    this.#lower(now, 'refused');
    this.refusal = reason;
  }
  #lower(now, state) {
    if (this.raised) this.#loweredAt = now;
    this.raised = false;
    this.arm = state;
    this.demand = {...neutral, horizon:this.demand.horizon, air:this.demand.air};
  }
  stop(reason) {
    super.stop(reason);
    this.raised = false;
    if (this.switchUp) this.arm = 'disarming';
  }

  check(now) {
    if (this.reason) return false;
    if (now < this.lastStep || now - this.lastStep >= pauseMs) this.stop('paused');
    else if (this.waiting && now - this.sentAt >= pauseMs) this.stop('timeout');
    else if (!this.moving && now - this.began >= searchMs) this.stop('notFound');
    else if (this.moving && now - this.replyAt >= silenceMs) this.stop('lost');
    return !this.reason;
  }

  step(now) {
    if (!this.check(now)) return;
    this.lastStep = now;
    if (this.waiting || now - this.sentAt < commandMs) return;
    if (this.arm === 'asking' && !sticksRest(this.demand)) this.#refuse(now, 'center');
    else if (this.arm==='asking' && !this.#sentArm && !this.#readyMode(now)) this.#refuse(now,'mode');
    this.sentAt = now;
    this.waiting = true;
    this.#sentArm = this.raised;
    const sticks = this.#sticks();
    if (this.moving && this.requested !== modeNumber(sticks)) {
      this.requested = modeNumber(sticks);
      this.askedAt = now;
    }
    return this.#command(sticks, this.raised);
  }
  // At rest while the drone has not confirmed yet what the switch asks for.
  #sticks() {
    if (!this.moving) return neutral;
    if (this.arm!=='asking' && this.arm!=='disarming') return this.demand;
    if (this.modes!==3) return neutral;
    return {...neutral, horizon:this.demand.horizon, air:this.demand.air};
  }
  #command(sticks, arm) {
    this.sequence = this.sequence % lastNumber + 1;
    return driveLine(this.sequence, sticks, this.limit, arm, this.modes);
  }
  // Goes out before STOP when the page ends the session. Without a command before it there is nothing to take back.
  lastLine() { return this.sequence ? this.#command(neutral, false) : ''; }

  line(text, now) {
    if (text.startsWith('BA2')) this.#acknowledged(text, now);
    else if (armedReport.test(text)) this.#reportedArmed(text, now);
    else super.line(text, now);
  }
  #reportedArmed(text, now) {
    if (!this.check(now)) return;
    if (!this.raised && now - this.#loweredAt >= obeyMs) return this.stop('unsafe');
    this.mode = text.slice(3);
    this.modeAt = now;
  }
  #acknowledged(text, now) {
    if (!this.check(now)) return;
    const [, number, linked, held, high, answer] = acknowledgement.exec(text) ?? [];
    if (!this.waiting || Number(number) !== this.sequence || held > Number(this.#sentArm) || high > held)
      return this.stop('invalid');
    this.waiting = false;
    if (linked === '0' && this.moving) return this.stop('lost');
    if (linked === '1' && this.links >= 2 && this.quality > 0) this.moving = true;
    this.objection = answer;
    if (this.#sentArm && this.raised) this.#answered(now, held === '1', answer);
    else if (!this.#sentArm) this.#readiness(now, answer);
  }
  // To a command with the switch up. Once a drone is armed, the board only takes the switch back if the drone disarms.
  #answered(now, held, answer) {
    if (held && answer === 'armed') this.arm = 'armed';
    else if (this.arm === 'armed') this.#refuse(now, 'dropped');
    else if (!held || answer !== 'ready') this.#refuse(now, answer);
  }
  // To a command with the switch down. The board counts 300 ms of rest before it is ready.
  #readiness(now, answer) {
    if (this.arm === 'disarming' && this.#obeyed(answer)) this.arm = 'disarmed';
    if (this.arm !== 'asking' || answer === 'center') return;
    if (answer === 'ready' && this.#readyMode(now)) this.raised = true;
    else if (answer === 'ready') this.#refuse(now,'mode');
    else this.#refuse(now, answer);
  }

  // The board names a weak link before a drone that has not reported since the switch went down.
  #obeyed(answer) {
    if (answer === 'link') return this.modeAt > this.#loweredAt && disarmedMode.test(this.mode);
    return answer !== 'disarm';
  }

  // What is known about the drone itself. Armed takes a recent report of it. After the switch went down, disarmed does too.
  #drone(mode) {
    if (this.arm === 'armed') return mode ? 'armed' : 'silent';
    if (this.arm === 'disarming' || this.objection === 'disarm') return 'disarming';
    return this.arm === 'asking' ? 'asking' : 'disarmed';
  }

  view(now) {
    const view = super.view(now);
    const atRest=sticksRest(this.demand);
    const objection=atRest && ['ready','center'].includes(this.objection) && !this.#readyMode(now) ?
      'mode' : this.objection;
    return {...view, atRest, modes:this.modes, arm: this.arm, drone: this.#drone(view.mode), switchUp: this.switchUp, refusal: this.refusal,
      objection, limit: this.limit};
  }
}

// What Transmitter.start needs to open this session.
export const driveSession = (limit = benchLimit) => ({
  command: 'DRIVE65 ' + limit,
  ready: 'DRIVE65 READY 1',
  open: (now,modes) => new Drive(now, limit, modes),
});
