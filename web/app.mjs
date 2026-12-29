import {setupDisplay} from './display.mjs';
import {setupObjects} from './objects.mjs';
import {setupLook} from './look.mjs';
import {Enlarger} from './enlarge.mjs';
import {caption,exampleTuner} from './tuner.mjs';
import {setupRadio} from './channel-ui.mjs';
import {setupLanguage, setupMonitor} from './monitor.mjs';
import {Picture, PictureRates, VideoLinkStats, Receiver, Stream, VideoSize} from './stream.mjs';
import {open} from './usb.mjs';
import {Capture} from './capture.mjs';
import {LinePicture, LineQueue} from './signal-view.mjs';
import {signalKind} from './signal-mode.mjs';
import {setupSignals,signalName,signalHz} from './signal-ui.mjs';

const $ = id => document.getElementById(id);
const canvas = $('picture');
const ctx = canvas.getContext('2d', {alpha: false});
const transport = $('transport');
const serial = Boolean(navigator.serial?.requestPort);
const usb = Boolean(navigator.usb?.requestDevice);
const onAndroid = /Android/i.test(navigator.userAgent);
transport.options[0].disabled = !serial;
transport.options[1].disabled = !usb;
if (usb && (!serial || onAndroid)) transport.value = 'usb';

let current = null, pending = false, notice = null, opening = null, chooseAgain = false;
const locale = setupLanguage(['Video USB', 'USB video'], render);
const {tr} = locale;
function set(el, str) {
  if (el.textContent !== str) el.textContent = str;
}
const updateMonitor = setupMonitor(now=>current?.linkStats?.read(current,now));
$('settings').addEventListener('click',render); // refresh arrival counts immediately on open
const objects = setupObjects();
const panels = setupRadio(render);
const processed = $('processed'), enlarger = new Enlarger($('enlarged'));
const look = setupLook(() => current?.pic,
  picture => { if (picture && !picture.signal) enlarger.draw(processed.hidden ? canvas : processed); else enlarger.hide(); });
const preview = new URLSearchParams(location.search).get('demo');
const capture = new Capture(canvas, render, () => report('capture'));

const smallDevice=!!(onAndroid || navigator.userAgentData?.mobile || /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1));
const updateSignals=setupSignals(tr,()=>({s:current,recording:capture.recording}),render,smallDevice);

const messages = {
  signal: ['No se pudo reconstruir la señal. Revisá el archivo y el navegador.', 'Signal decoding failed. Check the file and browser.'],
  rows: ['La prueba de señal no dio imagen. Se solicitó volver a filas.', 'The signal test did not produce a picture. Requested rows again.'],
  unconfirmed: ['Formato sin confirmar. Volvé a conectar el receptor.', 'Format unconfirmed. Reconnect the receiver.'],
  tuning: ['La C5 no confirmó el cambio. Revisá el canal y volvé a elegirlo.', 'The C5 did not confirm the change. Check the channel and select it again.'],
  profile: ['La C5 no confirmó el tamaño. Esperá el próximo informe o reconectá el USB.', 'The C5 did not confirm the size. Wait for a new status report or reconnect USB.'],
  scan: ['La C5 no confirmó el final de la búsqueda. Comprobá la sintonía.', 'The C5 did not confirm the end of the scan. Check the receiver channel.'],
  failed: ['No se pudo abrir la C5. Cerrá la otra app que usa el puerto y volvé a elegirlo.', 'Could not open the C5. Close any other app using the port, then select it again.'],
  wrong: ['Ningún puerto disponible respondió como C5. Elegí otro puerto o comprobá el firmware.', 'No available port replied as a C5. Choose another port or check the firmware.'],
  identity: ['El dispositivo seleccionado no es un puerto USB Serial/JTAG de Espressif.', 'The selected device is not an Espressif USB Serial/JTAG port.'],
  noCDC: ['No se encontró una interfaz de datos USB compatible. Probá con Web Serial en la computadora.', 'No compatible USB data interface found. Try Web Serial on a computer.'],
  lost: ['Se cortó el USB. Revisá el cable y volvé a conectar la C5.', 'USB disconnected. Check the cable and reconnect the C5.'],
  closing: ['El puerto no confirmó el cierre. Desenchufá y volvé a conectar la C5.', 'The USB port may still be open. Unplug and reconnect the C5.'],
  file: ['El archivo no contiene filas válidas de video C5VRX.', 'The file contains no valid C5VRX video rows.'],
  size: ['Elegí un archivo de hasta 64 MiB.', 'Choose a file up to 64 MiB.'],
  sample: ['No se pudo leer la muestra local. Abrí el visor desde su servidor local.', 'Could not read the sample. Open the viewer from its local server.'],
  capture: ['No se pudo guardar la captura en este navegador.', 'Could not save the capture in this browser.'],
  fullscreen: ['El navegador no permitió abrir la pantalla completa.', 'The browser blocked full screen mode.'],
};
function report(code) {
  notice = code;
  render();
}

