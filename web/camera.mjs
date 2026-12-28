import {setupObjects} from './objects.mjs';
import {setupLanguage, setupMonitor} from './monitor.mjs';
import {Capture} from './capture.mjs';

// UVC devices use the operating system camera service. This page never opens a
// serial port, reads device names on load or asks for microphone permission.
const $ = id => document.getElementById(id);
const select = $('cameraInput');
const canvas = $('picture'), video = $('inputVideo');
const ctx = canvas.getContext('2d', {alpha:false});
const media = navigator.mediaDevices;
const available = Boolean(media?.getUserMedia && media?.enumerateDevices);
const locale = setupLanguage(['Capturadora USB', 'USB capture card'], render);
const {tr} = locale;
let session, busy = false, serial = 0, error = null;
const updateMonitor = setupMonitor();
const objects = setupObjects();
const capture = new Capture(canvas, render, () => fail('capture'));
const errors = {
  denied:['El navegador denegó el permiso de cámara.', 'The browser denied camera access.'],
  missing:['No aparece la entrada. Revisá el cable y actualizá la lista.', 'Video input not found. Check the cable and refresh the list.'],
  failed:['No se pudo abrir la cámara. Cerrá otras apps que la estén usando.', 'Could not open the camera. Close other apps using it.'],
  lost:['La cámara se desconectó. Volvé a conectar el cable y actualizá la lista.', 'The camera disconnected. Reconnect the cable and refresh the list.'],
  unsupported:['Usá un navegador con acceso a cámaras por HTTPS o localhost.', 'Use a browser with camera access on HTTPS or localhost.'],
  capture:['No se pudo guardar el archivo en este navegador.', 'Could not save the file in this browser.'],
  full:['El navegador no permitió la pantalla completa.', 'The browser blocked full screen mode.'],
};
function fail(code) {
  error = code;
  render();
}
function errorCode(e) {
  if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return 'denied';
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'missing';
  return 'failed';
}
function set(el,value) {
  if (el.textContent !== value) el.textContent = value;
}
function render() {
  const listed = select.options.length > 1;
  const s = session, visible = s?.signal;
  const active = Boolean(s || busy);
  const title = visible ? tr('Recibiendo video','Receiving video')
    : s ? tr('Esperando imagen', 'Waiting for video')
    : busy ? tr('Esperando permiso', 'Waiting for permission')
    : listed ? tr('Elegí tu capturadora', 'Choose your capture card')
    : tr('Conectá tu capturadora', 'Connect your capture card');
  const help = s ? tr('La entrada está abierta. No hay cuadros nuevos.', 'The input is open. Waiting for new frames.')
    : busy ? tr('Revisá el aviso del navegador.', 'Check the browser prompt.')
    : listed ? tr('Elegí la entrada de video por su nombre.', 'Select the video input by name.')
    : tr('Conectá una capturadora que el equipo reconozca como cámara.', 'Connect a capture card that your device recognizes as a camera.');
  document.body.dataset.state = visible ? 'video' : active ? 'waiting' : 'idle';
  set($('state'), !active ? tr('Desconectada','Disconnected') : title);
  set($('screenTitle'),title);
  set($('help'),help);
  $('blank').hidden = !!visible;
  canvas.hidden = !visible;
  set($('source'), s ? tr('Cámara','Camera') : tr('Sin conexión','Offline'));
  set($('rate'), visible && s.fps != null ? locale.fps(s.fps) : '');
  set($('deviceName'),s?.label || '—');
  set($('dimensions'),s?.frames ? canvas.width + ' × ' + canvas.height : '—');
  set($('frames'),s?.frames ? String(s.frames) : '—');
  set($('standard'),s?.frames ? canvas.width + ' × ' + canvas.height : 'USB · UVC');
  $('listInputs').hidden = !!s;
  $('listInputs').disabled = !available;
  $('listInputs').classList.toggle('primary',!listed);
  set($('listInputs').querySelector('span'),busy ? tr('Cancelar','Cancel') : listed ? tr('Actualizar lista','Refresh list') : tr('Mostrar cámaras','List cameras'));
  $('startCamera').hidden = !listed || busy;
  $('startCamera').disabled = !select.value && !s;
  set($('startCamera').querySelector('span'),s ? tr('Desconectar','Disconnect') : tr('Ver video','Show video'));
  $('inputLabel').hidden = select.hidden = !listed;
  select.disabled = active;
  if (listed) set(select.options[0],tr('Seleccionar cámara…','Select camera…'));
  $('privacy').hidden = !!s;
  $('back').hidden = active;
  $('photo').disabled = !visible;
  $('photo').ariaLabel = tr('Guardar foto PNG','Save PNG photo');
  $('record').hidden = !capture.supported;
  $('record').disabled = !capture.recording && !visible;
  $('record').setAttribute('aria-pressed',String(!!capture.recording));
  const seconds = Math.floor((performance.now()-capture.started)/1000);
  const time = Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
  set($('record').querySelector('span'),capture.recording ? tr('Parar ', 'Stop ') + time : tr('Grabar','Record'));
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').ariaLabel = document.fullscreenElement ? tr('Salir de pantalla completa','Exit fullscreen') : tr('Pantalla completa','Fullscreen');
  const code = available ? error : 'unsupported';
  $('notice').hidden = !code;
  set($('notice'),code ? tr(...errors[code]) : '');
  updateMonitor(s ? 'camera' : 'idle', visible, locale.lang, busy);
  objects.update(!!visible, locale.lang, !s);
}

