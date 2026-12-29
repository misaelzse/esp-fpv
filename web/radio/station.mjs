// Console view. The viewer and the radio retain ownership of their ports.
// The buttons here forward a gesture to the viewer so a picker keeps user activation.
import {armTexts} from './arm-texts.mjs';
import {flightStatus} from './bench.mjs';
import {lastStops} from './telemetry.mjs';

const $=id=>document.getElementById(id);
const put=(element,value)=>{ if (element.textContent!==value) element.textContent=value; };
const pad=n=>String(n).padStart(2,'0');

// No extrapolation across missing reports. The visible window grows with the
// first minute of a session.
function trend(canvas,low,high,limit) {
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
      else ctx.lineTo(x,y);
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

export function station(deck,tr,center,stop,videoMeasurements) {
  const c5=!!$('connect'), blank=$('benchBlank'), history=$('benchHistory');
  const video=$('benchVideoLink'), controller=$('benchPilot'), timer=$('benchClock');
  const log=$('benchLog'), primary=$('benchConnect'), other=$('benchChoose');
  const numbers=instruments(tr),dials=gauges(tr),answers=replyRate();
  const videoTrend=trend($('benchStates'),0,100);
  const reports=lastStops();
  const recovery=$('benchRecovery');
  const clipboard=$('benchCopy'), copyFromLog=document.createElement('button');
  const copyCaption=()=>tr('Copiar diagnóstico','Copy diagnostics');
  let lastEnd,copiedUntil=0,copied;
  copyFromLog.type='button';
  copyFromLog.hidden=!reports.latest;
  $('telemetryLog').querySelector('.telButtons').append(copyFromLog);
  clipboard.onclick=copyFromLog.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(reports.text());
      copied=tr('Copiado','Copied');
    } catch {
      copied=tr('Seleccioná y copiá','Select and copy');
      const field=document.createElement('textarea');
      field.value=reports.text();field.readOnly=true;
      field.ariaLabel=copyCaption();field.id='benchText';
      deck.append(field);field.focus();field.select();
      field.onblur=()=>field.remove();
    }
    copiedUntil=performance.now()+2200;
    put(clipboard,copied);put(copyFromLog,copied);
  };
  const reasons={
    blur:['La ventana perdió el foco','Window lost focus'],
    hidden:['Pestaña oculta','Tab hidden'],
    paused:['Pausa del navegador','Browser paused'],
    video:['Se cortó el video','Video disconnected'],
    lost:['Sin respuesta del dron','Drone stopped replying'],
    timeout:['Sin respuesta de la placa','Board stopped replying'],
    removed:['USB del control desconectado','Control USB disconnected'],
    padLost:['Mando USB desconectado','Controller disconnected'],
    unsafe:['Estado de vuelo inesperado','Unexpected flight state'],
    notFound:['No se encontró el dron','Drone not found'],
    mismatch:['Modelo incorrecto','Model mismatch'],
    invalid:['Respuesta USB inválida','Invalid USB reply'],
    refused:['La placa rechazó el inicio','Board refused start'],
    wrong:['Firmware incorrecto','Wrong firmware'],
    stopped:['Mando detenido','Controls stopped'],
    ended:['Sesión finalizada','Session ended']
  };
  function recordEnd(data) {
    lastEnd=reports.record({...data,video:data.reason==='video'?'lost':
      document.body.hasAttribute('data-picture')?'picture':document.body.dataset.input==='camera'?'camera':
      document.body.dataset.input==='live'?'connected':'idle'});
    copiedUntil=0;
    copyFromLog.hidden=false;
    latest=null;
  }
  function endUI(picture) {
    const caption=performance.now()<copiedUntil?copied:copyCaption();
    put(clipboard,caption);put(copyFromLog,caption);
    const post=!!lastEnd && state.kind!=='c6';
    const target=picture ? $('benchRetry') : $('benchRadioCard');
    if(radio.parentNode!==target) {
      if(picture) target.append(radio,choose);
      else {disconnect.before(radio);disconnect.after(choose);}
    }
    recovery.hidden=(!post && (!picture || state.connected)) || ['setup','saving','retrySetup'].includes(state.phase);
    clipboard.hidden=!post;
    deck.toggleAttribute('data-recovery',post);
    if(!post) {
      put($('benchWhy'),'Control · '+state.name);
      $('benchNext').hidden=true;
      return false;
    }
    const title=tr(...(reasons[lastEnd.reason]||reasons.ended));
    const duration=(lastEnd.durationMs/1000).toFixed(1).replace('.',tr(',','.'))+' s';
    const gap=lastEnd.reason==='paused'?' · '+lastEnd.maxGapMs+' ms':'';
    put($('benchWhy'),title+gap+' · '+duration);
    put($('benchEvent'),title);
    const again=tr('Sacá la batería del dron. Iniciá y conectala cuando se indique.',
                   'Unplug the drone battery. Start, then reconnect when prompted.');
    const advice=state.phase==='removed' ? tr('Reconectá el USB del control.','Reconnect control USB.') :
      ['busy','wrong','unsupported'].includes(state.phase)?$('flightState').textContent:again;
    const warning=$('armSlot').hasAttribute('data-unconfirmed');
    put($('benchNext'),warning ? $('armNote').textContent+' '+advice : advice);
    recovery.toggleAttribute('data-warning',warning);
    $('benchNext').hidden=state.phase==='ready' && deck.hasAttribute('data-older');
    put($('benchGuard'),advice);
    if(picture) put(radio.children[1],tr('Reconectar','Reconnect'));
    return true;
  }
  let videoId,channelEpoch,videoStamp=-Infinity,videoStart;
  const charts=[
    trend($('benchLink'),0,100,60),trend($('benchDbm'),-110,-25),trend($('benchVolts'),3,4.5,3.5),
    trend($('benchCurrent'),0,null),trend($('benchGas'),1000,2000)
  ];
  const sizing=new MutationObserver(fitSideColumn);
  video.firstElementChild.dataset.port=c5?'C5':'USB';
  const videoLink=()=>$(c5?'connect':!$('startCamera').hidden?'startCamera':'listInputs');
  const chooser=()=>$(c5?'chooseVideo':'listInputs');
  const radio=$('flightConnect'), choose=$('flightChoose'), disconnect=$('benchRadioOff');
  const sources=$('benchSources'), menu=$('benchPortMenu');
  const homes=[radio,choose].map(el=>{
    const mark=document.createComment(el.id);
    el.before(mark);
    return mark;
  });
  const closing=()=>state.phase==='closing';
  const radioReady=()=>state?.connected && !['select','identify','closing'].includes(state.phase);
  const videoOpen=()=>['live','camera'].includes(document.body.dataset.input);
  let anchor,noticeUntil=0,releasingVideo=false;
  function closeMenu(focus=false) {
    if (!anchor) return;
    menu.hidden=true;
    anchor.setAttribute('aria-expanded','false');
    if(focus) anchor.focus({preventScroll:true});
    anchor=null;
  }
  function positionMenu() {
    if(!anchor) return;
    const left=anchor.getBoundingClientRect().left;
    menu.style.left=Math.max(6,Math.min(left,innerWidth-menu.offsetWidth-6))+'px';
  }
  function toggleMenu(button) {
    const same=button===anchor;
    closeMenu();
    if(same) return;
    anchor=button;
    menu.hidden=false;
    menu.ariaLabel=button.title;
    $('benchPortChoose').hidden=button===video && c5 && !$('chooseVideo');
    const mustStop=state.transmitting && (button===controller || $('armSlot').dataset.arm!=='disarmed');
    put($('benchPortEnd'),mustStop ? tr('Detener y desconectar','Stop and disconnect') : tr('Desconectar','Disconnect'));
    button.setAttribute('aria-expanded','true');
    positionMenu();
    $('benchPortEnd').focus({preventScroll:true});
  }
  function outside(event) {
    // WebKit can focus the deck instead of the clicked menu button.
    if(event.type==='focusin' && event.target===deck) return;
    if(anchor && !menu.contains(event.target) && !anchor.contains(event.target)) closeMenu();
  }
  function escape(event) {
    if(event.key==='Escape') closeMenu(true);
    // Always let Escape reach the radio stop handler.
  }
  for(const item of [video,controller]) {
    item.setAttribute('aria-controls',menu.id);
    item.setAttribute('aria-expanded','false');
    item.onclick=()=>{
      const camera=item===video;
      if(camera ? videoOpen() : state.connected) toggleMenu(item);
      else (camera ? primary : radio).click();
    };
  }
  function endVideo() {
    if(!videoOpen()) return;
    if(state.connected) noticeUntil=performance.now()+3500;
    // Only the synchronous close initiated here is deliberate. A later USB
    // fault is always an unexpected loss, even if the port is still closing.
    releasingVideo=true;
    try { videoLink().click(); } finally { releasingVideo=false; }
  }
  $('benchPortEnd').onclick=()=>{
    const target=anchor;
    closeMenu(true);
    if(target===video) endVideo();
    if(target===controller && state.connected) $('flightStop').click();
  };
  $('benchPortChoose').onclick=()=>{
    const target=anchor;
    closeMenu(true);
    if(target===controller && state.connected) choose.click();
    if(target===video && videoOpen()) {
      if(c5) chooser().click();
      else endVideo();
    }
  };
  primary.onclick=()=>{
    if(videoOpen()) endVideo();
    else videoLink().click();
  };
  other.onclick=()=>chooser()?.click();
  disconnect.onclick=()=>{if(state.connected) $('flightStop').click();};
  function card(button,active,busy,model) {
    button.toggleAttribute('data-on',active);
    put(button.children[1],busy || (active ? tr('Conectado','Connected') : tr('Seleccionar','Select')));
    put(button.children[2],active ? tr('Desconectar','Disconnect') : model);
  }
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
    if(state.phase==='start') {lastEnd=null;latest=null;}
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
    const isOpen=videoOpen(),identified=isOpen && (!c5 || target.dataset.link==='connected');
    const connected=radioReady(), both=identified && connected;
    const name=state.name, linking=tr('Conectando…','Connecting…'), ending=tr('Cerrando…','Closing…');
    if((anchor===video && !isOpen) || (anchor===controller && (!state.connected || closing()))) closeMenu();
    blank.hidden=picture;
    blank.querySelector('h2').hidden=!both;
    sources.hidden=both;
    blank.toggleAttribute('data-image',picture);
    video.dataset.state=picture?'picture':on?'search':'idle';
    put(video.firstElementChild,'Video');
    const rate=$('rate')?.textContent.trim();
    const status=picture ? rate && rate!=='—'?rate:video.firstElementChild.dataset.port :
      on ? tr('Buscando','Searching') : tr('Sin señal','No signal');
    put(video.lastElementChild,status);
    const manage=tr('Gestionar ','Manage '), pick=tr('Seleccionar ','Select ');
    video.title=video.ariaLabel=(isOpen?manage:pick)+(c5?'ESP32-C5':tr('capturadora','capture card'));
    controller.title=controller.ariaLabel=(state.connected?manage:pick)+name;
    video.disabled=primary.disabled=target.disabled;
    controller.disabled=state.connected ? closing() : radio.disabled;
    const pending=c5 && ['pending','checking','closing'].includes(target.dataset.link);
    const vidName=c5?'ESP32-C5':tr('Capturadora USB','USB capture');
    card(primary,identified,pending ? target.dataset.link==='closing'?ending:linking :
      !c5 && !identified ? target.textContent.trim() : '',vidName);
    disconnect.hidden=!state.connected;
    disconnect.disabled=closing();
    card(disconnect,connected,closing()?ending:connected?'':linking,name);
    card(radio,false,'',name);
    endUI(picture);
    other.hidden=!retry || retry.hidden || retry===target || c5 && target.dataset.choose!=='true';
    if (!other.hidden) {other.disabled=retry.disabled;put(other,retry.textContent.trim());}
    const notice=$('notice'), help=$('help'), privacy=$('privacy');
    const guide=c5 ? state.kind==='esp8266' ?
      tr('En Chrome, elegí USB JTAG para video y CH340 para control.','In Chrome, choose USB JTAG for video and CH340 for control.') :
      tr('En Chrome, las dos placas pueden aparecer como «USB JTAG/serial debug unit». Elegí un puerto distinto para cada una.',
        'Chrome can list both boards as “USB JTAG/serial debug unit”. Choose a different port for each.') : '';
    const advice=notice && !notice.hidden && notice.textContent.trim() ||
      (['wrong','busy'].includes(state.phase) && $('flightState').textContent.trim()) ||
      (noticeUntil>performance.now() && state.connected && !isOpen && tr('Video desconectado. El control sigue conectado.','Video disconnected. Control remains connected.')) ||
      (!picture && on && help && !help.hidden && help.textContent.trim()) ||
      (!c5 && !on && !select.value && privacy?.textContent.trim()) ||
      (!both && guide) || '';
    put($('benchAdvice'),advice);
    if(!picture && both) put(blank.querySelector('h2'),$('screenTitle').textContent.trim() || tr('Buscando video','Looking for video'));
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
    const source=radioReady()?'ready':state.connected?'search':'idle';
    const air=linked?'ready':!rx && state.connected && state.transmitting?'search':'idle';
    for(const [el,value] of [[controller,source],[drone,air],[arm,alarm]]) {
      if(el.dataset.state!==value) el.dataset.state=value;
    }
    put(drone.lastElementChild,v?.quality==null?'':v.quality+' %');
    const status=armed ? tr('ARMADO','ARMED') : local ? tr('Simulación local','Local simulation') :
      rx ? tr('Monitor del mando','Radio monitor') : alarm==='search' ? tr('Verificar armado','Check arm status') :
      linked ? tr('Dron enlazado','Drone linked') : air==='search' ? tr('Buscando dron','Searching for drone') :
      radioReady() ? tr('Radio conectada','Radio connected') : state.connected ? tr('Verificando USB','Checking USB') : tr('Sin conexión','Offline');
    if(latest!==status) {
      latest=status;
      put(notice,clock+'  '+status+(linked && v.quality!=null?'  '+v.quality+' %':''));
    }
  }
  function paint({now,rx,v,bench,local,throttle}) {
    const started=bench?.began;
    const feed=videoMeasurements?.(now);
    const words=armTexts[tr('es','en')];
    if(videoId!==feed?.session || channelEpoch!==feed?.epoch) {
      videoId=feed?.session;channelEpoch=feed?.epoch;videoStart=now;videoStamp=-Infinity;
      videoTrend(now,null,0,true);
    }
    deck.toggleAttribute('data-c5',c5);
    if(!rx && now-last>=150) {
      const signal=feed?.signal, speed=feed?.kBps;
      const level=$('benchVideoLevel');
      put(level.firstElementChild,signal==null?'—':String(signal));
      put(level.lastElementChild,signal==null?'':' / 100');
      put($('benchSpeed'),speed==null?'—':speed+' kB/s');
      const rate=answers(bench,now);
      const details=[rate?.replace('.',tr(',','.'))||'',feed?.offset!=null?feed.offset+' kHz':'',
        feed?.device?tr('Filas ','Rows ')+(feed.device.full+feed.device.stale):''].filter(Boolean);
      put($('benchExtra'),details.join(' · '));
      const note=[rate?words.replies:'',feed?.device?words.dropped+' '+(feed.device.full+feed.device.stale):'',
        feed?.device?'≈ '+feed.device.equivalents+tr(' imágenes/s por filas',' row equivalents/s'):''].filter(Boolean).join(' · ');
      if($('benchExtra').title!==note) $('benchExtra').title=note;
      const mode=v?.mode?.replace(/[!*?]$/,'')||'—';
      const status=v?.mode?flightStatus(v,tr):'';
      put($('benchFlight').firstElementChild,mode);
      put($('benchFlight').lastElementChild,status);
      if($('benchFlight').title!==status) $('benchFlight').title=status;
    }
    const spanStart=Math.min(started??Infinity,feed?videoStart:Infinity);
    const seconds=Number.isFinite(spanStart)?Math.min(60,Math.max(5,Math.ceil((now-spanStart)/5000)*5)):60;
    if(feed && now-videoStamp>300) {
      videoTrend(now,feed.signal,seconds*1000,false);videoStamp=now;
    }
    put($('benchWindow'),seconds+' s');
    if(!rx) {
      numbers(bench,v,now,throttle);
      dials(v,throttle,now,started,feed);
    }
    const t=started??startedAt;
    const sec=t==null?0:Math.max(0,Math.floor((now-t)/1000));
    put(timer,pad(Math.floor(sec/60))+':'+pad(sec%60));
    if (now-last>=150) {
      last=now;
      annunciators(v,local,rx);
      videoState();
      const label=local?tr('Simulación local','Local simulation') : rx?tr('Escucha','Listen'):
        state.phase==='search'?tr('Buscando','Searching'):state.phase==='live'?tr('Enlace','Linked'):
        radioReady()?'USB':closing()?tr('Cerrando','Closing'):state.connected?tr('Conectando','Connecting'):tr('Sin conexión','Offline');
      put($('benchSource'),label);
    }
    if (started==null && sessionAt!=null) {
      for(const chart of charts) chart(now,null,0,true);
      sessionAt=undefined;
    }
    if (started!=null && v && (now-stamp>300 || started!==sessionAt)) {
      const values=[v.quality,v.rssi1??v.rssi2,v.cells && v.volts!=null?v.volts/v.cells:null,
        v.amps,throttle];
      charts.forEach((chart,i)=>chart(now,values[i],seconds*1000,started!==sessionAt));
      sessionAt=started;stamp=now;
    }
  }

  return {setState,paint,recordEnd,get ended(){return !!lastEnd && state?.kind!=='c6';},get releasingVideo() {return releasingVideo;},select(on) {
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
    if(select) { if(on) sources.before(select); else home.after(select); }
    if(on) {
      radio.replaceChildren(...Array.from(disconnect.children,el=>el.cloneNode(true)));
      disconnect.before(radio);
      disconnect.after(choose);
      document.addEventListener('pointerdown',outside,true);
      document.addEventListener('focusin',outside,true);
      document.addEventListener('keydown',escape,true);
      window.addEventListener('resize',positionMenu);
    } else {
      closeMenu();
      noticeUntil=0;
      recovery.hidden=true;deck.removeAttribute('data-recovery');
      radio.replaceChildren();
      homes[0].after(radio);homes[1].after(choose);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      document.removeEventListener('keydown',escape,true);
      window.removeEventListener('resize',positionMenu);
    }
    if (!on) {
      expand(false);
      setState({connected:false,phase:'idle',kind:'c3'});
    }
  }};
}

