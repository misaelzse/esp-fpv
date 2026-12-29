// Console view. The viewer and the radio retain ownership of their ports.
// The buttons here forward a gesture to the viewer so a picker keeps user activation.
const $=id=>document.getElementById(id);
const put=(element,value)=>{ if (element.textContent!==value) element.textContent=value; };
const pad=n=>String(n).padStart(2,'0');

function trend(canvas,low,high) {
  const ctx=canvas.getContext('2d');
  const values=[];
  const {width:w,height:h}=canvas;
  return (now,value,reset)=>{
    if (reset) values.length=0;
    while (values.length && now-values[0].t>60000) values.shift();
    values.push({t:now,value});
    ctx.clearRect(0,0,w,h);
    ctx.lineWidth=1;
    ctx.strokeStyle='#454a52';
    ctx.beginPath();
    for(let x=0;x<w;x+=w/4) {ctx.moveTo(x,h);ctx.lineTo(x,h-5);}
    ctx.moveTo(0,h-1);ctx.lineTo(w,h-1);ctx.stroke();
    ctx.beginPath();
    ctx.lineWidth=2.4;
    ctx.strokeStyle='#ffb33d';
    let previous=-Infinity;
    for (const {t,value} of values) {
      if (value==null) {previous=-Infinity;continue;}
      const x=w-(now-t)*w/60000;
      const y=h-3-Math.max(0,Math.min(1,(value-low)/(high-low)))*(h-6);
      if(t-previous>1200) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
      previous=t;
    }
    ctx.stroke();
  };
}

