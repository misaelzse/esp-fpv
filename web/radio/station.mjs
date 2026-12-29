// Console view. The viewer and the radio retain ownership of their ports.
// The buttons here forward a gesture to the viewer so a picker keeps user activation.
import {armTexts} from './arm-texts.mjs';
import {flightStatus} from './bench.mjs';
import {lastStops} from './telemetry.mjs';

const $=id=>document.getElementById(id);
const put=(element,value)=>{ if (element.textContent!==value) element.textContent=value; };
const pad=n=>String(n).padStart(2,'0');

// Open the side column only when there is spare width alongside the picture.
function fitSideColumn() {
  const screen=$('screen');
  const ratio=parseFloat(getComputedStyle(screen).getPropertyValue('--video-aspect'))||4/3;
  const available=innerWidth-(innerHeight-42-177)*ratio;
  const wide=innerWidth>=1100 && innerHeight>=640 && available>=300;
  document.body.toggleAttribute('data-side',wide);
}

export function signalSteps(value) {
  return Number.isFinite(value) ? Math.max(0,Math.min(5,Math.ceil(value/20))) : null;
}

function instruments(tr) {
  const num=(x,places=0)=>x.toFixed(places).replace('.',tr(',','.'));
  const value=(x,unit,places=0)=>x==null?'':num(x,places)+' '+unit;
  const join=items=>items.filter(Boolean).join(' · ');
  const show=(id,text)=>put($(id),text||'—');
  const bars=(id,level)=>{
    const meter=$(id).querySelector('.bars');
    const steps=signalSteps(level),key=steps==null?'':String(steps);
    if(meter.dataset.level===key) return;
    meter.dataset.level=key;
    for(const [i,bar] of Array.from(meter.children).entries()) bar.toggleAttribute('data-lit',steps!=null && i<steps);
  };
  let origin,since;
  return function update(bench,v,now,throttle,feed,rate,commandMs) {
    // Elapsed time belongs to the confirmed interval. A lost mode never leaves a running clock.
    if(!bench || origin!==bench.began || v?.drone!=='armed') since=null;
    origin=bench?.began;
    if(v?.drone==='armed' && bench) since??=now;
    $('benchElapsed').hidden=since==null;
    const sec=Math.floor((now-since)/1000);
    put($('benchElapsed'),since==null?'':pad(Math.floor(sec/60))+':'+pad(sec%60));
    const status=v?.mode ? flightStatus(v,tr) : v?.drone==='silent' ? tr('Sin informe','No report') : '';
    show('benchMode',v?.mode?.replace(/[!*?]$/,''));
    show('benchStatus',status);
    if($('benchStatus').title!==status) $('benchStatus').title=status;
    const cells=v?.cells, volts=v?.volts, perCell=cells>0 && volts!=null;
    const volt=perCell ? volts/cells : volts;
    show('benchVoltage',cells===0?tr('Sin batería','No battery'):value(volt,'V',2));
    put($('benchCell'),perCell?tr('/celda','/cell'):'');
    const pct=cells===0 ? null : v?.percent;
    const battery=$('benchBatteryBar');
    battery.hidden=pct==null;
    if(pct!=null) battery.firstElementChild.style.width=Math.max(0,Math.min(100,pct))+'%';
    put($('benchCharge'),join([cells?cells+'S':'',cells>1?value(volts,'V',2):'',value(pct,'%')]));
    show('benchAmps',value(v?.amps,'A',2));
    put($('benchWatts'),join([value(v?.watts,'W',2),value(v?.mah,'mAh')]));
    show('benchThrottle',throttle!=null && bench ? value((throttle-1000)/10,'%') : '');
    show('benchAttitude',v?.attitude?.map(x=>num(x)+'°').join(' · '));
    $('benchHeat').hidden=v?.temperature==null;
    put($('benchBoardTemp'),join([value(v?.temperature,'°C'),v?.load!=null?'CPU '+value(v.load,'%'):'']));
    put($('benchAck'),commandMs==null?'':tr('Orden ','Command ')+(commandMs<1?'<1 ms':value(commandMs,'ms')));
    const caption=tr('Ida y vuelta por USB a la placa de control','USB round trip to the control board');
    if($('benchAck').title!==caption) $('benchAck').title=caption;
    bars('controlStrength',v?.quality);
    show('benchQuality',value(v?.quality,'%'));
    show('benchRssi',value(v?.rssi1??v?.rssi2,'dBm'));
    put($('benchSnr'),v?.snr==null?'':'SNR '+value(v.snr,'dB'));
    put($('benchAerial'),v?.rssi1!=null && v?.rssi2!=null?'A2 '+value(v.rssi2,'dBm'):
      v?.rssi1!=null?tr('Antena 1','Antenna 1'):v?.rssi2!=null?tr('Antena 2','Antenna 2'):'');
    show('benchReplies',rate?.replace('.',tr(',','.')));
    bars('pictureStrength',feed?.signal);
    show('benchVideoLevel',feed?.signal==null?'':num(feed.signal)+' / 100');
    show('benchChannel',join([feed?.channel,value(feed?.frequency,'MHz')]));
    put($('benchOffset'),value(feed?.offset,'kHz'));
    show('benchResolution',feed?.width && feed.height ? feed.width+' × '+feed.height : '');
    put($('benchFps'),value(feed?.fps,'FPS',1));
    put($('benchSpeed'),value(feed?.kBps,'kB/s'));
    put($('benchDrops'),feed?.device?tr('Descartes ','Discarded ')+(feed.device.full+feed.device.stale):'');
    $('benchC5Temp').hidden=feed?.temperature==null;
    put($('benchC5Temp'),feed?.temperature==null?'':'C5  '+value(feed.temperature,'°C'));
    $('benchReports').hidden=!feed?.device && feed?.temperature==null;
  };
}

