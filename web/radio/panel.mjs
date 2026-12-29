import {station} from './station.mjs';
import {Monitor} from './link.mjs';
import {accept, freshState, live} from './protocol.mjs';
import {Transmitter, transmitters} from './transmitter.mjs';
import {layout, receiverView} from './layout.mjs';
import {neutral,modeNumber} from './bench.mjs';
import {telemetryView} from './telemetry-view.mjs';
import {bindInputs} from './sticks.mjs';
import {switchBank} from './aux.mjs';
import {driveSession} from './drive.mjs';
import {armGuard, bindArmSwitch} from './arm-switch.mjs';
import {armTexts} from './arm-texts.mjs';

const labels = {
  idle:['Elegí una placa','Choose a board'],
  select:['Elegí el puerto USB','Choose a USB port'],
  identify:['Comprobando el firmware…','Checking firmware…'],
  closing:['Cerrando el puerto…','Closing port…'],
  busy:['Puerto ocupado o sin permiso','Port busy or permission denied'],
  wrong:['El firmware no coincide con la placa elegida','Firmware does not match the selected board'],
  unpaired:['Falta vincular la placa','Board needs a binding profile'],
  removed:['Se desconectó el USB','USB disconnected'],
  timeout:['La placa dejó de responder','Board stopped responding'],
  ended:['Prueba finalizada','Test complete'],
  watch:['Esperando la radio…','Waiting for the radio…'],
  noReturn:['Radio · Telemetría apagada','Radio · Telemetry off'],
  radio:['Radio · Buscando al dron…','Radio · Waiting for the drone…'],
  air:['Radio y dron en línea','Radio and drone online'],
  mismatch:['El modelo no coincide','Model mismatch'],
  setup:['Enlazar','Link'],
  retrySetup:['No se guardó la frase','Phrase was not saved'],
  saving:['Guardando en la placa…','Saving to the board…'],
  ready:['Perfil guardado · Sin transmitir','Profile saved · Not transmitting'],
  start:['Preparando el enlace…','Preparing link…'],
  search:['Ahora conectá la batería del dron','Now connect the drone’s battery'],
  live:['Mando desarmado','Disarmed controls'],
  notFound:['Sin respuesta del dron','No reply from the drone'],
  padLost:['Mando USB desconectado · Prueba detenida','USB controller disconnected · Test stopped'],
  invalid:['Respuesta USB inesperada','Unexpected USB response'],
  refused:['La placa rechazó la prueba','Board refused the test'],
  unsafe:['Estado de vuelo inesperado','Unexpected flight state'],
  lost:['El dron dejó de responder','Drone stopped responding'],
  paused:['Prueba detenida al salir de la pantalla','Test stopped when screen lost focus'],
  stopped:['Transmisión detenida','Transmission stopped'],
  unsupported:['Este navegador no ofrece Web Serial','Web Serial is unavailable here'],
  playback:['Cerrá la muestra o el archivo primero','Close the sample or file first'],
};
const $ = id => document.getElementById(id);
function put(el, value) { if (el.textContent !== value) el.textContent=value; }

