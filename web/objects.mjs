// Keep COCO identifiers stable. Translate the label only when drawing it.
const spanish = {
  person:'Persona', bicycle:'Bicicleta', car:'Auto', motorcycle:'Moto', airplane:'Avión',
  bus:'Colectivo', train:'Tren', truck:'Camión', boat:'Barco', 'traffic light':'Semáforo',
  'fire hydrant':'Hidrante', 'stop sign':'Señal de pare', 'parking meter':'Parquímetro',
  bench:'Banco', bird:'Ave', cat:'Gato', dog:'Perro', horse:'Caballo', sheep:'Oveja',
  cow:'Vaca', elephant:'Elefante', bear:'Oso', zebra:'Cebra', giraffe:'Jirafa',
  backpack:'Mochila', umbrella:'Paraguas', handbag:'Cartera', tie:'Corbata', suitcase:'Valija',
  frisbee:'Disco volador', skis:'Esquís', snowboard:'Tabla de snowboard', 'sports ball':'Pelota',
  kite:'Barrilete', 'baseball bat':'Bate de béisbol', 'baseball glove':'Guante de béisbol',
  skateboard:'Patineta', surfboard:'Tabla de surf', 'tennis racket':'Raqueta de tenis',
  bottle:'Botella', 'wine glass':'Copa', cup:'Taza', fork:'Tenedor', knife:'Cuchillo',
  spoon:'Cuchara', bowl:'Bol', banana:'Banana', apple:'Manzana', sandwich:'Sándwich',
  orange:'Naranja', broccoli:'Brócoli', carrot:'Zanahoria', 'hot dog':'Pancho',
  pizza:'Pizza', donut:'Dona', cake:'Torta', chair:'Silla', couch:'Sillón',
  'potted plant':'Planta en maceta', bed:'Cama', 'dining table':'Mesa de comedor',
  toilet:'Inodoro', tv:'Televisor', laptop:'Notebook', mouse:'Mouse', remote:'Control remoto',
  keyboard:'Teclado', 'cell phone':'Celular', microwave:'Microondas', oven:'Horno',
  toaster:'Tostadora', sink:'Pileta', refrigerator:'Heladera', book:'Libro', clock:'Reloj',
  vase:'Florero', scissors:'Tijeras', 'teddy bear':'Oso de peluche', 'hair drier':'Secador de pelo',
  toothbrush:'Cepillo de dientes',
};

export function label(name, lang) {
  return (lang === 'es' && Object.hasOwn(spanish, name)) ? spanish[name] : name[0].toUpperCase()+name.slice(1);
}

// Convert the 300 × 300 model input to the visible portion of the picture.
// The C5 display uses a 4:3 pixel aspect correction. UVC keeps the native aspect.
export function projectBox(bbox, viewport, aspect, fill) {
  if (!bbox.every(Number.isFinite) || !(aspect > 0)) return;
  const [x, y, w, h] = bbox;
  const {width, height} = viewport;
  const videoWidth = (fill ? Math.max : Math.min)(width, height*aspect);
  const videoHeight = videoWidth/aspect;
  const left = (width-videoWidth)/2, top = (height-videoHeight)/2;
  const x0 = Math.max(0, left + Math.max(0,x)*videoWidth/300);
  const y0 = Math.max(0, top + Math.max(0,y)*videoHeight/300);
  const x1 = Math.min(width, left + Math.min(300,x+w)*videoWidth/300);
  const y1 = Math.min(height, top + Math.min(300,y+h)*videoHeight/300);
  if (x1-x0 < 2 || y1-y0 < 2) return;
  return {left:x0, top:y0, width:x1-x0, height:y1-y0};
}

