// Same response as Android ControlFrame. Only roll and pitch are curved.
export function axis(x,horizon) {
  if (!Number.isFinite(x)) return 1500;
  x=Math.min(1,Math.max(-1,x));
  const soft=x*(.6+.4*x*x);
  const t=Math.min(Math.abs(x)/.75,1);
  return 1500+Math.round(200*(horizon ? soft+(x-soft)*t*t*(3-2*t) : soft));
}

// Snapshot adapter for the disarmed bench. No polling, device handles or outputs.
export class GamepadInput {
  #previous = new Map();
  #selected = null;
  #rest = 0;
  #lost = '';

  #read(pad) {
    const {connected, id, index, mapping, axes, timestamp = 0} = pad;
    if (connected !== true || !Number.isSafeInteger(index) || index < 0 ||
        typeof id !== 'string' || !id.trim() || !Number.isFinite(timestamp) || timestamp < 0 ||
        !(Array.isArray(axes) || ArrayBuffer.isView(axes)) || !(axes.length >= 4)) return;
    const model = id.toLowerCase();
    const radio = model === 'betafpv joystick' || model === 'betafpv joystick (vendor: 0483 product: 572b)';
    if (radio ? mapping !== '' : mapping !== 'standard') return;

    // The first four readings are the entire input surface. Do not inspect
    // buttons or auxiliary switch channels, even when acquiring a device.
    const [a,b,c,d] = axes;
    if (![a,b,c,d].every(x => Number.isFinite(x) && Math.abs(x) <= 1)) return;
    const dead = radio ? .06 : .12;
    const stick = x => Math.abs(x) <= dead ? 0 : Math.sign(x)*(Math.abs(x)-dead)/(1-dead);
    // The radio has a non-spring throttle. The gamepad's left stick springs
    // back to zero, so only its upward travel increases throttle.
    const normalized = radio
      ? {yaw:stick(d), throttle:c <= -.92 ? 0 : c < 0 ? (1+c/.92)/2 : (1+c)/2,
         roll:stick(a), pitch:stick(b)}
      : {yaw:stick(a), throttle:Math.max(0,stick(-b)), roll:stick(c), pitch:stick(-d)};
    return {index,id,mapping,length:axes.length,timestamp,name:radio?'Radio':'Gamepad',axes:normalized};
  }

  #continues(previous, current) {
    if (!previous || !current || previous.id !== current.id ||
        previous.mapping !== current.mapping || previous.length !== current.length ||
        previous.timestamp > current.timestamp) return false;
    // Zero means that the provider has not supplied a clock. A repeated
    // positive timestamp can represent a stick being held still.
    return !current.timestamp || previous.timestamp !== current.timestamp ||
      Object.keys(current.axes).every(k => previous.axes[k] === current.axes[k]);
  }

  sample(pads) {
    const available = new Map();
    if (Array.isArray(pads)) for (const pad of pads) {
      if (!pad) continue;
      try {
        const index = pad.index;
        // A duplicated slot cannot identify a unique source.
        available.set(index, available.has(index) ? null : this.#read(pad));
      } catch {
        // Some providers invalidate an input object during disconnection.
      }
    }

    if (this.#selected) {
      const pad = available.get(this.#selected.index);
      if (!this.#continues(this.#selected,pad)) {
        this.#lost = this.#selected.name;
        this.#selected = null;
        this.#rest = 0;
        this.#previous.clear();
        return {state:'lost',name:this.#lost};
      }
      this.#selected = pad;
      if (this.#rest < 2) {
        this.#rest = Object.values(pad.axes).every(x => x === 0) ? this.#rest+1 : 0;
        if (this.#rest < 2) return {state:'center',name:pad.name};
      }
      return {state:'active',name:pad.name,axes:{...pad.axes}};
    }

    // Track each device independently. A stationary, already deflected stick
    // at connection cannot select a controller. Nor can returning it to rest.
    const moving = [];
    for (const pad of available.values()) {
      if (!pad) continue;
      const last = this.#previous.get(pad.index);
      const same = this.#continues(last,pad);
      pad.base = same ? last.base : {...pad.axes};
      for (const [key,value] of Object.entries(pad.axes)) {
        if (!value) pad.base[key] = 0;
        if (Math.abs(value) >= .35 && (value-pad.base[key])*Math.sign(value) >= .3) {
          pad.gesture = key+Math.sign(value);
          moving.push(pad);
          break;
        }
      }
    }
    if (moving.length === 1) {
      const pad = moving[0];
      if (this.#previous.get(pad.index)?.gesture === pad.gesture) {
        this.#selected = pad;
        this.#previous.clear();
        this.#lost = '';
        return {state:'center',name:pad.name};
      }
    } else if (moving.length > 1) {
      // Require a fresh gesture after simultaneous activity on multiple pads.
      for (const pad of moving) {
        pad.base = {...pad.axes};
        delete pad.gesture;
      }
    }
    this.#previous = available;
    return this.#lost ? {state:'lost',name:this.#lost} : {state:'idle',name:''};
  }
}

// Only the two axes of a held pad belong to that pointer. Release is
// immediate, including when a finger goes off-screen or a key is lost.
const directions = {yaw:['KeyD','KeyA'], roll:['ArrowRight','ArrowLeft'], pitch:['ArrowUp','ArrowDown']};
const keys = new Set(['KeyW','KeyS',...Object.values(directions).flat()]);
const rest = {yaw:0,throttle:0,roll:0,pitch:0};
const clamp = (n,minimum=-1) => Math.max(minimum,Math.min(1,n));
export class BenchInputs {
  constructor() { this.reset(); }
  reset() {
    this.held = new Set();
    this.pads = [null,null];
    this.axes = {...rest};
    this.last = null;
  }
  point(side,id,x,y,width) {
    const pad=this.pads[side];
    if (!pad || pad.id!==id || width<=0) return;
    const travel=width*.38;
    const scale=d=>Math.abs(d)<.035 ? 0 : clamp(d);
    const dx=scale((x-pad.x)/travel),dy=(pad.y-y)/travel;
    if (side) {
      this.axes.roll=dx;
      this.axes.pitch=scale(dy);
    } else {
      this.axes.yaw=dx;
      const power=clamp(pad.throttle+dy*.5,0);
      this.axes.throttle=power<=.02 ? 0 : power;
    }
  }
  // Throttle stays where it is while the drone is armed, like the stick of a radio control.
  release(side, throttleStays = false) {
    this.pads[side]=null;
    if (side) this.axes.roll=this.axes.pitch=0;
    else {
      this.axes.yaw=0;
      if (!throttleStays) this.axes.throttle=0;
    }
  }
  tick(now, other = rest, throttleStays = false) {
    // Use a 340 ms ramp for the three axes and 55% of that rate for the throttle.
    const step=this.last===null ? .1 : clamp((now-this.last)/340,0);
    const delta=Math.min(.22,step);
    this.last=this.held.size ? now : null;
    const held=k=>Number(this.held.has(k));
    for (const axis of Object.keys(directions)) {
      if (this.pads[axis==='yaw'?0:1]) continue;
      const [up,down]=directions[axis], drive=held(up)-held(down);
      this.axes[axis]=drive ? clamp(this.axes[axis]+drive*delta) :
        held(up)||held(down) ? 0 : other[axis];
    }
    if (!this.pads[0]) this.axes.throttle=this.lift(held,delta*.55,other,throttleStays);
    return this.axes;
  }
  lift(held, step, other, stays) {
    const now=this.axes.throttle;
    if (held('KeyS')) return stays ? clamp(now-step,0) : 0;
    if (held('KeyW')) return clamp(now+step,0);
    return stays && other===rest ? now : other.throttle;
  }
}
export function bindInputs({current,active,toggle,stop,deck}) {
  const input = new BenchInputs();
  const pads = ['flightLeft','flightRight'].map(id=>document.getElementById(id));
  const dots = pads.map(pad=>pad.querySelector('i'));
  const outputs=pads.map(pad=>document.getElementById(pad.id+'Out'));
  const hints=[...deck.querySelectorAll('[data-key]')];
  let gamepad = new GamepadInput(), source = 'touch', choice = '', prior = '';
  let lastPad = 'idle', wasArmed = false;
  const armed = () => current()?.arm==='armed';
  const bench = () => active() && current()?.moving && !document.hidden && !document.querySelector('dialog[open]:not(#flightPanel)') && current();
  const select = type => {
    source=type;
    if (deck.dataset.input!==type) deck.dataset.input=type;
    for(const el of deck.querySelectorAll('[data-method]'))
      el.setAttribute('aria-pressed',String(el.dataset.method===type));
  };
  function update() {
    const b=current(), a=input.axes;
    const keys=[a.yaw,a.throttle,a.roll,a.pitch,Boolean(b?.demand.horizon)].join('/');
    if (keys===prior) return;
    prior=keys;
    const roll=axis(a.roll,b?.demand.horizon),pitch=axis(a.pitch,b?.demand.horizon);
    const yaw=Math.round(1500+200*a.yaw),throttle=1000+Math.round(((b?.limit ?? 1193)-1000)*a.throttle);
    if (b?.moving) Object.assign(b.demand,{roll,pitch,yaw,throttle});
    dots[0].style.left=(50+38*a.yaw)+'%';
    dots[0].style.top=(88-76*a.throttle)+'%';
    dots[1].style.left=(50+38*a.roll)+'%';
    dots[1].style.top=(50-38*a.pitch)+'%';
    outputs[0].textContent=yaw+' / '+throttle;
    outputs[1].textContent=roll+' / '+pitch;
  }
  const highlight=()=>hints.forEach(el=>el.classList.toggle('on',input.held.has(el.dataset.key)));
  function center() {
    const old=input.pads;
    input.reset();
    gamepad=new GamepadInput();
    lastPad='idle';
    delete deck.dataset.pad;
    delete deck.dataset.padType;
    for(const [i,pad] of pads.entries()) {
      pad.classList.remove('held');
      if(old[i] && pad.hasPointerCapture(old[i].id)) pad.releasePointerCapture(old[i].id);
    }
    prior='';
    update();
    highlight();
  }
  function use(which) {
    if(!bench()) return;
    center();
    choice=which;
    select(which);
  }
  for (const el of deck.querySelectorAll('[data-method]')) el.onclick=()=>use(el.dataset.method);
  function tick(now) {
    if (!bench()) return;
    if (wasArmed && !armed()) center();
    wasArmed=armed();
    let sample;
    // A non-standard or ambiguous gamepad can never override the sticks.
    if (choice==='pad' || (!choice && !input.held.size && !input.pads.some(Boolean))) {
      try { sample=gamepad.sample(navigator.getGamepads?.() || []); }
      catch { sample=gamepad.sample([]); }
      if (sample.state==='lost') {
        center();
        choice=''; select('touch');
        return stop('padLost');
      }
      if (sample.state!==lastPad) {
        lastPad=sample.state;
        deck.dataset.pad=lastPad;
        deck.dataset.padType=sample.name;
        if (lastPad==='center' || lastPad==='active') {
          choice='pad';
          select('pad');
        }
      }
    }
    input.tick(now,sample?.axes,wasArmed);
    update();
  }
  pads.forEach((pad,i)=>{
    pad.onpointerdown=e=>{
      if (e.button!==0 || input.pads[i] || !bench() || pad.disabled) return;
      e.preventDefault();
      if (source==='pad') center();
      choice='touch';select('touch');
      pad.setPointerCapture(e.pointerId);
      input.pads[i]={id:e.pointerId,x:e.clientX,y:e.clientY,throttle:input.axes.throttle};
      pad.classList.add('held');
    };
    pad.onpointermove=e=>{
      if (!input.pads[i] || !bench()) return;
      input.point(i,e.pointerId,e.clientX,e.clientY,pad.clientWidth);
      update();
    };
    pad.onpointercancel=pad.onlostpointercapture=pad.onpointerup=e=>{
      if (input.pads[i]?.id!==e.pointerId) return;
      input.release(i,armed());
      pad.classList.remove('held');
      update();
    };
    pad.oncontextmenu=e=>e.preventDefault();
  });
  const keydown=e=>{
    if (!active()) return;
    const code=e.code;
    if (code==='Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) stop('stopped');
      return;
    }
    // macOS sends no keyup for a key that is released while Command is down.
    if (e.key==='Meta') {
      input.held.clear();
      highlight();
    }
    if (e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return;
    if (code==='KeyR' && current()?.flick) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat && (current().switchUp || bench())) current().flick(performance.now());
      return;
    }
    if (!bench() || !keys.has(code) && code!=='KeyM' && code!=='Space') return;
    e.preventDefault();e.stopImmediatePropagation();
    if (e.repeat) return;
    if (code==='Space') return center();
    if (code==='KeyM') return toggle();
    if (source==='pad') center();
    choice='keys';select('keys');
    input.held.add(code);
    highlight();
    tick(performance.now());
  };
  window.addEventListener('keydown',keydown,true);
  window.addEventListener('keyup',e=>{
    if(!input.held.delete(e.code))return;
    e.preventDefault();highlight();
    if (bench()) tick(performance.now());
    else center();
  },true);
  document.getElementById('flightNeutral').onclick=center;
  return {
    update,center,tick,
    reset(){center();choice='';select(matchMedia('(pointer:fine)').matches?'keys':'touch');},
  };
}