export function setupFlight(videoMeasurements) {
  const {open,badge,panel,deck,tabs,translate}=layout();
  const drawRx=receiverView(panel);
  const supported=Boolean(navigator.serial?.requestPort);
  const roles=Array.from(panel.querySelectorAll('[data-board]'));
  const q=new URLSearchParams(location.search);
  let kind=['c6','esp8266'].includes(q.get('radio')) ? q.get('radio') : 'c3';
  let phase='idle', lang='', playback=false, state=freshState(), animation, painted=0;
  const tr=(es,en) => lang === 'en' ? en : es;
  const receiver=new Monitor(change,(message,now) => accept(state,message,now));
  const tx=new Transmitter(change);
  const preview={moving:true,demand:{...neutral}};
  let consoleOn=false, exiting=false;
  const historyView=telemetryView(deck,{tr,offline:()=>consoleOn && !tx.session && !receiver.session,center:()=>inputs.center()});
  tx.observer=historyView;
  const simulate=()=>consoleOn && !historyView.reviewing && !exiting && !tx.session && !receiver.session && !isRx();
  const target=()=>simulate()?preview:tx.bench;
  const inputs=bindInputs({current:target,active:()=>tx.active || simulate(),deck,
    toggle:cycleMode,stop:reason=>{
      if (tx.session) tx.close(reason);
      else if (simulate()) leaveConsole();
    }});
  const desk=station(deck,tr,()=>inputs.center(),()=>device().close('stopped'),videoMeasurements);
  let previous;
  tx.onEnd=(data,session)=>{
    if(!consoleOn) return;
    if(kind==='c3' && session.bench && !exiting &&
       ['paused','timeout','lost','video','blur','hidden','notFound'].includes(data.reason)) previous=session.port;
    desk.recordEnd(data);
  };
  // Never resume transmitting. Only prepare an already allowed exact handle,
  // after close has released its locks and the neutral tail is complete.
  async function preparePrevious() {
    if(!previous || document.hidden || !document.hasFocus() || tx.session) return;
    const same=previous;
    if(!consoleOn || exiting || playback || kind!=='c3' || !navigator.serial?.getPorts) {previous=null;return;}
    try {
      const ports=await navigator.serial.getPorts();
      if(previous!==same) return;
      previous=null;
      if(!ports.includes(same) || !consoleOn || exiting || kind!=='c3' || playback ||
          document.hidden || !document.hasFocus() || tx.session || historyView.reviewing) return;
      tx.open(navigator.serial,kind,{previous:same,probeModes:true});
    } catch { previous=null; }
  }
  window.addEventListener('focus',preparePrevious);
  const paintAux=switchBank(deck,tx,tr);
  const paintArm=bindArmSwitch($('armSlot'),()=>tx.bench?.flick?.(performance.now()));
  const isRx=() => kind === 'c6';
  // Only the ESP32-C3 has an arm switch, and only in this view.
  const canArm=() => consoleOn && kind === 'c3';
  const device=() => isRx() ? receiver : tx;
  const name=() => isRx() ? 'ESP32-C6' : transmitters[kind].title;
  const age=ms => ms == null ? '—' : ms<1000 ? tr('ahora','now') :
      tr('hace '+Math.floor(ms/1000)+' s',Math.floor(ms/1000)+' s ago');

  const modeButtons=['flightAngle','flightHorizon','flightAir'].map($);
  const choices=()=>canArm() && (simulate() || tx.bench?.modes===3) ? 3 : 2;
  const selectedMode=()=>modeNumber(target()?.demand ?? neutral);
  function showMode() {
    const index=selectedMode();
    const names=['Angle','Horizon','Air'];
    const labels=[tr('Ángulo','Angle'),tr('Horizonte','Horizon'),'Air'];
    const row=$('flightModes');
    row.ariaLabel=tr('Modo de vuelo · M','Flight mode · M');
    for(const [i,b] of modeButtons.entries()) {
      const item=consoleOn ? i : index;
      b.hidden=consoleOn ? i>=choices() : i!==1;
      put(b,labels[item]);
      b.title=b.ariaLabel=tr('Modo '+labels[item]+' ('+names[item]+')',names[item]+' mode');
      b.setAttribute('aria-pressed',String(index===i));
    }
    // The fourth place has no function: neither a mode nor a command belongs to it.
    const spare=$('flightShoulders');
    spare.hidden=!consoleOn || choices()<3;
    spare.title=spare.ariaLabel=tr('L&R · Sin función','L&R · No function');
  }
  function enableModes(enabled) {
    const blocked=!enabled || ['asking','disarming'].includes(tx.bench?.arm);
    for(const button of modeButtons) {
      if(button.disabled!==blocked) button.disabled=blocked;
    }
  }
  function chooseMode(index) {
    const b=target();
    if(!b?.moving || !Number.isInteger(index) || index<0 || index>=choices() ||
       modeButtons[index].disabled || selectedMode()===index) return;
    // Drop held keys, pad acquisition and touches before a new disarmed
    // request. Never turn a mode change into an arm request or throttle cut.
    if (b.arm!=='armed') inputs.center();
    if (b.setMode) {
      if (!b.setMode(index)) return;
    } else {
      b.demand.horizon=index===1;
      b.demand.air=index===2;
      b.requested=undefined;
    }
    inputs.update();
    showMode();
  }
  function cycleMode() {
    const focused=modeButtons.includes(document.activeElement);
    chooseMode((selectedMode()+1)%choices());
    if(consoleOn && focused) modeButtons[selectedMode()].focus({preventScroll:true});
  }
  function change(next) {
    phase=next;
    $('flightSafe').checked=false;
    $('flightStart').disabled=true;
    $('flightSecret').value='';
    if (next!=='live') {
      Object.assign(preview.demand,neutral);
      inputs.reset();
      showMode();
    }
    if (next!=='watch') state=freshState();
    refresh();
    if(previous && !tx.session) void preparePrevious();
  }
  function help(which) {
    if (which==='unsupported') return tr('Usá Chrome o Edge de escritorio por USB, o la app Android.','Use desktop Chrome or Edge over USB, or the Android app.');
    if (which==='playback') return tr('La radio se usa sola o con video en vivo.','Use radio on its own or with live video.');
    if (which==='busy') return tr('Cerrá las demás pestañas o apps que usan el puerto y volvé a elegirlo.','Close other tabs or apps using this port, then choose it again.');
    if (which==='unpaired') return tr('Usá una placa vinculada a tu mando.','Use a board paired to your radio.');
    if (which==='wrong') return tr('No encontré ','Could not find ')+name()+
      tr('. Elegí otro puerto o revisá el firmware.','. Choose a different port or check its firmware.');
    if (['setup','retrySetup','saving'].includes(which)) return tr(
      'Usá la misma frase que tu equipo ELRS. La app solo la envía por USB a esta placa.',
      'Use the same phrase as your ELRS gear. The app only sends it over USB to this board.')+
      (kind==='esp8266' ? tr(' Mantené FLASH presionado al tocar Enlazar y soltalo al terminar.',
                            ' Hold FLASH while tapping Link, then release it when done.') : '');
    if (which==='ready' && kind==='esp8266' && tx.session?.saved)
      return tr('Soltá FLASH. Esperá el aviso para conectar la batería.',
                'Release FLASH. Connect the battery only when prompted.');
    if (which==='ready' && consoleOn && desk.ended) return tr(
      'Desconectá la batería hasta el próximo aviso.',
      'Disconnect the battery until prompted again.');
    if (which==='ready') return tr('Esperá el aviso para conectar la batería.',
        'Connect the drone battery only when prompted.');
    if (which==='search') return tr('Esperando el retorno. Mando en reposo y desarmado.','Waiting for a reply. Controls neutral and disarmed.');
    if (which==='live') return tr('Cambiá el modo para comprobar el retorno del dron.',
      'Change modes to check the aircraft reply.');
    if (which==='notFound') return tr('Desconectá la batería. Volvé a conectar la placa y tocá Iniciar antes de poner la batería.',
      'Disconnect the battery. Reconnect the board and press Start before plugging the battery back in.');
    if (which==='padLost') return tr('Revisá el mando y volvé a iniciar en reposo.','Check the controller and restart with centered sticks.');
    if (which==='watch') return tr('Perfil guardado. Podés dejar el dron quieto.','Profile saved. The drone can stay still.');
    if (which==='lost') return tr('Revisá la vinculación y la alimentación del dron antes de volver a probar.','Check the drone’s binding and power before trying again.');
    if (isRx()) return tr('Conectá solo la C6. Si es nueva, elegí Enlazar para escuchar tu radio y el dron.',
                          'Connect only the C6. If new, choose Link to listen to your radio and drone.');
    return (kind==='esp8266' ? tr('Experimental · CH340. ','Experimental · CH340. ') : '')+
      tr('Conectá por USB. Si es nueva, elegí Enlazar. La radio queda apagada hasta iniciar.', 'Connect over USB. If new, choose Link. Radio stays off until you start.');
  }
  function refresh() {
    const rx=isRx(), connected=!!device().session;
    const show = !supported ? 'unsupported' : playback && !connected ? 'playback' : phase;
    const transmitting=tx.active, canMove=simulate() || phase==='live' && transmitting;
    tabs.hidden=!consoleOn && (connected || playback);
    open.hidden=!connected && !playback;
    $('flightVideo').disabled=!consoleOn || exiting || phase==='closing';
    $('flightTab').disabled=consoleOn;
    $('flightWithVideo').hidden=consoleOn || connected || playback || exiting ||
      !document.body.hasAttribute('data-picture') || !['idle','stopped','wrong','busy'].includes(phase);
    for (const role of roles) {
      role.setAttribute('aria-pressed',String(role.dataset.board===kind));
      role.disabled=connected && role.dataset.board!==kind;
    }
    $('flightHeat').hidden=rx || ['setup','saving','retrySetup'].includes(phase);
    if (!consoleOn) driveView(transmitting || (phase==='closing' && !deck.hidden));
    panel.toggleAttribute('data-listening',rx);
    panel.toggleAttribute('data-watching',phase==='watch');
    $('flightRoles').hidden=transmitting || (consoleOn && connected && !rx);
    $('flightTitle').dataset.board=name();
    $('flightTitle').textContent='Radio · '+(rx?'RX':'TX')+($('flightRoles').hidden || phase==='watch'?' · '+name():'');
    put($('flightState'), show === 'idle' ? rx ? tr('Radio  /  Dron','Radio  /  Drone') : name()+tr(' · Banco',' · Bench') : tr(...labels[show]));
    put($('flightHelp'),help(show));
    if (phase==='ready' && tx.session?.older) {
      put($('flightState'),armTexts[lang].older);
      put($('flightHelp'),armTexts[lang].notes.older);
    }
    if (phase==='live' && tx.bench?.flick) put($('flightState'),armTexts[lang].live);
    const linking=['setup','retrySetup','saving'].includes(phase);
    if (phase==='setup') put($('flightState'),tr(...labels.setup)+' '+name());
    $('flightData').hidden=linking || !(rx || transmitting);
    $('flightReceiver').hidden=!rx;
    $('flightReadings').hidden=!(phase==='watch' || transmitting);
    $('flightActivity').hidden=!rx;
    $('flightDrive').hidden=deck.hidden;
    $('flightPair').hidden=!linking;
    $('flightSave').disabled=phase==='saving';
    $('flightSecret').disabled=phase==='saving';
    $('flightLeft').disabled=$('flightRight').disabled=!canMove;
    showMode();
    enableModes(canMove);
    put($('flightStart'),consoleOn && desk.ended ? tr('Iniciar otra vez','Start again') : tr('Iniciar desarmado','Start disarmed'));
    $('flightSafety').hidden=$('flightStart').hidden=phase!=='ready';
    $('flightConnect').hidden=connected;
    $('flightConnect').disabled=!supported || playback;
    $('flightChoose').hidden=connected || !supported || playback || kind==='esp8266' ||
      !(!consoleOn && navigator.serial?.getPorts || show==='wrong' || show==='busy');
    if (!consoleOn) put($('flightConnect'),tr('Conectar ','Connect ')+name());
    $('flightStop').hidden=!connected;
    $('flightStop').disabled=phase==='closing';
    if (consoleOn) {
      if (tx.active) $('flightStop').setAttribute('aria-keyshortcuts','Escape');
      else $('flightStop').removeAttribute('aria-keyshortcuts');
      desk.setState({phase,kind,connected,name:name(),older:!!tx.session?.older,transmitting});
      $('benchHint').hidden=true;
      $('benchEnd').append($('flightStop'));
      $('flightDrive').hidden=false;
      $('armSlot').hidden=!canArm();
      deck.toggleAttribute('data-monitor',rx);
      deck.toggleAttribute('data-linked',phase==='live' || phase==='watch');
      paintAux();
    }
    put($('flightStop'),transmitting ? tr('Detener','Stop') : consoleOn ? tr('Cerrar radio','Close radio') : tr('Desconectar','Disconnect'));
    $('flightClose').ariaLabel=transmitting ? tr('Detener y cerrar','Stop and close') : tr('Cerrar radio','Close radio');
    $('flightNeutral').disabled=!canMove;
    for (const button of deck.querySelectorAll('[data-method]')) button.disabled=!canMove;
    if (!connected) panel.scrollTop=0;
    historyView.refresh(performance.now(),true);
    paint(performance.now());
    cancelAnimationFrame(animation);
    if (phase==='watch' || transmitting || consoleOn) animation=requestAnimationFrame(loop);
  }
  function loop(now) {
    if (phase!=='watch' && !tx.active && !consoleOn) return;
    if (tx.active || simulate()) inputs.tick(now);
    if (now-painted >= (panel.open || tx.active || consoleOn ? 29:140)) paint(now);
    animation=requestAnimationFrame(loop);
  }
  function paint(now) {
    painted=now;
    const rx=isRx(), v=rx ? live(state,now) : tx.bench?.view(now);
    let tag='Radio';
    if (phase==='watch') {
      const status=!v.radio ? 'watch' : v.ratio===1 ? 'noReturn' : v.match===false ? 'mismatch' : v.rx ? 'air' : 'radio';
      put($('flightState'),tr(...labels[status]));
      tag='C6 · '+(v.match===false ? tr('Modelo','Model') : v.quality!=null ? v.quality+'%' : v.radio ? 'RC' : 'USB');
      if (v.mode) tag+=' · '+v.mode;
    }
    put(open.querySelector('span'),tag);
    put(badge.querySelector('span'),tag);
    const title=tr('Mando y telemetría','Controls and telemetry');
    for (const btn of [open,badge]) {
      btn.ariaLabel=title+(tag==='Radio'?'':' · '+tag);
      btn.title=title;
    }
    if (!panel.open && deck.hidden) return;
    if (rx) drawRx(v.channels,state.history,now);
    put($('flightQuality'),v?.quality==null ? '—' : v.quality+' %');
    put($('flightRatio'),rx && v.ratio>1 ? '1:'+v.ratio : '');
    put($('flightMode'),v?.mode || '—');
    put($('flightModeAge'),rx ? age(v.modeAge) : '');
    const volts=v?.volts==null?'—':v.volts.toFixed(2).replace('.',tr(',','.'))+' V';
    put($('flightPower'),volts);
    put($('flightBatAge'),rx ? age(v.batAge) : '');
    const replies=rx ? state.replies : v?.frames??0;
    const count=replies+(replies===1?tr(' respuesta',' reply'):tr(' respuestas',' replies'));
    put($('flightCount'),rx ? state.rc+' RC  ·  '+count+'  ·  '+state.crsf+' CRSF'
      : count+(v?.arm ? '' : tr(' · Sin armado',' · Disarmed')));
    if (consoleOn) {paintConsole(v);historyView.refresh(now);}
    else if (!deck.hidden) paintDeck(v);
  }
  // Only setup and monitoring use the dialog. While controlling, move the
  // actual buttons over the full-size video and restore them on every exit.
  let switching=false,hadVideoInput=false;
  const moved=[];
  const tools=$('flightMenu');
  function move(name,parent) {
    const el=$(name);
    if (!el) return;
    const anchor=document.createComment(name);
    el.before(anchor);
    moved.push([anchor,el]);
    $(parent).append(el);
  }
  function menu(open) {
    tools.hidden=!open;
    $('flightMore').setAttribute('aria-expanded',String(open));
    if (open) inputs.center();
  }
  $('flightMore').onclick=()=>menu(tools.hidden);
  deck.addEventListener('pointerdown',e=>{
    if (!tools.hidden && !e.target.closest('#flightTools')) menu(false);
  });
  tools.addEventListener('click',e=>{
    if (e.target.closest('button')) { inputs.center();menu(false); }
  },true);
  const modalStops=[];
  const tabsHome=document.createComment('viewer tabs'), panelHome=document.createComment('radio');
  tabs.before(tabsHome);
  panel.before(panelHome);
  function selectConsole(on) {
    $('flightTab').setAttribute('aria-pressed',String(on));
    $('flightVideo').setAttribute('aria-pressed',String(!on));
    document.body.toggleAttribute('data-bench',on);
    deck.toggleAttribute('data-console',on);
    desk.select(on);
    paintAux();
    deck.hidden=!on;
    const url=new URL(location.href);
    if (on) url.searchParams.set('mode','controls');
    else url.searchParams.delete('mode');
    // Sandboxed file viewers can refuse a URL edit. Navigation stays local.
    try { history.replaceState(history.state,'',url); } catch {}
  }
  function enterConsole() {
    if (consoleOn || !deck.hidden || device().session || panel.open || playback) return;
    consoleOn=true;
    $('benchSwitch').append(tabs);
    $('benchBoard').append(panel);
    selectConsole(true);
    panel.show();
    change('idle');
    deck.scrollTop=0;
    deck.tabIndex=-1;
    deck.focus({preventScroll:true});
  }
  async function leaveConsole() {
    if (!consoleOn || exiting || phase==='closing') return;
    exiting=true;
    previous=null;
    inputs.center();
    if (device().session) await device().close('stopped');
    if (panel.open) { switching=true;panel.close(); }
    $('flightStop').removeAttribute('aria-keyshortcuts');
    $('flightActions').append($('flightStop'));
    tabsHome.after(tabs);
    panelHome.after(panel);
    selectConsole(false);
    delete deck.dataset.monitor;
    delete deck.dataset.linked;
    consoleOn=exiting=false;
    change('idle');
    $('flightTab').focus({preventScroll:true});
  }
  $('flightTab').onclick=enterConsole;
  $('flightWithVideo').onclick=()=>{
    if (consoleOn || !panel.open || device().session || playback || exiting || $('flightWithVideo').hidden) return;
    // Once video fills the screen the home tabs are hidden. Move the
    // existing panel to Controls without opening or writing either port.
    switching=true;
    panel.close();
    enterConsole();
  };
  $('flightVideo').onclick=leaveConsole;
  function paintConsole(v) {
    const local=simulate();
    $('benchGuard').hidden=isRx();
    if(!desk.ended) put($('benchGuard'),phase==='search' && v ?
      tr('Conectá la batería · ','Connect battery · ')+v.searchSeconds+' s' :
      armGuard(v,lang));
    const bench=tx.active ? tx.bench : null;
    if (canArm()) paintArm(v,tx.session?.older,lang);
    desk.paint({rx:isRx(),now:painted,bench,local,v:bench?v:null,throttle:historyView.throttle(painted),
      commandMs:bench && painted-tx.session?.ackAt<300 ? tx.session.commandMs : null});
    paintAux();
    if (isRx()) return;
    const rest=armTexts[lang].rest, label=v?.arm==='armed'?rest.armed:rest.key;
    put($('flightNeutral').firstElementChild,rest.key);
    if($('flightNeutral').ariaLabel!==label) $('flightNeutral').ariaLabel=label;
    const d=target()?.demand ?? neutral;
    for (const channel of ['roll','pitch','yaw','throttle']) {
      const out=$('bench-'+channel), text=String(d[channel]);
      if (out.textContent===text) continue;
      put(out,text);
      out.parentNode.querySelector('.meter b').style.width=(d[channel]-1000)/10+'%';
    }
    put($('benchAux'),'AUX1  '+(v?.switchUp?'2000':'1000')+'  ·  AUX2  '+(1000+modeNumber(d)*500)+'  µs');
    paintFeedback(v,local);
  }
  function driveView(on) {
    if (on===!deck.hidden) return;
    deck.hidden=!on;
    document.body.toggleAttribute('data-bench',on);
    menu(false);
    if (on) {
      switching=panel.open;
      if (switching) panel.close();
      move('flightReadings','flightTelemetry');
      move('flightFeedback','flightMessage');
      move('flightStop','flightStrip');
      $('flightStop').setAttribute('aria-keyshortcuts','Escape');
      for (const id of ['photo','record']) move(id,'flightTools');
      for (const id of ['settings','channelButton','scanButton','findButton','imageButton','fastVideo','detailVideo','sharpVideo','fitButton'])
        move(id,'flightMenu');
      for (const id of ['drawer','radioDrawer','imageDrawer']) {
        const header=$(id)?.querySelector('.dialogHeader');
        if (!header) continue;
        const button=document.createElement('button');
        button.className='flightAbort';button.type='button';
        button.textContent=tr('Detener','Stop');
        button.onclick=()=>tx.close('stopped');
        header.prepend(button);
        modalStops.push(button);
      }
      $('flightStop').focus({preventScroll:true});
    } else {
      for (const b of modalStops.splice(0)) {
        const dialog=b.closest('dialog');
        if (dialog?.open) dialog.close();
        b.remove();
      }
      for (const [anchor,el] of moved.splice(0)) anchor.replaceWith(el);
      $('flightStop').removeAttribute('aria-keyshortcuts');
      if (!document.hidden && !panel.open) panel.showModal();
    }
  }
  function paintDeck(v) {
    deck.dataset.phase=phase;
    const video=document.body.hasAttribute('data-picture');
    $('flightTools').hidden=!video;
    if (!video) menu(false);
    deck.toggleAttribute('data-sizes',!!$('quality') && !$('quality').hidden);
    const videoInfo=['tuned','strength','rate'].map(id=>$(id)?.textContent?.trim()).filter(Boolean);
    put($('flightSignal'),video ? videoInfo.join(' · ') : tr('Sin video','No video'));
    const att=v?.attitude;
    const indicator=$('flightAttitude');
    indicator.toggleAttribute('hidden',!att);
    $('flightTiltValue').hidden=!att;
    if (att) {
      const [roll,pitch]=att;
      $('flightTilt').setAttribute('transform','rotate('+(-roll)+') translate(0 '+Math.max(-44,Math.min(44,pitch))+')');
      put($('flightTiltValue'),tr('Alabeo ','Roll ')+Math.round(roll)+'°  ·  '+tr('Cabeceo ','Pitch ')+Math.round(pitch)+'°');
    }
    paintFeedback(v,false);
  }
  function paintFeedback(v,local) {
    const state=v?.confirmation;
    $('flightConfirm').dataset.value=state||'';
    enableModes(local || phase==='live' && tx.active);
    const label=local ? tr('Simulación','Simulation') : state==='confirmed' ? tr('Confirmado','Confirmed') :
      state==='requested' ? tr('Pedido…','Requested…') : state==='unconfirmed' ? tr('Sin confirmar','Not confirmed') : '—';
    put($('flightConfirm'),label);
    if (phase==='search') put($('flightHelp'),tr('Buscando · Desarmado · ','Searching · Disarmed · ')+v.searchSeconds+' s');
    if (phase==='live' || local) {
      const pad=deck.dataset.input==='pad';
      const handheld=deck.dataset.padType==='Gamepad';
      const status=deck.dataset.pad;
      const text=pad && status!=='active' ? (status==='center' ?
        tr('Centrá los sticks y bajá el gas para tomar el mando.','Center the sticks and lower the throttle to take control.') :
        tr('Mové un stick del mando USB. Después centrá y bajá el gas.','Move a USB stick, then center and lower the throttle.')) :
        help('live');
      $('benchHint').hidden=!consoleOn || !pad || status==='active';
      if (!$('benchHint').hidden) put($('benchHint'),text);
      if (!local) put($('flightHelp'),text);
      put(deck.querySelector('[data-method="pad"]'),handheld ? tr('Mando USB','USB pad') : 'Radio');
    }
  }
  function showPanel() {
    if (!deck.hidden) return;
    if (!panel.open) panel.showModal();
    refresh();
  }
  for (const role of roles) role.onclick=() => {
    if (device().session) return;
    previous=null;
    kind=role.dataset.board;
    change('idle');
  };
  open.onclick=badge.onclick=showPanel;
  function connectBoard(manual) {
    if (historyView.reviewing || playback || !supported || !panel.open || device().session) return;
    previous=null;
    inputs.center();
    if (isRx()) receiver.open(navigator.serial,{allowSetup:true,manual});
    else tx.open(navigator.serial,kind,{manual,probeModes:canArm()});
  }
  $('flightConnect').onclick=()=>connectBoard(false);
  $('flightChoose').onclick=async()=>{
    if (consoleOn && device().session) {
      await device().close(tx.active?'stopped':'idle');
      if (!consoleOn || exiting || device().session) return;
    }
    connectBoard(true);
  };
  $('flightSafe').onchange=e => { $('flightStart').disabled=!e.target.checked; };
  $('flightStart').onclick=() => {
    if (!panel.open || document.hidden || playback || phase!=='ready' || !$('flightSafe').checked) return;
    tx.start(true,navigator.locks,canArm() && !tx.session.older ? driveSession() : undefined);
  };
  $('flightSave').onclick=() => {
    const input=$('flightSecret');
    if (!panel.open || document.hidden || playback || !['setup','retrySetup'].includes(phase)) return;
    const sent=device().save(input.value);
    if (sent) input.value='';
    else {
      put($('flightState'),tr('Usá de 1 a 96 caracteres ASCII.','Use 1 to 96 ASCII characters.'));
      input.focus();
    }
  };
  $('flightSecret').onkeydown=e => {
    if (e.key==='Enter' && !e.isComposing) {
      e.preventDefault();
      $('flightSave').click();
    }
  };
  for(const [i,button] of modeButtons.entries()) {
    button.onclick=()=>consoleOn ? chooseMode(i) : cycleMode();
  }
  const stop=() => device().close(tx.active?'stopped':'idle');
  $('flightStop').onclick=stop;
  $('flightClose').onclick=() => consoleOn ? leaveConsole() : panel.close();
  panel.addEventListener('close',() => {
    $('flightSecret').value='';
    if (switching) { switching=false; return; }
    if (tx.session || receiver.session && phase!=='watch') stop();
  });
  panel.onclick=e => {
    if (consoleOn || e.target!==panel) return;
    const box=panel.getBoundingClientRect();
    if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) panel.close();
  };
  // Browsers can suspend a tab without ever firing another animation frame.
  const pause=() => {
    inputs.center();
    if (tx.active || tx.session?.phase==='lock') tx.close('paused',document.hidden?'hidden':'blur');
    else if (phase==='ready') { $('flightSafe').checked=false; $('flightStart').disabled=true; }
  };
  window.addEventListener('blur',pause);
  document.addEventListener('visibilitychange',() => { if (document.hidden) pause(); });
  window.addEventListener('pagehide',() => { tx.close(); receiver.close(); });
  let initial=true;
  const update=(mode,locale) => {
    const blocked=mode==='sample' || mode==='file';
    // Let the operator explicitly release just the picture while disarmed.
    // USB loss or an arm transition still closes the session as before.
    const videoOnly=consoleOn && desk.releasingVideo && tx.bench?.arm==='disarmed';
    if (!deck.hidden && hadVideoInput && mode==='idle' && tx.active && !videoOnly) tx.close('lost','video');
    hadVideoInput=mode!=='idle' && !blocked;
    if (lang!==locale || playback!==blocked) {
      lang=locale;
      playback=blocked;
      badge.hidden=playback;
      if (playback && device().session) device().close('idle');
      translate(tr);
      showMode();
      refresh();
    }
    if (initial && q.get('mode')==='controls') enterConsole();
    else if (initial && (q.has('radio') || location.hash==='#radio')) showPanel();
    initial=false;
  };
  update.beforePicture=cost=>tx.beforePicture(cost);
  return update;
}