// Keep the text clear of controls and other labels. The detector rectangle
// always follows the picture, even when its edge runs behind a button.
export function labelPosition(box, size, view, occupied) {
  const {width, height} = size, margin = 5;
  const x = Math.max(margin, Math.min(box.left, view.width-width-margin));
  const y = Math.max(margin, Math.min(box.top, view.height-height-margin));
  const right = Math.max(margin, Math.min(box.right-width, view.width-width-margin));
  const bottom = Math.max(margin, Math.min(box.bottom-height, view.height-height-margin));
  const columns = [x, right, (x+right)/2];
  const rows = [y, bottom, y-height-margin, bottom+height+margin, (y+bottom)/2];
  // For large boxes the four corners can all be under the HUD.
  for (const el of occupied) rows.push(el.bottom+margin,el.top-height-margin);
  for (const top of rows) {
    if (top < margin || top+height > view.height-margin || top > box.bottom+margin ||
        top+height < box.top-margin) continue;
    for (const left of columns) {
      const hit = occupied.some(r => r.right+margin > left && r.left-margin < left+width &&
        r.bottom+margin > top && r.top-margin < top+height);
      if (!hit) return {left,top,right:left+width,bottom:top+height};
    }
  }
}

export function setupObjects() {
  const $ = id => document.getElementById(id);
  const picture = $('picture'), layer = $('detectionLayer'), toggle = $('detectObjects');
  const threshold = $('confidence'), status = $('detectionStatus');
  const uvc = document.body.classList.contains('uvc');
  let worker, workerURL, surface, ready = false, visible = false, lang;
  let timer, timeout, stale, busy = false, dirty = false, generation = 0, next = 0;
  let detections = [], resultTime = null, error = false, size = '';
  const tr = (es, en) => lang === 'en' ? en : es;
  const percent = value => Math.round(value)+tr(' %','%');
  const enabled = () => toggle.checked && visible && !document.hidden;
  const name = item => label(item.class, lang)+' '+percent(100*item.score);

  function draw() {
    if (!enabled() || !detections.length) {
      layer.replaceChildren();
      return;
    }
    const viewport = layer.getBoundingClientRect();
    const aspect = uvc ? picture.width/picture.height : 4/3;
    const fill = document.body.hasAttribute('data-fill');
    const nodes = [];
    for (const item of detections) {
      const bounds = projectBox(item.bbox,viewport,aspect,fill);
      if (!bounds) continue;
      const box = document.createElement('div');
      box.className = 'objectBox';
      for (const [key, value] of Object.entries(bounds)) box.style[key] = value+'px';
      const text = document.createElement('span');
      text.textContent = name(item);
      box.append(text);
      nodes.push(box);
    }
    layer.replaceChildren(...nodes);
    // Reserve the whole top strip, including the space needed by the frame
    // rate after the first full second, even before that reading is available.
    const occupied = [...document.querySelectorAll(
      '#videoControls button, #record[aria-pressed=true] span, .hud .channel, #signalButton, #videoFooter > *'
    )].map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
    const hud = document.querySelector('.hud').getBoundingClientRect();
    occupied.push({left:0, top:0, right:viewport.width, bottom:hud.bottom});
    const sizes = nodes.map(box => [box.getBoundingClientRect(),box.firstElementChild.getBoundingClientRect()]);
    nodes.forEach((node,index) => {
      const [box,size] = sizes[index], text = node.firstElementChild;
      const pos = labelPosition(box,size,viewport,occupied);
      if (!pos) {
        text.hidden = true;
        return;
      }
      text.style.transform = 'translate('+(pos.left-box.left)+'px,'+(pos.top-box.top)+'px)';
      occupied.push(pos);
    });
  }

  function describe() {
    $('confidenceValue').value = percent(+threshold.value);
    $('detectorOptions').hidden = !toggle.checked;
    $('imageButton').classList.toggle('detecting',toggle.checked);
    status.hidden = !toggle.checked && !error;
    status.classList.toggle('failed', error);
    status.textContent = error
      ? tr('COCO-SSD no se pudo iniciar. Volvé a activarlo o probá la versión portátil.',
           'COCO-SSD could not start. Turn it on again or try the portable version.')
      : !toggle.checked ? '' : !ready ? tr('Cargando COCO-SSD…','Loading COCO-SSD…')
      : !enabled() ? tr('En pausa','Paused') : resultTime == null ? tr('Analizando…','Analyzing…')
      : (detections.length ? detections.map(name).join(' · ') : tr('Sin detecciones','No detections'))+' · '+resultTime+' ms';
    draw();
  }

  function clear() {
    generation++;
    clearTimeout(timer);
    clearTimeout(stale);
    timer = undefined;
    detections = [];
    resultTime = null;
    next = 0;
    dirty = true;
    describe();
  }

  function releaseURL() {
    if (workerURL) URL.revokeObjectURL(workerURL);
    workerURL = null;
  }

  function stop(failed = false) {
    worker?.terminate();
    worker = surface = null;
    releaseURL();
    clearTimeout(timeout);
    ready = busy = toggle.checked = false;
    error = failed;
    clear();
  }

  // At most one frame in flight. A slow detector skips incoming frames instead
  // of building a queue on the UI thread.
  function schedule() {
    if (!enabled() || !ready || busy || !dirty || timer != null) return;
    timer = setTimeout(sample, Math.max(0, next-performance.now()));
  }
  function sample() {
    timer = undefined;
    if (!enabled() || busy || !ready) return;
    try {
      if (!surface) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 300;
        surface = canvas.getContext('2d',{alpha:false, willReadFrequently:true});
      }
      surface.drawImage(picture,0,0,300,300);
      const frame = surface.getImageData(0,0,300,300).data.buffer;
      const epoch = generation, now = performance.now(), current = worker;
      busy = true;
      dirty = false;
      next = now+250;
      timeout = setTimeout(() => stop(true), 12000);
      current.onmessage = ({data}) => {
        if (current !== worker) return;
        clearTimeout(timeout);
        busy = false;
        if (data.type !== 'result') return stop(true);
        if (epoch === generation && enabled()) {
          const age = performance.now()-now;
          const expired = dirty && age > 1500;
          detections = expired ? [] : data.items;
          resultTime = data.ms;
          describe();
          clearTimeout(stale);
          if (detections.length) {
            stale = setTimeout(() => {
              if (dirty || busy) {
                detections = [];
                resultTime = null;
                describe();
              }
            }, Math.max(0,1500-age));
          }
        }
        schedule();
      };
      current.postMessage({frame,threshold:+threshold.value/100},[frame]);
    } catch { stop(true); }
  }

  function start() {
    error = false;
    clear();
    try {
      const packed = $('packedDetector');
      if (packed) workerURL = URL.createObjectURL(new Blob([packed.textContent],{type:'text/javascript'}));
      const current = worker = new Worker(workerURL || 'coco.worker.js');
      timeout = setTimeout(() => stop(true),30000);
      current.onmessageerror = current.onerror = event => {
        event.preventDefault();
        if (current === worker) stop(true);
      };
      current.onmessage = ({data}) => {
        if (current !== worker) return;
        clearTimeout(timeout);
        releaseURL();
        if (data.type !== 'ready') return stop(true);
        ready = true;
        describe();
        schedule();
      };
    } catch { stop(true); }
  }

  function enable() {
    if (worker || !visible) return;
    toggle.checked = true;
    start();
  }
  toggle.onchange = () => toggle.checked ? enable() : stop();
  threshold.oninput = () => { clear(); schedule(); };
  $('resetImage').addEventListener('click', () => { threshold.value = '50'; stop(); });
  $('fitButton').addEventListener('click', () => requestAnimationFrame(draw));
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(draw);
    for (const el of [layer,$('videoControls'),$('record'),$('warning')]) observer.observe(el);
  } else window.addEventListener('resize',draw);
  document.addEventListener('visibilitychange', () => {
    if (!worker) return;
    clear();
    schedule();
  });
  window.addEventListener('pagehide', () => stop());

  return {
    enable,
    frame() {
      if (!worker) return;
      const currentSize = picture.width+'x'+picture.height;
      if (currentSize !== size) { size = currentSize; clear(); }
      dirty = true;
      schedule();
    },
    update(hasPicture, language, disconnected) {
      const changed = lang !== language;
      lang = language;
      if (disconnected && (worker || error)) stop();
      if (visible !== hasPicture) {
        visible = hasPicture;
        clear();
        schedule();
      } else if (changed) describe();
    },
  };
}