function labels(phase, tuner) {
  if (tuner?.trial) return [tr('Buscando…', 'Searching…'), ''];
  if (phase === 'noSignal') {
    if (tuner.exhausted) return [
      tr('No encuentro el dron', 'No drone found'),
      tr('¿Está prendido?', 'Is it powered on?'),
    ];
    if (tuner.current && performance.now() < tuner.carrierUntil) return [
      tr('Señal sin imagen', 'Signal without video'),
      tr('La C5 recibe señal. Podés buscar otro canal.', 'The C5 has a signal. Try another channel.'),
    ];
  }
  switch (phase) {
    case 'identify': return [tr('Identificando la placa', 'Identifying the board'), tr('Esperando el mensaje de C5VRX. Todavía no se enviaron órdenes.', 'Waiting for the C5VRX greeting. No commands sent yet.')];
    case 'unknown': return [tr('Sin identificar', 'Not identified'), tr('No se detectó C5VRX. Comprobá el puerto y el firmware. No se envió ninguna orden.', 'C5VRX not detected. Check the port and firmware. No commands sent.')];
    case 'waiting': return [tr('C5VRX detectado', 'C5VRX detected'), tr('Comprobando la salida de video USB.', 'Checking USB video output.')];
    case 'noVideo': return [tr('Sin video USB', 'No USB video'), tr('Comprobá que la C5 tenga la versión de C5VRX con la extensión de video USB.', 'Check that the C5 runs C5VRX with the USB video extension.')];
    case 'refused': return [tr('Video no disponible', 'Video unavailable'), tr('La placa rechazó el inicio del video. Comprobá el modo de la C5 y volvé a conectarla.', 'The board refused video streaming. Check the C5 mode and reconnect.')];
    case 'noSignal': return [tr('Esperando imagen', 'Waiting for video'), tr('Encendé el dron y buscá la imagen.', 'Turn on the drone and search for video.')];
    case 'video': return [tr('Recibiendo video', 'Receiving video'), ''];
    case 'file': return [tr('Archivo local', 'Local file'), tr('Leyendo datos guardados en este equipo.', 'Reading data from this device.')];
    case 'ended': return [tr('Fin del archivo', 'End of file'), ''];
    case 'sample': return [tr('Prueba sin placa', 'Test without a board'), tr('Leyendo la muestra del simulador.', 'Reading the simulator sample.')];
    case 'pending': return [tr('Abriendo puerto', 'Opening port'), tr('Elegí el puerto de tu ESP32-C5.', 'Select your ESP32-C5 port.')];
    case 'closing': return [tr('Cerrando puerto', 'Closing port'), ''];
    default: return [tr('Conectá tu receptor', 'Connect your receiver'), tr('Conectá tu ESP32-C5 con el firmware de video C5VRX.', 'Connect your ESP32-C5 running C5VRX USB video firmware.')];
  }
}

function chooseProfile(goal) {
  const s=current;
  if (!s?.rx || capture.recording || !s.drawn || s.rx.phase!=='video') return;
  s.sizes.choose(goal,performance.now());
  render();
}
$('fastVideo').onclick=()=>chooseProfile('fast');
$('detailVideo').onclick=()=>chooseProfile('normal');
$('sharpVideo').onclick=()=>chooseProfile('sharp');
const sizeKeys=document.querySelectorAll('#benchSizes [data-size]');
for (const b of sizeKeys) b.onclick=()=>chooseProfile(b.dataset.size);
$('videoSize').onchange=event=>chooseProfile(event.target.value);

