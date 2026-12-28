// Same response as Android ControlFrame. Only roll and pitch are curved.
export function axis(x,horizon) {
  if (!Number.isFinite(x)) return 1500;
  x=Math.min(1,Math.max(-1,x));
  const soft=x*(.6+.4*x*x);
  const t=Math.min(Math.abs(x)/.75,1);
  return 1500+Math.round(200*(horizon ? soft+(x-soft)*t*t*(3-2*t) : soft));
}

// Each axis springs back on release, including pointer loss and key cancellation.
export function bindStick(el, output, left, current) {
  let owner = null, lastX=0, lastY=0;
  const dot=el.querySelector('i');
  const pressed = new Set();
  const bound = n => Math.min(1,Math.max(-1,n));
  function set(x,y) {
    x=bound(x);
    y=bound(y);
    lastX=x;
    lastY=y;
    const b=current(), horizon=b?.demand.horizon;
    const a=left ? Math.round(1500+x*200) : axis(x,horizon);
    const v=left ? Math.round(1000+(y+1)*96.5) : axis(y,horizon);
    if (b?.moving) {
      if (left) Object.assign(b.demand,{yaw:a, throttle:v});
      else Object.assign(b.demand,{roll:a, pitch:v});
    }
    dot.style.left=(50+38*x)+'%';
    dot.style.top=(50-38*y)+'%';
    output.textContent=a+' / '+v;
  }
  function reset() {
    const old=owner;
    owner=null;
    if (old !== null && el.hasPointerCapture(old)) el.releasePointerCapture(old);
    pressed.clear();
    set(0,left?-1:0);
  }
  function point(event) {
    if (owner !== event.pointerId || el.disabled) return;
    const r=el.getBoundingClientRect();
    set(((event.clientX-r.left)/r.width-.5)/.38,(.5-(event.clientY-r.top)/r.height)/.38);
  }
  el.onpointerdown=e => {
    if (el.disabled || e.button !== 0 || owner !== null || !current()?.moving) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    owner=e.pointerId;
    pressed.clear();
    point(e);
  };
  el.onpointermove=point;
  el.onlostpointercapture=el.onpointerup=el.onpointercancel=e => {
    if (owner === e.pointerId) reset();
  };
  el.oncontextmenu=e => e.preventDefault();
  el.onkeydown=el.onkeyup=e => {
    if (owner !== null || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    if (el.disabled || !current()?.moving) return;
    if (e.type === 'keydown') pressed.add(e.key);
    else pressed.delete(e.key);
    const x=Number(pressed.has('ArrowRight'))-Number(pressed.has('ArrowLeft'));
    const y=Number(pressed.has('ArrowUp'))-Number(pressed.has('ArrowDown'));
    set(x*.5,left ? y>0 ? 0 : -1 : y*.5);
  };
  el.onblur=() => { if (owner === null) reset(); };
  reset();
  reset.recalculate=()=>set(lastX,lastY);
  return reset;
}
