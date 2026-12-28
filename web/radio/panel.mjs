import {Monitor} from './link.mjs';
import {accept, freshState, live} from './protocol.mjs';
import {Transmitter, transmitters} from './transmitter.mjs';
import {layout, receiverView} from './layout.mjs';
import {bindStick} from './sticks.mjs';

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
  watch:['Esperando a la LiteRadio…','Waiting for LiteRadio…'],
  noReturn:['LiteRadio · Telemetría apagada','LiteRadio · Telemetry off'],
  radio:['LiteRadio · Buscando al AIR65…','LiteRadio · Waiting for AIR65…'],
  air:['LiteRadio y AIR65 en línea','LiteRadio and AIR65 online'],
  mismatch:['El modelo no coincide','Model mismatch'],
  setup:['Enlazar','Link'],
  retrySetup:['No se guardó la frase','Phrase was not saved'],
  saving:['Guardando en la placa…','Saving to the board…'],
  ready:['Perfil guardado · Radio apagada','Profile saved · Radio off'],
  start:['Preparando el enlace…','Preparing link…'],
  search:['Buscando al AIR65 · Desarmado','Waiting for AIR65 · Disarmed'],
  live:['AIR65 · Mando desarmado','AIR65 · Disarmed controls'],
  notFound:['Sin respuesta del AIR65','No reply from AIR65'],
  invalid:['Respuesta USB inesperada','Unexpected USB response'],
  refused:['La placa rechazó la prueba','Board refused the test'],
  unsafe:['Estado de vuelo inesperado','Unexpected flight state'],
  lost:['Se perdió el retorno del AIR65','AIR65 replies stopped'],
  paused:['Prueba detenida al salir de la pantalla','Test stopped when screen lost focus'],
  stopped:['Transmisión detenida','Transmission stopped'],
  unsupported:['Este navegador no ofrece Web Serial','Web Serial is unavailable here'],
  playback:['Cerrá la muestra o el archivo primero','Close the sample or file first'],
};
const $ = id => document.getElementById(id);
function put(el, value) { if (el.textContent !== value) el.textContent=value; }