function updateProfile(rx, visible) {
  const p=rx?.profiles;
  const available=!!(p?.supported && rx.confirmed && visible && !p.test && !rx.lines.busy);
  $('benchSizes').hidden=$('quality').hidden=$('moreSizes').hidden=!available;
  if (!available) return;
  const blocked=!!(capture.recording || p.pending || p.failed || rx.tuner.busy || rx.tuner.trial);
  const size=$('videoSize'),selectedSize=p.pending?.goal ?? (p.auto?'auto':p.mode);
  if (size.value!==selectedSize) size.value=selectedSize;
  size.disabled=blocked;
  const reduced=current.sizes.reduced && !p.auto && !p.pending && !p.failed;
  const changing=tr('Cambiando tamaño…','Changing size…');
  const reason=tr('Tamaño reducido por la carga del USB','Size reduced due to USB load');
  $('benchSizes').setAttribute('aria-label',tr('Ancho del video en píxeles','Video width in pixels'));
  $('benchSizes').setAttribute('aria-busy',String(!!p.pending));
  for (const b of sizeKeys) {
    const mode=b.dataset.size, active=p.mode===mode;
    const name={fast:tr('Rápido','Fast'),normal:tr('Detalle','Detail'),sharp:tr('Nítido','Sharp')}[mode];
    const label=name+' '+b.querySelector('b').textContent+' px';
    b.setAttribute('aria-pressed',String(active));
    b.setAttribute('aria-label',label+(active && p.auto?' · Auto':''));
    b.title=p.pending?changing:active && reduced?reason:label;
    b.disabled=blocked || (active && !p.auto);
    b.toggleAttribute('data-goal',p.pending?.goal===mode);
  }
  const hint=$('benchReduced');
  hint.hidden=!reduced && !p.failed;
  hint.title=p.failed?tr(...messages.profile):reason;
  set(hint,p.failed?tr('Sin confirmar','Unconfirmed'):tr('Ajustado','Reduced'));
  const picture=current?.pic;
  const selectedWidth={fast:160,normal:240,sharp:320}[p.mode];
  const chroma=picture?.width===selectedWidth && picture.chroma?.fresh(performance.now());
  const allColor=p.version>=23;
  set($('sizeNote'),p.failed ? tr(...messages.profile) :
    reduced ? reason :
    p.pending ? tr('Esperando la confirmación de la C5…','Waiting for the C5 to confirm…') :
    capture.recording ? tr('Terminá de grabar para cambiar el tamaño.','Stop recording to change size.') :
    allColor ? tr('Los tres tamaños admiten color NTSC. Rápido prioriza el movimiento y Detalle mejora la lectura del texto.',
                  'All three sizes support NTSC color. Fast prioritizes motion and Detail helps with small text.') :
    tr('240 y 320 px se ven en gris. Con 320 px la imagen se actualiza más despacio.',
       '240 and 320 px are grayscale. At 320 px the picture updates more slowly.'));
  for (const [id,mode] of [['fastVideo','fast'],['detailVideo','normal'],['sharpVideo','sharp']]) {
    const selected=p.mode===mode;
    $(id).setAttribute('aria-pressed',String(selected));
    $(id).disabled=blocked || (!p.auto && selected);
  }
  set($('qualityHint'), p.pending ? tr('Cambiando tamaño…','Changing size…') :
    capture.recording ? tr('Tamaño fijo al grabar','Size locked while recording') :
    selectedWidth+' px · '+(chroma ? tr('Color recibido','Color signal') : tr('Solo brillo','Luma only')));
}

