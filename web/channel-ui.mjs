import {bands, channels, caption, byName} from './tuner.mjs';

const $ = id => document.getElementById(id);
const button = (label, click) => {
  const element = document.createElement('button');
  element.textContent = label;
  element.onclick = click;
  return element;
};

function meter(container, count) {
  const segments = Array.from({length:count}, () => document.createElement('i'));
  container.replaceChildren(...segments);
  let previous;
  return level => {
    if (previous === level) return;
    previous = level;
    segments.forEach((part,i) => part.classList.toggle('lit', level != null && i*100 < level*count));
    if (count > 4) {
      if (level == null) container.removeAttribute('aria-valuenow');
      else container.setAttribute('aria-valuenow', String(level));
    }
  };
}

// The tone is local feedback. It is never connected to the recorded stream.
function finderTone(dialog, level) {
  const toggle = $('beep');
  let audio, timer;
  function stop() {
    clearTimeout(timer);
    toggle.checked = false;
    audio?.close().catch(() => {});
    audio = null;
  }
  function failed() {
    stop();
    $('audioError').hidden = false;
  }
  function pulse() {
    if (!audio || !toggle.checked || !dialog.open || document.hidden) return stop();
    const value = level();
    if (value == null || value === 0) {
      timer = setTimeout(pulse,160);
      return;
    }
    try {
      const fraction = value/100;
      const osc = audio.createOscillator(), gain = audio.createGain(), start = audio.currentTime;
      osc.frequency.value = 440 * Math.pow(4,fraction);
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(.07,start+.012);
      gain.gain.linearRampToValueAtTime(0,start+.06);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start+.065);
      timer = setTimeout(pulse,1600*Math.pow(.11/1.6,fraction));
    } catch { failed(); }
  }
  toggle.onchange = async () => {
    if (!toggle.checked) return stop();
    $('audioError').hidden = true;
    let active;
    try {
      active = audio = new AudioContext();
      await active.resume();
      if (active !== audio) return;
      if (active.state !== 'running') return failed();
      pulse();
    } catch { if (audio === active) failed(); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide',stop);
  return stop;
}

export function setupRadio(render) {
  const dialog = $('radioDrawer');
  let radio, band, view, language, demo, recording, previousResults, lastChannel, switching;
  const tr = (es,en) => language === 'en' ? en : es;
  const bars = meter($('signalButton').querySelector('.signalBars'),4);
  const scale = meter($('meter'),25);
  const stopTone = finderTone(dialog, () => radio?.reading(performance.now())?.value);
  const read = () => radio?.reading(performance.now());
  const canOpen = () => radio?.ready && !radio.busy && !switching;
  const searchButton = $('scanButton');
  const moreButton = $('channelButton');
  const hasPicture = () => document.body.hasAttribute('data-picture');
  const nextAvailable = () => !demo && hasPicture() && radio?.hasNext;
  function paintSearch(active, enabled) {
    const live = active && !demo;
    const searching = !!(live && (radio.scan || radio.trial));
    const center = live && !hasPicture();
    const slot = $(center ? 'searchSlot' : 'leftRail');
    if (searchButton.parentNode !== slot) {
      if (center) slot.append(searchButton);
      else moreButton.after(searchButton);
    }
    const label = nextAvailable() ? tr('Probar otro','Try next') :
      live && (radio.exhausted || radio.confirmedRoute || radio.error) ? tr('Buscar de nuevo','Search again') :
      live ? tr('Buscar mi dron','Find my drone') : tr('Buscar','Scan');
    const text = searchButton.querySelector('span');
    if (text.textContent !== label) text.textContent = label;
    searchButton.title = recording ? tr('Pará la grabación antes de buscar.', 'Stop recording before searching.') : label;
    searchButton.hidden = !active || searching;
    searchButton.disabled = !enabled || recording || searching;
    $('newScan').hidden = !live;
    $('newScan').disabled = !enabled || recording;
    const more = live ? tr('Más','More') : tr('Canales','Channels');
    const caption = moreButton.querySelector('span');
    if (caption.textContent !== more) caption.textContent = more;
    moreButton.title = live ? tr('Más · Canales y favoritos','More · Channels and favorites') : more;
    $('findButton').hidden = !active || live;
    document.body.toggleAttribute('data-searching',searching);
  }

  const tabs = [...bands].map(id => button(id, () => {
    band = id;
    paintGrid();
  }));
  $('bands').replaceChildren(...tabs);
  const keys = Array.from({length:8}, () => {
    const key = button('', () => tune(key.dataset.channel));
    key.append(document.createElement('strong'), document.createElement('span'));
    return key;
  });
  $('channelGrid').replaceChildren(...keys);

  const savedKey = 'esp-droid.favorites';
  const favorites = new Set();
  const save = $('saveChannel');
  try {
    const names = JSON.parse(localStorage.getItem(savedKey) || '[]');
    if (Array.isArray(names)) {
      for (const id of names) if (byName(id)) favorites.add(id);
    }
  } catch { $('noStorage').hidden = false; }

  function paintFavorites() {
    const current = radio.current;
    save.hidden = !current;
    $('favoritesTitle').closest('section').hidden = !current && !favorites.size;
    if (current) {
      const marked = favorites.has(current.id);
      const action = marked ? tr('Quitar ', 'Remove ') : tr('Guardar ', 'Save ');
      save.classList.toggle('saved', marked);
      save.querySelector('span').textContent = action + current.id;
      save.title = action + caption(current);
      save.setAttribute('aria-label', save.title);
    }
    $('favoriteList').replaceChildren(...Array.from(favorites, id => {
      const ch = byName(id);
      const key = button('', () => tune(id));
      const label = document.createElement('strong'), frequency = document.createElement('span');
      label.textContent = id;
      frequency.textContent = ch.mhz;
      key.append(label,frequency);
      key.dataset.channel = id;
      key.disabled = recording;
      key.title = caption(ch);
      key.setAttribute('aria-label',tr('Sintonizar ', 'Tune to ')+caption(ch));
      key.setAttribute('aria-pressed', String(ch === current));
      return key;
    }));
  }
  save.onclick = () => {
    if (!canOpen() || !radio.current) return;
    const id = radio.current.id;
    if (!favorites.delete(id)) favorites.add(id);
    try {
      localStorage.setItem(savedKey, JSON.stringify([...favorites]));
      $('noStorage').hidden = true;
    } catch { $('noStorage').hidden = false; }
    paintFavorites();
    if (favorites.has(id)) $('favoriteList').lastElementChild.scrollIntoView({block:'nearest', inline:'nearest'});
  };

  function paintGrid() {
    paintFavorites();
    const start = bands.indexOf(band)*8;
    tabs.forEach((key,i) => {
      key.setAttribute('aria-label', tr('Banda ','Band ') + bands[i]);
      key.setAttribute('aria-pressed', String(bands[i] === band));
    });
    keys.forEach((key,i) => {
      const ch = channels[start+i];
      key.dataset.channel = ch.id;
      key.firstElementChild.textContent = ch.id;
      key.lastElementChild.textContent = ch.mhz;
      key.setAttribute('aria-label',caption(ch));
      key.setAttribute('aria-pressed',String(ch === radio.current));
      key.disabled = recording;
    });
    $('lastScan').hidden = !radio.results;
    $('tuneHint').textContent = recording ? tr('Pará la grabación para cambiar de canal.', 'Stop recording to change channels.')
      : demo ? tr('Elegí un canal para probar la sintonía sin USB.', 'Select a channel to simulate tuning without USB.')
      : tr('Tocá un canal para sintonizarlo. La C5 guarda el cambio.', 'Tap a channel to tune. The C5 saves the change.');
  }

  function paintResults() {
    const {items,found,channel} = radio.results;
    $('scanSummary').textContent = !found
      ? tr('No se confirmó video. Se mantuvo ', 'No video detected. The receiver stayed on ') + caption(channel) + '.'
      : !items.length
        ? tr('El receptor eligió ', 'The receiver selected ') + caption(channel) + tr('. No informó la calidad.', '. Video quality is unavailable.')
        : tr('Canales por calidad de video. La señal no identifica al emisor.', 'Channels ranked by video quality. The signal does not identify the transmitter.');
    $('results').replaceChildren(...items.map(({ch,quality}) => {
      const key = button(caption(ch),() => tune(ch.id));
      key.dataset.channel = ch.id;
      key.setAttribute('aria-pressed',String(ch === radio.current));
      key.disabled = recording;
      const icon = document.createElement('span');
      icon.className = 'signalBars';
      icon.setAttribute('aria-hidden','true');
      meter(icon,4)(quality);
      key.append(icon,document.createTextNode(quality+' / 100'));
      return key;
    }));
  }

  function sourceLabel(reading) {
    if (!reading) return tr('Esperando una medición','Waiting for a reading');
    if (demo) return tr('Señal simulada','Simulated signal');
    return reading.estimated ? tr('Señal estimada por ganancia','Signal estimated from gain')
      : tr('Señal del receptor','Receiver signal');
  }

  function showReading(field,reading) {
    const text = String(reading?.value ?? '—');
    if (field.textContent !== text) field.textContent = text;
    field.nextElementSibling.hidden = !reading;
    field.toggleAttribute('data-estimated',!!reading?.estimated);
  }
  const spokenScale = reading => reading.value+tr(' de 100',' out of 100');

  function liveDetails() {
    const where = caption(radio.current) || tr('Canal sin confirmar','Channel not confirmed');
    $('radioSource').textContent = (demo ? tr('Simulación','Simulation') : 'USB')+' · '+where;
    if (view !== 'finder') return;
    const reading = read(), level = reading?.value ?? null;
    $('levelLabel').textContent = sourceLabel(reading);
    showReading($('finderValue'),reading);
    scale(level);
    $('meter').setAttribute('aria-valuetext', reading ? spokenScale(reading) : tr('Sin datos','No data'));
  }

  function setTitle() {
    $('radioTitle').textContent = view === 'channels' ? tr('Canales','Channels')
      : view === 'results' ? tr('Resultados','Results') : tr('Localizar mi dron','Find my drone');
  }

  function show(page) {
    if (!canOpen() || (page === 'results' && !radio.results)) return;
    if (!demo) radio.stopTrying();
    if (view === 'finder' && view !== page) stopTone();
    view = page;
    dialog.dataset.view = page;
    setTitle();
    for (const name of ['channels','results','finder']) $(name+'View').hidden = page !== name;
    if (page === 'channels') {
      band = radio.current?.band || 'R';
      paintGrid();
    }
    if (page === 'results') paintResults();
    if (page === 'finder') $('audioError').hidden = true;
    liveDetails();
    if (!dialog.open) dialog.showModal();
    else $('closeRadio').focus({preventScroll:true});
    dialog.scrollTop = 0;
  }

  function dismiss() {
    stopTone();
    if (dialog.open) dialog.close();
  }
  function tune(id) {
    if (!canOpen() || recording || !radio.select(id,performance.now())) return;
    dismiss();
    render();
  }
  $('openChannel').onclick = $('channelButton').onclick = $('allChannels').onclick = () => show('channels');
  $('findButton').onclick = $('signalButton').onclick = () => show('finder');
  $('lastScan').onclick = () => show('results');
  function search(next) {
    if (!canOpen() || recording || radio.trial) return;
    dismiss();
    const now = performance.now();
    if (next ? radio.tryNext(now) : radio.search(now)) render();
  }
  searchButton.onclick = () => search(nextAvailable());
  $('newScan').onclick = () => {
    if (!demo) search(false);
  };
  $('closeRadio').onclick = dismiss;
  dialog.oncancel = stopTone;
  dialog.onclose = () => { if (!dialog.open) stopTone(); };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dismiss();
  };

  function update(tuner, sample, lang, capturing, changingSize=false) {
    switching=changingSize;
    if (radio !== tuner) {
      dismiss();
      previousResults = null;
    }
    const changed = radio !== tuner || tuner?.current !== lastChannel || language !== lang || recording !== capturing;
    radio = tuner;
    demo = sample;
    recording = capturing;
    language = lang;
    lastChannel = radio?.current;
    const active = !!radio?.ready;
    const enabled = !!canOpen();
    if (!enabled && dialog.open) dismiss();
    for (const id of ['channelButton','findButton','signalButton']) {
      $(id).hidden = !active;
      $(id).disabled = !enabled;
    }
    paintSearch(active,enabled);
    $('openChannel').disabled = !enabled;
    if (!active) return;
    const reading = read();
    bars(reading?.value ?? null);
    showReading($('strength'),reading);
    const detail = sourceLabel(reading) + (reading ? ' '+spokenScale(reading) : '');
    $('signalButton').setAttribute('aria-label', tr('Localizar mi dron. ', 'Find my drone. ') + detail);
    $('signalButton').title = detail;
    if (changed) {
      $('bands').setAttribute('aria-label',tr('Bandas de video','Video bands'));
      $('closeRadio').title = tr('Cerrar panel','Close panel');
      $('closeRadio').setAttribute('aria-label',$('closeRadio').title);
      $('openChannel').title = tr('Elegir canal','Choose channel');
      if (dialog.open) setTitle();
      if (dialog.open && view === 'channels') paintGrid();
      if (dialog.open && view === 'results') paintResults();
    }
    if (dialog.open) liveDetails();
    if (radio.results !== previousResults) {
      previousResults = radio.results;
      // Keep live reception visible. Results remain available under Channels.
      if (demo && previousResults && !document.querySelector('dialog[open]')) show('results');
    }
  }
  return {update, show};
}