export function setupFlight() {
  const {open,badge,panel,translate}=layout();
  const drawRx=receiverView(panel);
  const supported=Boolean(navigator.serial?.requestPort);
  const roles=Array.from(panel.querySelectorAll('[data-board]'));
  const q=new URLSearchParams(location.search);
  let kind=['c3','esp8266'].includes(q.get('radio')) ? q.get('radio') : 'c6';
  let phase='idle', lang='', playback=false, state=freshState(), animation, painted=0;
  const tr=(es,en) => lang === 'en' ? en : es;
  const receiver=new Monitor(change,(message,now) => accept(state,message,now));
  const tx=new Transmitter(change);
  const left=bindStick($('flightLeft'),$('flightLeftOut'),true,() => tx.bench);
  const right=bindStick($('flightRight'),$('flightRightOut'),false,() => tx.bench);
  const isRx=() => kind === 'c6';
  const device=() => isRx() ? receiver : tx;
  const name=() => isRx() ? 'ESP32-C6' : transmitters[kind].title;
  const age=ms => ms == null ? '—' : ms<1000 ? tr('ahora','now') :
      tr('hace '+Math.floor(ms/1000)+' s',Math.floor(ms/1000)+' s ago');

  // Only localize the switch. Telemetry keeps the exact mode sent by the board.
  function showMode(horizon) {
    const button=$('flightHorizon');
    const mode=horizon ? 'Horizon' : 'Angle';
    const label=tr(horizon ? 'Horizonte' : 'Ángulo', mode);
    put(button,label);
    button.title=button.ariaLabel=tr('Modo '+label+' ('+mode+')',mode+' mode');
    button.setAttribute('aria-pressed',String(horizon));
  }
  function change(next) {
    phase=next;
    $('flightSafe').checked=false;
    $('flightStart').disabled=true;
    $('flightSecret').value='';
    if (next!=='live') {
      left();
      right();
      showMode(false);
    }
    if (next!=='watch') state=freshState();
    refresh();
  }
  function help(which) {
    if (which==='unsupported') return tr('Usá Chrome o Edge de escritorio por USB, o la app Android.','Use desktop Chrome or Edge over USB, or the Android app.');
    if (which==='playback') return tr('La radio se usa sola o con video en vivo.','Use radio on its own or with live video.');
    if (which==='busy') return tr('Cerrá las demás pestañas o apps que usan el puerto y volvé a elegirlo.','Close other tabs or apps using this port, then choose it again.');
    if (which==='unpaired') return tr('Usá una placa vinculada a tu mando.','Use a board paired to your radio.');
    if (which==='wrong') return tr('Revisá el puerto y el firmware de ','Check the port and firmware for ')+name()+'.';
    if (['setup','retrySetup','saving'].includes(which)) return tr(
      'Usá la misma frase que tu equipo ELRS. La app solo la envía por USB a esta placa.',
      'Use the same phrase as your ELRS gear. The app only sends it over USB to this board.')+
      (kind==='esp8266' ? tr(' Mantené FLASH presionado al tocar Enlazar y soltalo al terminar.',
                            ' Hold FLASH while tapping Link, then release it when done.') : '');
    if (which==='ready' && kind==='esp8266' && tx.session?.saved)
      return tr('Soltá FLASH. Podés iniciar la prueba cuando el banco esté listo.',
                'Release FLASH. Start the test when your bench is ready.');
    if (which==='ready') return tr('Solo se transmite después de iniciar. Cerrá el panel para detener la prueba.',
        'Transmission starts when you press Start. Close this panel to stop the test.');
    if (which==='search') return tr('Los sticks se habilitan al confirmar el retorno.','Sticks unlock once replies are confirmed.');
    if (which==='live') return tr('Soltá para centrar y bajar el gas.','Release to center and lower throttle.');
    if (which==='watch') return tr('Perfil guardado. El AIR65 puede estar quieto.','Profile saved. AIR65 can stay still.');
    if (which==='notFound' || which==='lost') return tr('Revisá la vinculación y la alimentación del AIR65 antes de volver a probar.','Check the AIR65 binding and power before testing again.');
    if (isRx()) return tr('Conectá solo la C6. Si es nueva, elegí Enlazar para escuchar tu LiteRadio y el AIR65.',
                          'Connect only the C6. If new, choose Link to listen to your LiteRadio and AIR65.');
    return (kind==='esp8266' ? tr('Experimental · CH340. ','Experimental · CH340. ') : '')+
      tr('Conectá por USB. Si es nueva, elegí Enlazar. La radio queda apagada hasta iniciar.', 'Connect over USB. If new, choose Link. Radio stays off until you start.');
  }
  function refresh() {
    const rx=isRx(), connected=!!device().session;
    const show = !supported ? 'unsupported' : playback && !connected ? 'playback' : phase;
    const transmitting=tx.active, canMove=phase==='live' && transmitting;
    for (const role of roles) {
      role.setAttribute('aria-pressed',String(role.dataset.board===kind));
      role.disabled=connected && role.dataset.board!==kind;
    }
    panel.toggleAttribute('data-driving',transmitting);
    panel.toggleAttribute('data-listening',rx);
    panel.toggleAttribute('data-watching',phase==='watch');
    $('flightRoles').hidden=transmitting;
    $('flightTitle').dataset.board=name();
    $('flightTitle').textContent='Radio · '+(rx?'RX':'TX')+(transmitting || phase==='watch'?' · '+name():'');
    put($('flightState'), show === 'idle' ? rx ? 'LiteRadio 3  /  AIR65' : name()+tr(' · Banco',' · Bench') : tr(...labels[show]));
    put($('flightHelp'),help(show));
    const linking=['setup','retrySetup','saving'].includes(phase);
    if (phase==='setup') put($('flightState'),tr(...labels.setup)+' '+name());
    $('flightData').hidden=linking || !(rx || transmitting);
    $('flightReceiver').hidden=!rx;
    $('flightReadings').hidden=!(phase==='watch' || transmitting);
    $('flightActivity').hidden=!rx;
    $('flightDrive').hidden=!transmitting;
    $('flightPair').hidden=!linking;
    $('flightSave').disabled=phase==='saving';
    $('flightSecret').disabled=phase==='saving';
    $('flightLeft').disabled=$('flightRight').disabled=$('flightHorizon').disabled=!canMove;
    $('flightSafety').hidden=$('flightStart').hidden=phase!=='ready';
    $('flightConnect').hidden=connected;
    $('flightConnect').disabled=!supported || playback;
    put($('flightConnect'),tr('Conectar ','Connect ')+name());
    $('flightStop').hidden=!connected;
    $('flightStop').disabled=phase==='closing';
    put($('flightStop'),transmitting ? tr('Detener','Stop') : tr('Desconectar','Disconnect'));
    $('flightClose').ariaLabel=transmitting ? tr('Detener y cerrar','Stop and close') : tr('Cerrar radio','Close radio');
    if (transmitting) $('flightStop').focus({preventScroll:true});
    if (!connected) panel.scrollTop=0;
    paint(performance.now());
    cancelAnimationFrame(animation);
    if (phase==='watch' || transmitting) animation=requestAnimationFrame(loop);
  }
  function loop(now) {
    if (phase!=='watch' && !tx.active) return;
    if (now-painted >= (panel.open?29:140)) paint(now);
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
    if (!panel.open) return;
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
      : count+tr(' · Sin armado',' · Disarmed'));
  }
  function showPanel() {
    if (!panel.open) panel.showModal();
    refresh();
  }
  for (const role of roles) role.onclick=() => {
    if (device().session) return;
    kind=role.dataset.board;
    change('idle');
  };
  open.onclick=badge.onclick=showPanel;
  $('flightConnect').onclick=() => {
    if (playback || !supported || !panel.open || device().session) return;
    if (isRx()) receiver.open(navigator.serial,{allowSetup:true});
    else tx.open(navigator.serial,kind);
  };
  $('flightSafe').onchange=e => { $('flightStart').disabled=!e.target.checked; };
  $('flightStart').onclick=() => {
    if (!panel.open || document.hidden || playback || phase!=='ready' || !$('flightSafe').checked) return;
    tx.start(true,navigator.locks);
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
  $('flightHorizon').onclick=() => {
    if (!tx.bench?.moving) return;
    const demand=tx.bench.demand;
    demand.horizon=!demand.horizon;
    right.recalculate();
    showMode(demand.horizon);
  };
  const stop=() => device().close(tx.active?'stopped':'idle');
  $('flightStop').onclick=stop;
  $('flightClose').onclick=() => panel.close();
  panel.addEventListener('close',() => {
    $('flightSecret').value='';
    if (tx.session || receiver.session && phase!=='watch') stop();
  });
  panel.onclick=e => {
    if (e.target!==panel) return;
    const box=panel.getBoundingClientRect();
    if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) panel.close();
  };
  // Browsers can suspend a tab without ever firing another animation frame.
  const pause=() => {
    if (tx.active || tx.session?.phase==='lock') tx.close('paused');
    else if (phase==='ready') { $('flightSafe').checked=false; $('flightStart').disabled=true; }
  };
  window.addEventListener('blur',pause);
  document.addEventListener('visibilitychange',() => { if (document.hidden) pause(); });
  window.addEventListener('pagehide',() => { tx.close(); receiver.close(); });
  let initial=true;
  return (mode,locale) => {
    const blocked=mode==='sample' || mode==='file';
    if (lang!==locale || playback!==blocked) {
      lang=locale;
      playback=blocked;
      badge.hidden=playback;
      if (playback && device().session) device().close('idle');
      translate(tr);
      showMode($('flightHorizon').getAttribute('aria-pressed')==='true');
      refresh();
    }
    if (initial && (q.has('radio') || location.hash==='#radio')) showPanel();
    initial=false;
  };
}