function render() {
  const s = current;
  const live = s?.kind === 'live';
  const tuner = s?.tuner;
  if (tuner && s.epoch !== tuner.epoch) clearPicture(s);
  const phase = pending || (tuner?.scan ? 'scanning' : tuner?.target ? 'tuning' : s?.rx?.phase || s?.kind || 'idle');
  const seeking = live && !!(tuner?.scan || tuner?.trial);
  const [title, help] = seeking ? [tr('Buscando…','Searching…'),''] : phase === 'scanning' ? [
    tr('Buscando video','Scanning for video'),
    tr('48 canales en 6 bandas','48 channels across 6 bands')+' · '+Math.floor((performance.now()-tuner.scan.since)/1000)+' s',
  ] : phase === 'tuning' && !tuner.trial ? [
    tr('Sintonizando ','Tuning to ')+tuner.target.id,caption(tuner.target),
  ] : labels(phase, tuner);
  $('stopSearch').hidden = !tuner?.trial;
  const progress = $('searchProgress');
  progress.hidden = !seeking;
  if (seeking) {
    progress.ariaLabel = title;
    const t = tuner.trial;
    const value = t ? 80 + 19 * (t.index + (tuner.target ? 0 : .5)) / t.order.length : tuner.scan.progress;
    if (value) progress.value = value;
    else progress.removeAttribute('value');
  }
  const pic = s?.pic;
  const visible = !!s?.drawn && !tuner?.busy && (!live || phase === 'video');
  if (document.body.dataset.state !== phase) document.body.dataset.state = phase;
  $('blank').hidden = visible;
  canvas.hidden = !visible;
  set($('screenTitle'), title);
  set($('help'), help);
  const checking = tuner?.trial?.order[tuner.trial.index];
  const found = live && visible && !!tuner.confirmedRoute;
  set($('state'), phase === 'idle' ? tr('Desconectado', 'Disconnected') :
    checking ? tr('Probando ', 'Trying ') + checking.id :
    found ? tr('Encontrado · ', 'Found · ') + tuner.current.id : title);
  const testCard = !!s?.rx?.profiles.test;
  const switching = !!(s?.rx?.profiles.pending || s?.rx?.lines.pending || s?.rx?.lines.unsure);
  const source = live ? testCard ? tr('Prueba C5','C5 test') : 'USB' : s?.kind === 'sample' ? tr('Simulación', 'Simulation') : s ? tr('Archivo', 'File') : tr('Sin conexión', 'Offline');
  set($('source'), source);
  $('lockTag').hidden = !found;
  set($('tuned'), live ? (tuner?.current?.id || (tuner?.ready ? tr('Más','More') : ''))
    : caption(tuner?.current) || (tuner?.ready ? tr('Canales','Channels') : ''));
  const mhz=tuner?.current?.mhz?.toString()||'';
  if($('tuned').dataset.mhz!==mhz) $('tuned').dataset.mhz=mhz;
  const showFresh=live && visible && !!pic?.height;
  const now=performance.now();
  const health=showFresh ? pic.refreshState(now) : '';
  if (s) s.health=health;
  const status=health==='paused' ? tr('Pausa','Paused') : health ? tr('Parcial','Partial') : '';
  const complete=visible && s.rates.complete!=null && phase!=='ended' ? locale.fps(s.rates.complete) : '';
  const signalRate=visible && pic?.signal && phase!=='ended' ? signalHz(s) : null;
  const signalPaused=health==='paused';
  const counter=signalRate==null ? (pic?.signal==='samples'?'I/Q':complete) : signalRate+' L/s';
  set($('rate'),signalPaused?status:(pic?.signal?counter:status||complete));
  set($('refreshStatus'),status);
  document.body.toggleAttribute('data-stale',!!health);
  const rateTitle = signalPaused ? tr('Sin filas nuevas durante 400 ms o más.','No new rows for at least 400 ms.') :
    pic?.signal ? tr('Líneas reconstruidas por segundo, sin contar las interpoladas.','Decoded lines per second, excluding interpolation.') :
    health ? tr('Solo se renueva parte de la imagen.','Only part of the picture is updating.') :
    live ? tr('Imágenes completas recibidas por USB por segundo.',
    'Complete pictures received per second over USB.') : '';
  if ($('rate').title!==rateTitle) $('rate').title=rateTitle;
  set($('standard'), pic?.width ? (pic.pal ? 'PAL' : 'NTSC') + ' · ' + (pic.signal ? signalName(pic.signal,tr) : (pic.four ? 4 : 8) + tr(' bits', '-bit')) : 'PAL / NTSC');
  set($('videoMode'),pic?.width ? $('standard').textContent : '—');
  set($('dimensions'), pic?.width ? pic.width + ' × ' + pic.height : '—');
  if ($('freshRows').hidden===showFresh)
    for (const id of ['freshRows','freshLabel','freshNote','completeRate','completeLabel','usbRate','usbLabel','drawRate','drawLabel']) $(id).hidden=!showFresh;
  if (showFresh && $('drawer').open) {
    const n=pic.recentRows(now);
    set($('completeRate'),complete||'—');
    set($('usbRate'),s.rates.input==null?'—':'≈'+locale.fps(s.rates.input));
    set($('drawRate'),s.rates.display==null?'—':'≈'+locale.fps(s.rates.display));
    set($('freshRows'), n+' / '+pic.height);
  } else if (!showFresh) set($('freshRows'),'—');
  if(showFresh && pic.signal) {
    set($('usbRate'),signalRate==null?'—':signalRate+' L/s');
    set($('drawRate'),s.rates.display==null?'—':Math.round(s.rates.display*pic.height)+' L/s');
  }
  set($('rows'), s ? String(s.decoder.good+s.decoder.signalLines) : '—');
  updateSignals(s,visible,capture.recording);
  set($('damaged'), s ? String(s.decoder.bad) : '—');
  $('photo').disabled = !visible;
  $('photo').ariaLabel = tr('Guardar foto PNG', 'Save PNG photo');
  $('record').hidden = !capture.supported;
  $('record').disabled = !capture.recording && (!visible || phase === 'ended' || switching);
  $('record').setAttribute('aria-pressed', String(!!capture.recording));
  const elapsed = Math.floor((performance.now() - capture.started) / 1000);
  const time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
  set($('record').querySelector('span'), capture.recording ? tr('Parar ', 'Stop ') + time : tr('Grabar', 'Record'));
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').ariaLabel = document.fullscreenElement ? tr('Salir de pantalla completa', 'Exit fullscreen') : tr('Pantalla completa', 'Fullscreen');
  transport.disabled = live || !!pending || !(serial && usb);
  $('connect').dataset.link = pending || (live ? (s.rx?.known ? 'connected' : 'checking') : 'idle');
  $('connect').dataset.choose = String(chooseAgain);
  $('connect').disabled = !!pending || !(serial || usb);
  $('chooseVideo').hidden = live || !!pending || transport.value!=='serial' || !navigator.serial?.getPorts;
  set($('connect').querySelector('span'), live ? tr('Desconectar', 'Disconnect') :
    opening && transport.value==='serial' ? tr('Buscando la C5…','Looking for the C5…') :
    chooseAgain && transport.value==='serial' ? tr('Elegir otra placa','Choose another board') :
    tr('Conectar por USB', 'Connect via USB'));
  $('sample').disabled = $('openFile').disabled = !!pending || live;
  $('cameraLink').hidden = !!pending || live || !!capture.recording;
  set($('sample').querySelector('span'), s?.kind === 'sample' ? tr('Detener prueba', 'Stop test') : tr('Probar sin placa', 'Try without a board'));
  set($('openFile').querySelector('span'), s?.file ? tr('Cerrar archivo', 'Close file') : tr('Abrir .stream', 'Open .stream'));
  const advice = !window.isSecureContext ? tr('Usá HTTPS o localhost para activar USB.', 'Use HTTPS or localhost to enable USB.')
    : !serial && !usb ? tr('Sin acceso USB en este navegador. Podés probar la muestra o abrir un archivo. Para la C5 usá Chrome de escritorio.', 'USB is unavailable in this browser. Try the sample or open a file. Use desktop Chrome for the C5.')
    : live ? tr('Al desconectar se libera el puerto USB.', 'Disconnect to release the USB port.')
    : transport.value === 'usb' ? tr('WebUSB requiere acceso a la interfaz de datos de la C5. En Android usá un cable OTG.', 'WebUSB needs access to the C5 data interface. Use an OTG cable on Android.')
    : tr('Elegí el puerto USB de la C5. Cerrá antes el monitor serie y otras apps que usen el puerto.', 'Select the C5 USB port. First close any serial monitor or app using the port.');
  set($('advice'), advice);
  const fm=s?.rx?.lines;
  const warning = notice || tuner?.error || (s?.rx?.profiles.failed ? 'profile' :
    fm?.unsure ? 'unconfirmed' : fm?.failed ? 'rows' : '');
  $('notice').hidden = !warning;
  set($('notice'), warning ? tr(...messages[warning]) : '');
  if (phase === 'idle' && !serial && !usb) set($('help'), advice);
  updateMonitor(s?.file ? 'file' : s?.kind || 'idle', visible, locale.lang, !!pending, !!tuner?.ready, !!(s?.rx?.lines.supported && (s.rx.lines.busy || s.queue || s.resumeUntil>now)));
  objects.update(visible, locale.lang, !s);
  $('objectExample').hidden = s?.kind !== 'sample' || s.objectExample || !!capture.recording || !!tuner?.busy;
  updateProfile(s?.rx,visible);
  panels.update(testCard ? null : tuner,s?.kind === 'sample',locale.lang,!!capture.recording,switching);
  if (visible && s.preview) {
    const page = s.preview;
    s.preview = null;
    if (page === 'objects') objects.enable();
    else panels.show(page);
  }
}


