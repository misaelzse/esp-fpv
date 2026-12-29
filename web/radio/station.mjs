// Console view. The viewer and the radio retain ownership of their ports.
// The buttons here forward a gesture to the viewer so a picker keeps user activation.
import {flightStatus} from './bench.mjs';

const $=id=>document.getElementById(id);
const put=(element,value)=>{ if (element.textContent!==value) element.textContent=value; };
const pad=n=>String(n).padStart(2,'0');

// No extrapolation across missing reports. The visible window grows with the
// first minute of a session. The mode trace only changes level on a mode change.
function trend(canvas,low,high,limit,stepped=false) {
  const ctx=canvas.getContext('2d'), values=[];
  const {width:w,height:h}=canvas;
  return (now,value,span,reset)=>{
    if(reset) values.length=0;
    while(values.length && now-values[0].t>span) values.shift();
    ctx.clearRect(0,0,w,h);
    if(!span) return;
    values.push({t:now,value});
    if(!values.some(point=>point.value!=null)) return;
    const scale=high??Math.max(1,...values.map(p=>p.value??0))*1.1;
    const height=n=>h-5-Math.max(0,Math.min(1,(n-low)/(scale-low)))*(h-10);
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#414953';
    ctx.beginPath();
    for(let x=0;x<w;x+=w/4) {ctx.moveTo(x,h);ctx.lineTo(x,h-7);}
    ctx.moveTo(0,h-1);ctx.lineTo(w,h-1);ctx.stroke();
    if(limit!=null) {
      const y=height(limit);
      ctx.beginPath();ctx.setLineDash([7,7]);ctx.strokeStyle='#727d89';
      ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.lineWidth=4;
    ctx.strokeStyle=limit!=null && value!=null && value<limit?'#ffb33d':'#eef4fc';
    let previous=-Infinity,lastY;
    for(const {t,value} of values) {
      if(value==null) {previous=-Infinity;continue;}
      const x=w-4-(now-t)*(w-4)/span, y=height(value);
      if(t-previous>1200) ctx.moveTo(x,y);
      else {
        if(stepped) ctx.lineTo(x,lastY);
        ctx.lineTo(x,y);
      }
      previous=t;lastY=y;
    }
    ctx.stroke();
    if(value!=null) {
      ctx.fillStyle=ctx.strokeStyle;
      ctx.fillRect(w-9,lastY-4,9,8);
    }
  };
}

// Switch the grid only when spare horizontal room can hold all six metrics
// without reducing the video. A wide UVC source can change aspect at runtime.
function fitSideColumn() {
  const screen=$('screen');
  const ratio=parseFloat(getComputedStyle(screen).getPropertyValue('--video-aspect'))||4/3;
  const available=innerWidth-(innerHeight-42-177)*ratio;
  const wide=innerWidth>=1100 && innerHeight>=640 && available>=300;
  document.body.toggleAttribute('data-side',wide);
}

// A faded number is a previous observation, never a current mode or command.
function instruments(tr) {
  const prior=new Map();
  let origin;
  const num=(x,places=0)=>x==null?'—':x.toFixed(places).replace('.',tr(',','.'));
  const label=(x,unit,places)=>x==null?'—':num(x,places)+' '+unit;
  function metric(id,value,unit,line,detail,elapsed) {
    const cell=$(id);
    cell.parentNode.toggleAttribute('data-stale',elapsed!=null);
    put(cell.firstElementChild,value==null?'—':value);
    put(cell.lastElementChild,value==null||!unit?'':' '+unit);
    const text=elapsed!=null ? tr('Hace ','Last ')+Math.max(1,Math.floor(elapsed/1000))+tr(' s',' s ago'):detail;
    put($(line),text||'—');
    if ($(line).title!==text) $(line).title=text||'';
  }
  function previous(name,value,at,now) {
    if (value!=null) {prior.set(name,{value,at});return [value,null];}
    const old=prior.get(name);
    return old && now-old.at<12000 ? [old.value,now-old.at] : [null,null];
  }
  return function update(bench,v,now,throttle) {
    if(origin!==bench?.began || !bench) prior.clear();
    origin=bench?.began;
    const [q,lqAge]=previous('quality',v?.quality,bench?.linkAt,now);
    const [signal,rssiAge]=previous('signal',v?.rssi1??v?.rssi2,bench?.linkAt,now);
    const [voltage,powerAge]=previous('voltage',v?.volts,bench?.batteryAt,now);
    const [amps,ampsAge]=previous('amps',v?.amps,bench?.batteryAt,now);
    const antenna=v?.rssi1!=null ? (v.rssi2!=null ? 'RSSI 2  '+label(v.rssi2,'dBm') : tr('Antena 1','Antenna 1')) :
      v?.rssi2!=null ? tr('Antena 2','Antenna 2') : '';
    const cell=v?.cells && voltage!=null ? v.cells+'S · '+label(voltage/v.cells,'V',2)+tr('/celda','/cell'):'';
    const details=[v?.watts==null?'':label(v.watts,'W',2),v?.mah==null?'':label(v.mah,'mAh')].filter(Boolean);
    metric('benchQuality',q==null?null:num(q),'%','benchSnr',v?.snr==null?'':'SNR  '+label(v.snr,'dB'),lqAge);
    metric('benchRssi',signal==null?null:num(signal),'dBm','benchAerial',antenna,rssiAge);
    metric('benchVoltage',voltage==null?null:num(voltage,2),'V','benchCharge',cell||(v?.percent==null?'':label(v.percent,'%')),powerAge);
    metric('benchMode',v?.mode?.replace(/[!*?]$/,'')||null,'','benchStatus',v?flightStatus(v,tr):'');
    metric('benchAmps',amps==null?null:num(amps,2),'A','benchWatts',details.join(' · '),ampsAge);
    metric('benchThrottle',bench&&throttle!=null?String(throttle):null,'µs','benchAck',
      bench&&throttle!=null?tr('Recibido por USB','USB confirmed'):'');
    put($('benchAttitude'),v?.attitude?.map(x=>label(x,'°')).join(' · ')||'—');
  };
}

export function station(deck,tr,center,stop) {
  const c5=!!$('connect'), blank=$('benchBlank'), history=$('benchHistory');
  const video=$('benchVideoLink'), controller=$('benchPilot'), timer=$('benchClock');
  const log=$('benchLog'), primary=$('benchConnect'), other=$('benchChoose');
  const numbers=instruments(tr);
  const charts=[
    trend($('benchLink'),0,100,60),trend($('benchDbm'),-110,-25),trend($('benchVolts'),3,4.5,3.5),
    trend($('benchStates'),0,2,null,true),trend($('benchCurrent'),0,null),trend($('benchGas'),1000,2000)
  ];
  const sizing=new MutationObserver(fitSideColumn);
  video.firstElementChild.dataset.port=c5?'C5':'USB';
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
    put(controller.firstElementChild,'Radio');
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
    const title=tr('Video','Video');
    put(video.firstElementChild,title);
    const rate=$('rate')?.textContent.trim();
    const status=picture ? rate && rate!=='—'?rate:video.firstElementChild.dataset.port :
      on ? tr('Buscando','Searching') : tr('Sin señal','No signal');
    put(video.lastElementChild,status);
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
        '';
      put($('benchAdvice'),advice);
      put(blank.querySelector('h2'),on?$('screenTitle').textContent.trim() || tr('Buscando video','Looking for video'):
        [tr('Sin señal','No signal'),$('tuned')?.textContent.trim()].filter(Boolean).join(' · '));
    }
    for(const [id,origin] of buttons) {
      const dest=$(id), el=$(origin);
      dest.hidden=!el || el.hidden || (['photo','record'].includes(origin) && !picture);
      if (dest.hidden) continue;
      dest.disabled=el.disabled;
      const caption=el.ariaLabel||el.title||el.textContent.trim();
      if (dest.title!==caption) dest.ariaLabel=dest.title=caption;
      if (origin==='quickLanguage') put(dest,el.textContent.trim());
      if (origin==='channelButton') {
        const text=$('tuned').textContent.trim() || caption;
        const mhz=$('tuned').dataset.mhz;
        put(dest.querySelector('span'),text);
        put(dest.querySelector('small'),mhz && !text.includes(mhz)?mhz+' MHz':'');
      }
      if (origin==='record') {
        const active=el.getAttribute('aria-pressed')==='true';
        dest.setAttribute('aria-pressed',String(active));
        put(dest.querySelector('span'),el.textContent.trim());
      }
    }
  }

  let latest;
  function annunciators(v,local,rx) {
    const clock=new Date().toTimeString().slice(0,8);
    put($('benchTime'),clock);
    const drone=$('benchDrone'), arm=$('benchArm'), notice=$('benchEvent');
    const linked=Boolean(v?.mode || v?.quality!=null || v?.volts!=null);
    const pending=v?.switchUp || v?.arm==='disarming' || v?.arm==='refused';
    const armed=v?.drone==='armed';
    const alarm=armed?'armed':pending || v?.drone==='silent' || $('armSlot').hasAttribute('data-unconfirmed')?'search':'idle';
    const source=state.connected?'ready':state.phase==='search'?'search':'idle';
    const air=linked?'ready':!rx && state.connected && state.transmitting?'search':'idle';
    for(const [el,value] of [[controller,source],[drone,air],[arm,alarm]]) {
      if(el.dataset.state!==value) el.dataset.state=value;
    }
    put(drone.lastElementChild,v?.quality==null?'':v.quality+' %');
    const status=armed ? tr('ARMADO','ARMED') : local ? tr('Simulación local','Local simulation') :
      rx ? tr('Monitor del mando','Radio monitor') : alarm==='search' ? tr('Verificar armado','Check arm status') :
      linked ? tr('Dron enlazado','Drone linked') : air==='search' ? tr('Buscando dron','Searching for drone') :
      state.connected ? tr('Radio conectada','Radio connected') : tr('Sin conexión','Offline');
    if(latest!==status) {
      latest=status;
      put(notice,clock+'  '+status+(linked && v.quality!=null?'  '+v.quality+' %':''));
    }
  }
  function paint({now,rx,v,bench,local,throttle}) {
    const started=bench?.began;
    if(!rx) numbers(bench,v,now,throttle);
    const t=started??startedAt;
    const sec=t==null?0:Math.max(0,Math.floor((now-t)/1000));
    put(timer,pad(Math.floor(sec/60))+':'+pad(sec%60));
    if (now-last>=150) {
      last=now;
      videoState();
      annunciators(v,local,rx);
      const label=local?tr('Simulación local','Local simulation') : rx?tr('Escucha','Listen'):
        state.phase==='search'?tr('Buscando','Searching'):state.phase==='live'?tr('Enlace','Linked'):
        state.connected?'USB':tr('Sin conexión','Offline');
      put($('benchSource'),label);
    }
    if (started==null && sessionAt!=null) {
      for(const chart of charts) chart(now,null,0,true);
      put($('benchWindow'),'60 s');
      sessionAt=undefined;
    }
    if (started!=null && v && (now-stamp>300 || started!==sessionAt)) {
      const mode=v.mode?.replace(/[!*?]$/,'');
      const values=[v.quality,v.rssi1??v.rssi2,v.cells && v.volts!=null?v.volts/v.cells:null,
        !mode?null:mode==='ANGL'?0:mode==='HOR'?1:2,v.amps,throttle];
      const seconds=Math.min(60,Math.max(5,Math.ceil((now-started)/5000)*5));
      put($('benchWindow'),seconds+' s');
      charts.forEach((chart,i)=>chart(now,values[i],seconds*1000,started!==sessionAt));
      sessionAt=started;stamp=now;
    }
  }

  return {setState,paint,select(on) {
    document.body.toggleAttribute('data-console',on);
    if(on) {
      fitSideColumn();
      window.addEventListener('resize',fitSideColumn);
      sizing.observe($('screen'),{attributes:true,attributeFilter:['style']});
    } else {
      sizing.disconnect();
      window.removeEventListener('resize',fitSideColumn);
      document.body.removeAttribute('data-side');
    }
    if(select) { if(on) primary.before(select); else home.after(select); }
    if (!on) {
      expand(false);
      setState({connected:false,phase:'idle',kind:'c3'});
    }
  }};
}
