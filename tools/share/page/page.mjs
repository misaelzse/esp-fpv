// The controls and texts of the page. A worker reads and draws the picture, so that nothing here can delay it.
const $ = id => document.getElementById(id);
const picture = $('picture'), state = $('state'), fit = $('fit'), signal = $('signal');
const LAST_WORDS = ['ended', 'unsupported'];

function show({shown, channel, strength}) {
  const live = shown === 'picture';
  if (!live) state.textContent = state.dataset[shown];
  state.classList.toggle('final', LAST_WORDS.includes(shown));
  state.hidden = live;
  fit.hidden = !live;
  signal.hidden = !live || !channel;
  $('channel').textContent = channel ?? '';
  signal.title = strength === null ? '' : `${signal.dataset.label} ${strength} %`;
  signal.querySelectorAll('path').forEach((bar, at) => bar.classList.toggle('on', strength > at * 25));
}

function follow(tellVisible) {
  document.addEventListener('visibilitychange', () => tellVisible(!document.hidden));
  tellVisible(!document.hidden);
}

function useWorker(worker) {
  const canvas = picture.transferControlToOffscreen();
  worker.postMessage({canvas, address: location.href}, [canvas]);
  follow(visible => worker.postMessage({visible}));
}

// Safari before version 17 has no WebGL in a worker.
async function useThisThread() {
  const [{SharedReader}, {PictureShader}] = await Promise.all([import('./shared-reader.mjs'), import('./picture-shader.mjs')]);
  const shader = PictureShader.open(picture);
  if (!shader) return show({shown: 'unsupported'});
  const reader = new SharedReader(shader, location.href, show);
  follow(visible => reader.show(visible));
}

function begin() {
  if (!window.Worker || !picture.transferControlToOffscreen) return useThisThread();
  const worker = new Worker('picture-worker.mjs', {type: 'module'});
  worker.onmessage = ({data}) => {
    if (!('able' in data)) return show(data);
    if (data.able) return useWorker(worker);
    worker.terminate();
    useThisThread();
  };
  // An old browser cannot load a worker made of modules.
  worker.onerror = () => { worker.terminate(); useThisThread(); };
}

fit.onclick = () => picture.classList.toggle('fill');
begin();