$('stopSearch').onclick = () => {
  current?.tuner?.stopTrying();
  render();
};

function schedule(s) {
  s.paint = requestAnimationFrame(time => draw(s, time));
}

function draw(s, time) {
  s.paint = 0;
  if (current !== s) return;
  // At most one paint may be delayed. While it waits, input rows continue
  // accumulating in the same buffer and the dirty band only grows.
  if(s.rx && !document.hidden && updateMonitor.beforePicture(s.paintCost) && !s.deferred) {
    s.deferred=true;
    return schedule(s);
  }
  s.deferred=false;
  if (onAndroid && s.rx) {
    // Carry the fractional remainder. Waiting two ticks every time on a 90 Hz
    // screen would cap even the fastest receiver at 45 drawings per second.
    const period = 1000 / (s.pic.width > 160 ? 30 : 60);
    if (time + 1 < s.nextDraw) return schedule(s);
    s.nextDraw = (time - s.nextDraw < period ? s.nextDraw : time) + period;
  }
  if (!s.pic.changed) {
    // A chroma packet may arrive in a later USB transfer than its Y row.
    if (s.pic.chroma) look.draw(s.pic);
    return;
  }
  const start=performance.now();
  const p = s.pic;
  if (p.rgba !== s.buffer) {
    if (s.buffer) capture.stop();
    canvas.width = p.width;
    canvas.height = p.height;
    s.image = new ImageData(p.rgba, p.width, p.height);
    s.buffer = p.rgba;
  }
  // All rows decoded since the last paint share one buffer. Upload the
  // changed band now, including a partial field or a single early line.
  ctx.putImageData(s.image, 0, 0, 0, s.firstY, p.width, s.lastY - s.firstY + 1);
  p.uploaded();
  objects.frame();
  look.draw(p);
  s.paintCost=(s.paintCost || 0)*.75+(performance.now()-start)*.25;
  p.changed = false;
  if (!s.drawn || (s.health && p.refreshState(performance.now())!==s.health)) {
    s.drawn = true;
    render();
  }
}