// Relative yaw is independent of the control commands. A missing report
// leaves the scale visible and removes its indicator.
export function orientation(attitude) {
  if(!Array.isArray(attitude) || attitude.length!==3 || !attitude.every(Number.isFinite)) return null;
  const [roll,pitch,yaw]=attitude;
  const heading=(yaw%360+360)%360;
  return {bank:-roll,offset:Math.max(-33,Math.min(33,pitch*1.2)),heading,
    text:String(Math.round(heading)%360).padStart(3,'0')+'°'};
}

export function pointerAngle(value,min,max) {
  if(![value,min,max].every(Number.isFinite) || max<=min) return null;
  return -132+264*Math.min(1,Math.max(0,(value-min)/(max-min)));
}

function gauges(tr) {
  const host=$('benchDials'), instructions=$('benchInstructions');
  const dials=Array.from(host.children,el=>({
    el,caption:el.querySelector('figcaption'),output:el.querySelector('output'),detail:el.querySelector('small'),
    min:el.querySelector('.minimum'),max:el.querySelector('.maximum'),
    moving:Array.from(el.querySelectorAll('.moving')),limit:el.querySelector('.limit')
  }));
  const transform=(el,value)=>{
    if(el.getAttribute('transform')!==value) el.setAttribute('transform',value);
  };
  function show(el,on) {
    const state=on?'visible':'hidden';
    if(el.getAttribute('visibility')!==state) el.setAttribute('visibility',state);
  }
  function display(index,text,old=false) {
    const d=dials[index];
    d.el.toggleAttribute('data-valid',text!=null);
    d.el.toggleAttribute('data-stale',old);
    put(d.output,text??'—');
  }
  function dial(index,value,min,max,unit,digits,old=false) {
    const angle=pointerAngle(value,min,max),d=dials[index];
    put(d.min,String(min));put(d.max,String(max).replace('.',tr(',','.'))+([6,7].includes(index)?unit.trim():''));
    d.el.toggleAttribute('data-missing',angle==null);
    if(angle!=null) transform(d.moving[0],'rotate('+angle.toFixed(2)+')');
    display(index,angle==null?null:value.toFixed(digits).replace('.',tr(',','.'))+unit,old);
  }
  let lang,previous;
  return function render(v,throttle,now,origin,feed) {
    const current=tr('es','en'), words=armTexts[current];
    if(lang!==current) {
      lang=current;
      host.ariaLabel=words.units;
      dials.forEach((d,i)=>{
        put(d.caption,words.gauges[i]);
        d.output.ariaLabel=words.gauges[i];
        d.el.title=[words.angles,words.yaw,null,words.signal,words.video,words.complete,null,null,words.boardGas][i]||words.gauges[i];
      });
    }
    if(previous?.origin!==origin || origin==null) previous={origin};
    function keep(key,value) {
      if(value!=null) previous[key]={value,now};
      else if(previous[key] && now-previous[key].now<3000) return previous[key].value;
      return value;
    }
    const a=orientation(keep('attitude',v?.attitude));
    if(!a) transform(dials[1].moving[0],'rotate(0)');
    if(a) {
      transform(dials[0].moving[0],'rotate('+a.bank.toFixed(1)+') translate(0 '+a.offset.toFixed(1)+')');
      transform(dials[0].moving[1],'rotate('+a.bank.toFixed(1)+')');
      transform(dials[1].moving[0],'rotate('+(-a.heading).toFixed(1)+')');
    }
    display(0,a?'':null,!v?.attitude && !!a);
    display(1,a?.text,!v?.attitude && !!a);
    const q=keep('quality',v?.quality), dbm=keep('signal',v?.rssi1??v?.rssi2);
    dial(2,q,0,100,'%',0,q!=null && v?.quality==null);
    dials[2].el.toggleAttribute('data-low',v?.quality!=null && v.quality<60);
    dial(3,dbm,-110,-30,'',0,dbm!=null && v?.rssi1==null && v?.rssi2==null);
    const second=dials[3].el.querySelector('.second');
    const both=v?.rssi1!=null && v?.rssi2!=null;
    if(both) transform(second,'rotate('+pointerAngle(v.rssi2,-110,-30)+')');
    show(second,both);
    dial(4,feed?.signal,0,100,'',0);
    dial(5,feed?.fps,0,60,'',1);
    if(v?.cells===0) delete previous.cell;
    const percent=v?.percent,cell=keep('cell',v?.cells && v?.volts!=null?v.volts/v.cells:null);
    dial(6,cell,3,4.4,' V',2,cell!=null && !(v?.cells && v?.volts!=null));
    put(dials[6].detail,percent!=null?percent+'%':'');
    const hint=percent!=null?words.capacity:words.volts;
    if(dials[6].el.title!==hint) dials[6].el.title=hint;
    const amps=keep('amps',v?.amps);
    const range=amps==null?5:Math.max(5,Math.ceil(Math.abs(amps)/5)*5);
    const watts=v?.watts==null?null:v.watts.toFixed(1).replace('.',tr(',','.'))+' W';
    dial(7,amps,amps<0?-range:0,range,' A',2,amps!=null && v?.amps==null);
    put(dials[7].detail,watts||'');
    dial(8,throttle==null?null:(throttle-1000)/10,0,100,'%',0);
    const mark=dials[8].limit;
    if(v?.limit!=null) transform(mark,'rotate('+pointerAngle(v.limit,1000,2000)+')');
    show(mark,v?.limit!=null);
    const shown=!$('armSlot').hidden && !!v?.ready;
    instructions.hidden=!shown;
    if(shown) {
      for(const [i,name] of ['armNote','armWarning','armLimit'].entries()) {
        put(instructions.children[i],$(name).textContent);
      }
    }
  };
}

// BL and BR share a monotonic count of drone replies. Use a real interval
// rather than counting request acknowledgements or UI updates.
export function replyRate() {
  let origin,since,total,result;
  return (bench,now)=>{
    if(!bench || origin!==bench.began || bench.frames<total) {
      origin=bench?.began;
      since=now;total=bench?.frames;result=null;
    }
    if(!bench) return null;
    const elapsed=now-since;
    if(elapsed>=2000) {
      const perSecond=(bench.frames-total)*1000/elapsed;
      const fraction=Math.round(perSecond*16/250*100);
      result=elapsed>4000?null:perSecond.toFixed(1)+' /s'+(fraction<=100?' · '+fraction+'%':'');
      since=now;total=bench.frames;
    }
    return result;
  };
}