export function station(deck,tr,center,stop,videoMeasurements) {
  const c5=!!$('connect'), blank=$('benchBlank'), history=$('benchHistory');
  const video=$('benchVideoLink'), controller=$('benchPilot'), timer=$('benchClock');
  const log=$('benchLog'), primary=$('benchConnect'), other=$('benchChoose');
  const numbers=instruments(tr),dials=gauges(tr),answers=replyRate();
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
  function details(on=false) {
    deck.toggleAttribute('data-more-stats',on);
    $('benchSensors').scrollTop=0;
    $('benchDetails').setAttribute('aria-expanded',String(on));
    put($('benchDetails'),on?tr('Cerrar','Close'):tr('Detalles','Details'));
  }
  $('benchDetails').onclick=()=>{center();details(!deck.hasAttribute('data-more-stats'));};
  function expand(show) {
    details();
    history.hidden=!show;
    document.body.toggleAttribute('data-history',show);
    log.setAttribute('aria-expanded',String(show));
  }
  log.onclick=()=>{center();expand(history.hidden);};
  const select=$('cameraInput'), home=document.createComment('camera input');
  if (select) select.before(home);
  const aborts=[];
  let startedAt, last=-Infinity, state, previousArm, previousDrone, previousMode;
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
    const status=picture?tr('Conectado','Connected'):on?tr('Buscando','Searching'):tr('Sin señal','No signal');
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
    put($('benchTime'),new Date().toTimeString().slice(0,8));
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
    put(drone.lastElementChild,linked?tr('Enlace','Linked'):air==='search'?tr('Buscando','Searching'):'');
    const status=local ? tr('Simulación local','Local simulation') :
      rx ? tr('Monitor del mando','Radio monitor') : alarm==='search' ? tr('Verificar armado','Check arm status') :
      linked ? tr('Dron enlazado','Drone linked') : air==='search' ? tr('Buscando dron','Searching for drone') :
      radioReady() ? tr('Radio conectada','Radio connected') : state.connected ? tr('Verificando USB','Checking USB') : tr('Sin conexión','Offline');
    if(latest!==status) {
      latest=status;
      put(notice,status);
    }
  }
  function paint({now,rx,v,bench,local,throttle,commandMs}) {
    const started=bench?.began;
    deck.toggleAttribute('data-c5',c5);
    // Keep all arm indicators in the same frame as the switch. This also
    // expires a missing mode immediately, independent of the gauges' clock.
    const update=now-last>=150 || v?.arm!==previousArm || v?.drone!==previousDrone || v?.mode!==previousMode;
    if(!rx && update) {
      const feed=videoMeasurements?.(now);
      numbers(bench,v,now,throttle,feed,answers(bench,now),commandMs);
      dials(v,now,started);
      put($('benchWindow'),tr('Historial','History'));
      if (document.body.hasAttribute('data-side') && history.hidden && deck.hasAttribute('data-more-stats')) details();
      put($('benchDetails'),deck.hasAttribute('data-more-stats')?tr('Cerrar','Close'):tr('Detalles','Details'));
    }
    const t=started??startedAt;
    const sec=t==null?0:Math.max(0,Math.floor((now-t)/1000));
    put(timer,pad(Math.floor(sec/60))+':'+pad(sec%60));
    if (update) {
      last=now;
      previousArm=v?.arm;
      previousDrone=v?.drone;
      previousMode=v?.mode;
      annunciators(v,local,rx);
      videoState();
      const label=local?tr('Simulación local','Local simulation') : rx?tr('Escucha','Listen'):
        state.phase==='search'?tr('Buscando','Searching'):state.phase==='live'?tr('Activa','Active'):
        radioReady()?'USB':closing()?tr('Cerrando','Closing'):state.connected?tr('Conectando','Connecting'):tr('Sin conexión','Offline');
      put($('benchSource'),label);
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
    moving:Array.from(el.querySelectorAll('.moving'))
  }));
  const transform=(el,value)=>{
    if(el.getAttribute('transform')!==value) el.setAttribute('transform',value);
  };
  function display(index,text,old=false) {
    const d=dials[index];
    d.el.toggleAttribute('data-valid',text!=null);
    d.el.toggleAttribute('data-stale',old);
    put(d.output,text??'—');
  }
  let lang,previous;
  return function render(v,now,origin) {
    const current=tr('es','en'), words=armTexts[current];
    if(lang!==current) {
      lang=current;
      host.ariaLabel=words.units;
      dials.forEach((d,i)=>{
        put(d.caption,words.gauges[i]);
        d.output.ariaLabel=words.gauges[i];
        d.el.title=[words.angles,words.yaw][i];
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