function clearPicture(s) {
  if (s.paint) cancelAnimationFrame(s.paint);
  s.paint = 0;
  s.queue?.close();
  s.queue=null;
  s.inputMode=null;
  s.lastPacket=-Infinity;
  s.epoch = s.tuner?.epoch || 0;
  s.drawn = false;
  s.nextDraw = -Infinity;
  s.pic = new Picture();
  s.linkStats?.reset(performance.now());
  s.buffer = s.image = null;
  s.rates.reset(performance.now());
  capture.stop();
  look.draw(null);
  ctx.clearRect(0,0,canvas.width,canvas.height);
}

function receiveSignal(s,packet,wire) {
  if(current!==s || s.tuner?.busy || (!s.rx && !s.file)) return;
  const mode=signalKind(packet), now=s.receivedAt;
  if(s.rx) {
    const lines=s.rx.lines;
    if(lines.mode!==mode || lines.pending || lines.unsure) lines.report(mode,now);
    // On reopening a board, return to default rows as soon as the
    // receiver and the version are known. Files never have a receiver.
    if(smallDevice || lines.mode!==mode || lines.wanted!==mode ||
       !lines.supported || lines.pending || lines.unsure) return;
  }
  if((s.tuner && s.epoch!==s.tuner.epoch) ||
     (s.queue && (s.inputMode!==mode || s.inputPAL!==packet.pal || (s.rx && now-s.lastPacket>=400))) ||
     (!s.queue && s.pic.width)) clearPicture(s);
  if(!s.queue) {
    const failure=()=>{
      if(current!==s) return;
      if(!s.rx) return stop('signal');
      clearPicture(s);
      s.rx.lines.fallback(performance.now(),'decoder');
      render();
    };
    try {
      s.inputMode=mode;
      s.inputPAL=packet.pal;
      s.queue=new LineQueue(frame=>acceptSignal(s,mode,frame),failure);
    } catch { failure();return; }
  }
  s.lastPacket=now;
  s.queue.push(wire,now);
}

function acceptSignal(s,mode,frame) {
  if (current!==s || s.tuner?.busy || s.inputMode!==mode ||
      (s.tuner && s.epoch!==s.tuner.epoch) ||
      (s.rx && (s.rx.lines.mode!==mode || s.rx.lines.wanted!==mode))) return;
  // A delayed worker must not make an old picture look live. The
  // timestamp came from the USB read, not the time of the callback.
  if(s.rx && performance.now()-frame.latest>=400) {
    s.queue.dropped+=frame.count;
    return;
  }
  if(!s.pic.signal) {
    s.pic=new LinePicture(mode,frame.width,frame.height);
    s.rates.reset(performance.now());
  }
  s.pic.accept(frame);
  if(s.rx) {
    s.rx.lines.painted();
    s.rx.row(s.pic.lastAt);
  }
  s.firstY=0;
  s.lastY=s.pic.height-1;
  if(!s.paint) schedule(s);
}

function endFile(s) {
  if(current!==s) return;
  if(!s.pic.width) return stop(s.decoder.signalLines?'signal':'file');
  s.queue?.close();
  s.kind='ended';
  capture.stop();
  clearInterval(s.tick);
  render();
}