function release(stream) {
  stream?.getTracks().forEach(t=>t.stop());
}
function stop(reason = null) {
  serial++;
  busy = false;
  const s = session;
  session = null;
  if (s) {
    clearInterval(s.check);
    if (s.callback != null) {
      if (s.videoCallback) video.cancelVideoFrameCallback(s.callback);
      else cancelAnimationFrame(s.callback);
    }
    capture.stop();
    video.pause();
    video.srcObject = null;
    release(s.stream);
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  if (reason === 'lost' || reason === 'missing') select.replaceChildren();
  fail(reason);
}

async function list() {
  if (busy) return stop();
  if (session || !available) return;
  const id = ++serial;
  busy = true;
  fail(null);
  const cameras = async () => (await media.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId && d.label);
  let probe;
  try {
    let inputs = await cameras();
    if (id !== serial) return;
    if (!inputs.length) {
      // Some browsers hide camera names until a video-only permission is granted.
      // Never attach this temporary stream to a video element, canvas or recorder.
      probe = await media.getUserMedia({video:true,audio:false});
      if (id !== serial) return;
      inputs = await cameras();
    }
    if (id !== serial) return;
    if (!inputs.length) return stop('missing');
    select.replaceChildren(new Option('', ''), ...inputs.map(d => new Option(d.label, d.deviceId)));
    select.value = '';
  } catch (e) {
    if (id === serial) stop(errorCode(e));
  } finally {
    release(probe);
    if (id === serial) {
      busy = false;
      render();
    }
  }
}

function watch(s) {
  const schedule = () => {
    s.callback = s.videoCallback ? video.requestVideoFrameCallback(paint) : requestAnimationFrame(paint);
  };
  function paint(now) {
    if (session !== s) return;
    const width = video.videoWidth, height = video.videoHeight;
    if (width && height && video.readyState >= 2 && !s.track.muted &&
        (s.videoCallback || s.time !== video.currentTime)) {
      if (!s.frames || canvas.width !== width || canvas.height !== height) {
        $('screen').style.setProperty('--video-aspect', width / height);
        capture.stop();
        canvas.width = width;
        canvas.height = height;
      }
      ctx.drawImage(video,0,0,width,height);
      objects.frame();
      s.time = video.currentTime;
      s.last = now;
      s.frames++;
      if (!s.signal) {
        s.signal = true;
        render();
      }
    }
    schedule();
  }
  s.check = setInterval(() => {
    if (session !== s) return;
    const now = performance.now();
    if (s.signal && (s.track.muted || now - s.last > 1500)) {
      s.signal = false;
      s.fps = null;
      capture.stop();
      ctx.clearRect(0,0,canvas.width,canvas.height);
    }
    if (now-s.since >= 1000) {
      if (s.signal) s.fps = (s.frames - s.count)*1000/(now-s.since);
      s.since = now;
      s.count = s.frames;
    }
    render();
  },250);
  schedule();
}

async function start() {
  if (session) return stop();
  if (!select.value || busy) return;
  const id = ++serial;
  const deviceId = select.value;
  busy = true;
  fail(null);
  let stream;
  try {
    stream = await media.getUserMedia({video:{deviceId:{exact:deviceId}, width:{ideal:1280}, height:{ideal:720}},audio:false});
    if (id !== serial) return release(stream);
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') {
      release(stream);
      return stop('lost');
    }
    const s = session = {stream,track, label:select.selectedOptions[0].textContent,
      signal:false,frames:0,count:0,since:performance.now(),videoCallback:Boolean(video.requestVideoFrameCallback)};
    track.onended = () => { if (session === s) stop('lost'); };
    busy = false;
    render();
    video.srcObject = stream;
    await video.play();
    if (session === s) watch(s);
  } catch (e) {
    if (id !== serial) return;
    if (!session) release(stream);
    stop(errorCode(e));
  }
}

$('startCamera').onclick = start;
$('listInputs').onclick = list;
select.onchange = render;
$('photo').onclick = () => capture.photo('camera');
$('record').onclick = () => capture.recording ? capture.stop() : capture.start('camera');
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('screen').requestFullscreen();
  } catch { fail('full'); }
};
document.addEventListener('fullscreenchange',render);
window.addEventListener('pagehide',()=>stop());
render();