export function station(deck,tr,center,stop) {
  const c5=!!$('connect'), blank=$('benchBlank'), history=$('benchHistory');
  const video=$('benchVideoLink'), controller=$('benchPilot'), timer=$('benchClock');
  const log=$('benchLog'), primary=$('benchConnect'), other=$('benchChoose');
  const volts=trend($('benchVolts'),3,4.5), quality=trend($('benchLink'),0,100);
  const videoLink=()=>$(c5?'connect':!$('startCamera').hidden?'startCamera':'listInputs');
  const connect=()=>{center();videoLink().click();};
  primary.onclick=video.onclick=connect;
  const chooser=()=>$(c5?'chooseVideo':'listInputs');
  other.onclick=()=>{center();chooser()?.click();};
  const buttons=[
    ['benchTune','channelButton'],['benchScan','scanButton'],['benchSnap','photo'],
    ['benchRecord','record'],['benchSettings','settings'],['benchLanguage','quickLanguage'],
  ];
  for(const [dest,origin] of buttons) {
    $(dest).onclick=()=>{
      const el=$(origin);
      if(!el || el.hidden || el.disabled) return;
      center();
      el.click();
    };
  }
  history.append($('telemetryLog'));
  function expand(show) {
    history.hidden=!show;
    document.body.toggleAttribute('data-history',show);
    log.setAttribute('aria-expanded',String(show));
  }
  log.onclick=()=>{center();expand(history.hidden);};
  const select=$('cameraInput'), home=document.createComment('camera input');
  if (select) select.before(home);
  const aborts=[];
  let startedAt, sessionAt, last=-Infinity, stamp=-Infinity, state;
  function setState(next) {
    state=next;
    deck.dataset.phase=state.phase;
    deck.dataset.board=state.kind;
    deck.toggleAttribute('data-session',state.connected);
    deck.toggleAttribute('data-transmitting',state.transmitting);
    deck.toggleAttribute('data-older',state.older);
    controller.firstElementChild.textContent={c3:'C3',esp8266:'8266',c6:'C6'}[state.kind];
    if(!state.connected) startedAt=undefined;
    else startedAt??=performance.now();
    if(state.kind==='c6') expand(false);
    if (state.transmitting && !aborts.length) {
      for (const id of ['drawer','radioDrawer','imageDrawer']) {
        const header=$(id)?.querySelector('.dialogHeader');
        if(!header) continue;
        const btn=document.createElement('button');
        btn.className='flightAbort';btn.type='button';btn.onclick=stop;
        header.prepend(btn);aborts.push(btn);
      }
    }
    for (const btn of aborts) put(btn,tr('Detener','Stop'));
    if (!state.transmitting) for(const btn of aborts.splice(0)) {
      btn.closest('dialog')?.close();btn.remove();
    }
    last=-Infinity;
  }

  function videoState() {
    const picture=document.body.hasAttribute('data-picture');
    const source=document.body.dataset.input;
    const on=source && source!=='idle';
    const target=videoLink(), retry=chooser();
    blank.hidden=picture;
    video.dataset.state=picture?'picture':on?'search':'idle';
    const title=c5?'C5':'USB';
    put(video.firstElementChild,title);
    const rate=$('rate')?.textContent.trim();
    const status=picture ? [rate && rate!=='—'?rate:tr('Video','Video')] :
      [on ? tr('Buscando','Searching') : tr('Sin video','No video')];
    put(video.lastElementChild,status.join(' '));
    const op=target.textContent.trim();
    const caption=c5 && !on && !target.disabled && !/otr|other/i.test(op) ?
      tr('Conectar video','Connect video')+' · C5' : op;
    video.title=video.ariaLabel=caption;
    video.disabled=primary.disabled=target.disabled;
    put(primary.querySelector('span'),caption);
    other.hidden=!retry || retry.hidden || retry===target;
    if (!other.hidden) {other.disabled=retry.disabled;put(other,retry.textContent.trim());}
    if (!picture) {
      const notice=$('notice'), help=$('help'), privacy=$('privacy');
      const advice=notice && !notice.hidden && notice.textContent.trim() || on && help && !help.hidden && help.textContent.trim() ||
        !c5 && !on && !select.value && privacy?.textContent.trim() ||
        (!on && c5 ? tr('ESP32-C5 por USB · 5,8 GHz','ESP32-C5 over USB · 5.8 GHz') : '');
      put($('benchAdvice'),advice);
      put(blank.querySelector('h2'),on?$('screenTitle').textContent.trim() || tr('Buscando video','Looking for video'):
        tr('Sin señal de video','No video signal'));
    }
    for(const [id,origin] of buttons) {
      const dest=$(id), el=$(origin);
      dest.hidden=!el || el.hidden || (['photo','record'].includes(origin) && !picture);
      if (dest.hidden) continue;
      dest.disabled=el.disabled;
      const caption=el.ariaLabel||el.title||el.textContent.trim();
      if (dest.title!==caption) dest.ariaLabel=dest.title=caption;
      if (origin==='quickLanguage') put(dest,el.textContent.trim());
      if (origin==='channelButton') put(dest.querySelector('span'),$('tuned').textContent.trim() || caption);
      if (origin==='record') {
        const active=el.getAttribute('aria-pressed')==='true';
        dest.setAttribute('aria-pressed',String(active));
        put(dest.querySelector('span'),el.textContent.trim());
      }
    }
  }

  function paint({now,rx,v,started,local}) {
    const t=started??startedAt;
    const sec=t==null?0:Math.max(0,Math.floor((now-t)/1000));
    put(timer,pad(Math.floor(sec/60))+':'+pad(sec%60));
    if (now-last>=150) {
      last=now;
      videoState();
      const label=local?tr('Simulación local','Local simulation') : rx?tr('Escucha','Listen'):
        state.phase==='search'?tr('Buscando','Searching'):state.phase==='live'?tr('Enlace','Linked'):
        state.connected?'USB':tr('Sin conexión','Offline');
      put($('benchSource'),label);
    }
    if (started!=null && v && (now-stamp>300 || started!==sessionAt)) {
      volts(now,v.volts,started!==sessionAt);
      quality(now,v.quality,started!==sessionAt);
      sessionAt=started;stamp=now;
    }
  }

  return {setState,paint,select(on) {
    document.body.toggleAttribute('data-console',on);
    if(select) { if(on) primary.before(select); else home.after(select); }
    if (!on) {
      expand(false);
      setState({connected:false,phase:'idle',kind:'c3'});
    }
  }};
}