function begin(kind) {
  notice = null;
  const s = current = {kind, file: kind === 'file', pic: new Picture(), rates: new PictureRates(performance.now())};
  look.begin(kind);
  s.epoch = 0;
  if(kind==='live') s.linkStats=new VideoLinkStats(performance.now());
  if (kind === 'sample') {
    s.example = exampleTuner(performance.now());
    s.tuner = s.example.tuner;
  }
  s.decoder = new Stream(row => {
    if (s.tuner?.busy) return;
    if (s.tuner && s.epoch !== s.tuner.epoch) clearPicture(s);
    if(s.rx?.lines.busy) {
      s.rx.lines.report('rows',s.receivedAt);
      if(s.rx.lines.mode!=='rows') return;
    }
    if(s.queue || s.pic.signal) clearPicture(s);
    s.rx?.row(s.receivedAt);
    if (s.rx && (s.pic.width !== row.width || s.pic.height !== row.height ||
        s.pic.pal !== row.pal || s.pic.four !== row.four)) {
      s.nextDraw = -Infinity;
      // Picture keeps its running frame count but allocates new row buffers.
      s.rates.reset(s.receivedAt,s.pic.frames);
    } else if (s.rx && s.receivedAt-s.pic.lastAt>=400) {
      // Never complete a frame with rows from both sides of a signal gap.
      s.pic.seq = -1;
      s.rates.reset(s.receivedAt,s.pic.frames,s.pic.totalRows,s.pic.drawnRows);
    }
    s.pic.put(row,s.receivedAt);
    look.row(s.pic,row.y);
    if (!s.paint) {
      s.firstY = s.lastY = row.y;
      schedule(s);
    } else {
      s.firstY = Math.min(s.firstY,row.y);
      s.lastY = Math.max(s.lastY,row.y);
    }
  }, text => {
    const previous=s.rx?.lines.mode;
    s.rx?.line(text, s.receivedAt);
    if(previous!==s.rx?.lines.mode) {
      s.resumeUntil=s.receivedAt+1500;
      clearPicture(s);
    }
    s.linkStats?.report(text,s.tuner,s.receivedAt);
    s.sizes?.sync(s.receivedAt,capture.recording,text);
    // A device-side channel change can follow an old row in the same read.
    if (s.tuner && s.epoch !== s.tuner.epoch) render();
  }, color => {
    if (current !== s || s.queue || s.pic.signal || s.tuner?.busy || (s.tuner && s.tuner.epoch !== s.epoch)) return;
    if (s.pic.putColor(color,s.receivedAt ?? performance.now()) && !s.paint) schedule(s);
  }, (packet,wire)=>receiveSignal(s,packet,wire));
  s.tick = setInterval(() => {
    const now = performance.now();
    s.example?.tick(now);
    s.rx?.tick(now);
    s.sizes?.sync(now,capture.recording);
    if (s.drawn && s.rx && s.rx.phase !== 'video') clearPicture(s);
    // The next animation callback already handles expiration. A timer here
    // must not consume new rows ahead of the raw picture and its detector.
    if (s.drawn && !s.paint && s.rx && s.pic.chroma) look.expire(s.pic,now);
    if (s.drawn) s.rates.sample(s.pic,now);
    render();
  }, 250);
  render();
  return s;
}

// The system takes the lock back when the page is hidden and may refuse it at low battery.
let screenLock = null;
function keepScreenOn(on) {
  if (on === !!screenLock || !navigator.wakeLock?.request) return;
  if (on) {
    const attempt = navigator.wakeLock.request('screen').catch(() => null);
    screenLock = attempt;
    attempt.then(lock => {
      const forget = () => { if (screenLock === attempt) screenLock = null; };
      if (!lock || lock.released) forget();
      else lock.addEventListener?.('release', forget, {once:true});
    });
  }
  else {
    screenLock.then(lock => lock?.release()).catch(() => {});
    screenLock = null;
  }
}

// Reading goes on while an answer of the board is due, or a hidden page would report it as lost.
const restful = ({rx, tuner}) => rx.phase === 'video' && !tuner.busy && !tuner.trial && !rx.profiles.pending && !rx.lines.pending && !capture.recording;

async function stop(reason = null) {
  const s = current;
  if (!s) return;
  current = null;
  keepScreenOn(false);
  s.resume?.();
  clearInterval(s.tick);
  clearTimeout(s.play);
  s.queue?.close();
  if (s.paint) cancelAnimationFrame(s.paint);
  capture.stop();
  look.draw(null);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  notice = reason;
  if (s.port) {
    pending = 'closing';
    render();
    if (!reason) s.rx.close();
    let timer;
    try {
      await Promise.race([s.port.close(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('closing')), 3000);
      })]);
    } catch {
      notice = reason || 'closing';
    } finally {
      clearTimeout(timer);
      pending = false;
    }
  }
  render();
}

async function connect(manual=false) {
  if (pending) return;
  if (current?.port) return stop();
  if (current) stop();
  pending = 'pending';
  const request = opening = new AbortController();
  notice = null;
  render();
  let port;
  const usbPort = transport.value === 'usb';
  try {
    port = await open(transport.value,navigator,{manual,signal:request.signal});
    if (request.signal.aborted) {
      await port.close();
      throw new DOMException('Cancelled','AbortError');
    }
    opening=null;
    chooseAgain=false;
  } catch (error) {
    opening = null;
    pending = false;
    chooseAgain = !usbPort && (error.message==='wrong' || error.message==='busy' || error.name==='SecurityError');
    if (error.message==='display') {
      chooseAgain=true;
      report(null);
      if (!$('displayPanel').open) $('displayOpen').click();
      return;
    }
    const cancel = error.name === 'NotFoundError' || error.name === 'AbortError';
    report(cancel ? null : ['identity', 'noCDC', 'wrong'].includes(error.message) ? error.message : 'failed');
    return;
  }
  pending = false;
  const s = begin('live');
  s.port = port;
  s.rx = new Receiver(command => {
    port.send(command, s.rx.tuner.named, s.rx.profiles.supported, s.rx.lines.supported).catch(() => {
      if (current === s) stop('lost');
      else if (pending === 'closing') notice = 'closing';
    });
  }, performance.now());
  s.tuner = s.rx.tuner;
  let store;
  try { store = window.localStorage; } catch {}
  s.sizes = new VideoSize(s.rx,store,smallDevice);
  keepScreenOn(!document.hidden);
  render();
  try {
    while (current === s) {
      // Wait between transfers. Always finish the previous read and any
      // commands. Web Serial must keep draining its system buffer.
      if (document.hidden && usbPort && restful(s)) {
        await new Promise(resolve => { s.resume = resolve; });
        s.resume = null;
        if (current !== s) break;
        s.decoder.boundary();
        clearPicture(s);
      }
      const bytes = await port.read();
      if (current !== s) break;
      if (bytes?.length) {
        // One arrival timestamp per read. Never await the display from the read loop.
        s.receivedAt = performance.now();
        s.linkStats.receive(bytes.length,s.receivedAt);
        s.decoder.push(bytes);
      }
      else await new Promise(resolve => setTimeout(resolve, 2));
    }
  } catch {
    if (current === s) stop('lost');
  }
}

async function playback(file, previewPage) {
  if (pending || current?.port) return;
  if (file?.size > 64 * 1024 * 1024) return report('size');
  if (current) stop();
  const s = begin(file ? 'file' : 'sample');
  s.preview = previewPage;
  s.objectExample = previewPage === 'objects';
  try {
    const embedded = !file && $(s.objectExample ? 'packedObjects' : 'packedSample');
    let bytes;
    if (embedded) {
      bytes = Uint8Array.from(atob(embedded.content.textContent), c => c.charCodeAt(0));
    } else {
      const data = file || await fetch(s.objectExample ? './objects.stream' : './sample.stream');
      if (!file && !data.ok) throw Error('sample');
      bytes = new Uint8Array(await data.arrayBuffer());
    }
    if (current !== s) return;
    if (!bytes.length) return stop(s.kind);
    // This raw format has no playback clock. Pace the data, not the original RF.
    let offset = 0;
    const feed = () => {
      if (current !== s) return;
      s.receivedAt=performance.now();
      s.decoder.push(bytes.subarray(offset, offset + 8192));
      offset += 8192;
      if (offset >= bytes.length) {
        if (!s.decoder.good && !s.decoder.signalLines) return stop(s.kind);
        if (file) {
          if (s.queue) s.queue.finish(()=>endFile(s));
          else endFile(s);
          return;
        }
        s.decoder.boundary();
        offset = 0;
      }
      s.play = setTimeout(feed, 25);
    };
    feed();
  } catch {
    if (current === s) stop(s.kind);
  }
}

$('connect').onclick = () => connect(chooseAgain);
$('chooseVideo').onclick = async () => {
  $('drawer').close();
  if (current?.port) {
    await stop();
    if (notice || current || pending || !document.body.hasAttribute('data-console')) return;
  }
  connect(true);
};
$('sample').onclick = () => current?.kind === 'sample' ? stop() : playback();
$('objectExample').onclick = () => {
  if (current?.kind === 'sample' && !capture.recording && !current.tuner?.busy) playback(null,'objects');
};
$('openFile').onclick = () => current?.file ? stop() : $('fileInput').click();
$('fileInput').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) playback(file);
};
$('photo').onclick = () => capture.photo(current.kind === 'live' ? 'usb' : current.file ? 'file' : 'sample');
$('record').onclick = () => {
  if (capture.recording) capture.stop();
  else capture.start(current.file ? 'file' : current.kind === 'live' ? 'usb' : 'sample');
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('screen').requestFullscreen();
  } catch { report('fullscreen'); }
};
document.addEventListener('fullscreenchange', render);
document.addEventListener('visibilitychange', () => {
  keepScreenOn(!!current?.port && !document.hidden);
  if (!document.hidden) current?.resume?.();
});
transport.onchange = () => { chooseAgain=false;render(); };
window.addEventListener('pagehide', () => { opening?.abort();stop(); });
setupDisplay(locale,()=>!!pending || !!current?.port);
render();
if (['channels','finder','objects'].includes(preview)) playback(null, preview);
