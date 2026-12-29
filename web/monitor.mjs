import {setupFlight} from './radio/panel.mjs';

// A link can preview a language without changing the user's next visit.
// Only an explicit choice updates the preference. Neither step reloads a source.
export function setupLanguage(titles, render) {
  const key = 'esp-droid.lang';
  const link = document.querySelector('#switcher a');
  const choices = document.querySelectorAll('#language button');
  const shortcut = document.getElementById('quickLanguage');
  const labels = Array.from(document.querySelectorAll('[data-en]'),
    el => [el, el.textContent, el.dataset.en]);
  let lang = new URL(location.href).searchParams.get('lang');
  if (lang !== 'en' && lang !== 'es') {
    try { lang = localStorage.getItem(key); } catch {}
    if (lang !== 'en') lang = 'es';
  }
  const tr = (es, en) => lang === 'en' ? en : es;
  function apply() {
    document.documentElement.lang = lang;
    document.title = 'esp-fpv · ' + tr(...titles);
    for (const [el, es, en] of labels) el.textContent = tr(es, en);
    for (const button of choices) button.setAttribute('aria-pressed', String(button.lang === lang));
    shortcut.textContent = tr('EN', 'ES');
    shortcut.title = shortcut.ariaLabel = tr('EN · Cambiar a inglés', 'ES · Switch to Spanish');
    const next = new URL(link.href);
    next.searchParams.set('lang', lang);
    link.href = next.href;
  }
  function choose(next) {
    lang = next;
    try { localStorage.setItem(key, lang); } catch {}
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    // Some browsers restrict history changes when opening a local HTML file.
    try { history.replaceState(history.state, '', url.href); } catch {}
    apply();
    render();
  }
  for (const button of choices) button.onclick = () => choose(button.lang);
  shortcut.onclick = () => choose(tr('en','es'));
  apply();
  return {
    tr,
    get lang() { return lang; },
    fps(value) { return value.toFixed(1).replace('.', tr(',', '.')) + ' fps'; },
  };
}

export function setupMonitor(videoMeasurements) {
  const $ = id => document.getElementById(id);
  const {body} = document;
  const drawer = $('drawer'), imageDrawer = $('imageDrawer'), picture = $('picture');
  const flight = setupFlight(videoMeasurements);
  const fullscreen = $('fullscreen');
  const videoTools = fullscreen.parentElement;
  const stops = {live: $('connect'), file: $('openFile'), sample: $('sample'), camera: $('startCamera')};
  const original = new Map();
  for (const button of Object.values(stops).filter(Boolean)) {
    const anchor = document.createComment(button.id);
    button.before(anchor);
    original.set(button, [anchor, button.querySelector('use').getAttribute('href')]);
  }

  function panel(dialog, trigger, close) {
    $(trigger).onclick = () => dialog.showModal();
    $(close).onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
  }
  panel(drawer, 'settings', 'closeDrawer');
  panel(imageDrawer, 'imageButton', 'closeImage');

  const colors = $('colors');
  try {
    const preference = localStorage.getItem('esp-droid.colors');
    if ([...colors.options].some(option => option.value === preference)) colors.value = preference;
  } catch {}
  body.dataset.colors = colors.value;
  colors.onchange = () => {
    body.dataset.colors = colors.value;
    try { localStorage.setItem('esp-droid.colors', colors.value); } catch {}
  };

  function toggle(id, attribute, value) {
    body.toggleAttribute(attribute, value);
    $(id).setAttribute('aria-pressed', String(value));
  }
  for (const [id, attr] of [['gridButton','data-grid'],['fitButton','data-fill']]) {
    $(id).onclick = () => toggle(id, attr, !body.hasAttribute(attr));
  }
  // Both buttons change only the displayed crop. Keep one source of truth.
  if ($('quickFit')) $('quickFit').onclick = () => $('fitButton').click();
  const brightness = $('brightness'), contrast = $('contrast'), gray = $('monochrome');
  if (!stops.camera) gray.closest('.setting').hidden = true;

  // Presentation stays separate from the original pixels exported by Capture.
  function display() {
    $('brightnessValue').value = brightness.value + '%';
    $('contrastValue').value = contrast.value + '%';
    picture.style.filter = brightness.value === '100' && contrast.value === '100' && !gray.checked ? 'none'
      : 'brightness(' + brightness.value + '%) contrast(' + contrast.value + '%) grayscale(' + Number(gray.checked) + ')';
    if ($('processed')) $('processed').style.filter = picture.style.filter;
  }
  brightness.oninput = contrast.oninput = gray.onchange = display;
  $('resetImage').onclick = () => {
    brightness.value = contrast.value = '100';
    gray.checked = false;
    toggle('gridButton', 'data-grid', false);
    toggle('fitButton', 'data-fill', false);
    display();
  };

  const quiet = value => toggle('picture', 'data-quiet', value);
  picture.setAttribute('role', 'button');
  picture.tabIndex = 0;
  picture.onclick = () => quiet(!body.hasAttribute('data-quiet'));
  picture.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) picture.click();
    }
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !drawer.open && !imageDrawer.open) quiet(false);
  });

  let previous, lastPicture, lastRadio, lastLang;
  update.beforePicture=flight.beforePicture;
  return update;
  function update(mode, visible, lang, busy = false, radio = false, changingFormat = false) {
    const hasPicture = Boolean(visible);
    flight(mode,lang);
    if (lastLang !== lang) {
      const name = (id, es, en) => {
        const element = $(id);
        element.setAttribute('aria-label', lang === 'es' ? es : en);
        if (element.tagName === 'BUTTON') element.title = element.getAttribute('aria-label');
      };
      name('monitor', 'Monitor de video', 'Video monitor');
      name('screen', 'Visor', 'Viewer');
      name('switcher', 'Fuente de video', 'Video source');
      name('settings', 'Ajustes del visor', 'Viewer settings');
      name('closeDrawer', 'Cerrar ajustes', 'Close settings');
      name('closeImage', 'Cerrar ajustes de imagen', 'Close image settings');
      for (const control of document.querySelectorAll('#videoControls button, #imageTools button')) {
        if (!['settings','record'].includes(control.id)) control.title = control.textContent.trim();
      }
      name('picture', 'Ocultar o mostrar controles', 'Hide or show controls');
      lastLang = lang;
    }
    if (mode !== previous) {
      if (stops[previous]) {
        const old = stops[previous], [anchor, icon] = original.get(old);
        old.querySelector('use').setAttribute('href', icon);
        old.removeAttribute('title');
        anchor.after(old);
      }
      if (stops[mode]) {
        const button = stops[mode];
        button.querySelector('use').setAttribute('href', '#close');
        $('stopSlot').append(button);
      }
      if (mode === 'idle') $('preferences').prepend(fullscreen,$('quickLanguage'));
      else {
        videoTools.prepend($('quickLanguage'));
        videoTools.append(fullscreen);
      }
      previous = body.dataset.input = mode;
    }
    const recording = $('record').getAttribute('aria-pressed') === 'true';
    const action = recording ? (lang === 'es' ? 'Parar grabación' : 'Stop recording') : (lang === 'es' ? 'Grabar' : 'Record');
    if ($('record').title !== action) $('record').title = action;
    const stop = stops[mode];
    if (stop) {
      const title = stop.textContent.trim();
      if (stop.title !== title) stop.title = title;
    }
    if (stops.sample && stop !== stops.sample) {
      const title = lang === 'es' ? 'Explorá Canales, Buscar y Localizar sin USB' : 'Try Channels, Scan and Find without USB';
      if (stops.sample.title !== title) stops.sample.title = title;
    }
    if (hasPicture !== lastPicture || radio !== lastRadio) {
      quiet(false);
      body.toggleAttribute('data-picture', hasPicture);
      body.toggleAttribute('data-radio', radio);

      if (lastRadio !== radio && $('imageTools')) {
        const tools = radio ? $('imageTools') : $('leftRail');
        tools.append($('gridButton'), $('fitButton'));
        $('settings').querySelector('use').setAttribute('href', radio ? '#cog' : '#gear');
      }
      if (radio) $('hudTools').append($('settings'));
      else if (hasPicture) $('leftRail').prepend($('settings'));
      else $('preferences').append($('settings'));
      if (hasPicture || radio) {
        $('videoFooter').append($('warning'), $('notice'));
      } else {
        $('warningSlot').append($('warning'));
        $('noticeSlot').append($('notice'));
      }
      lastPicture = hasPicture;
      lastRadio = radio;
    }
    if (!hasPicture && !changingFormat && imageDrawer.open) imageDrawer.close();
    if (body.hasAttribute('data-quiet') && !$('notice').hidden) quiet(false);
    const hideSources = busy || mode !== 'idle';
    if ($('switcher').hidden !== hideSources) $('switcher').hidden = hideSources;
    const showSteps = !hideSources && (stops.camera
      ? $('cameraInput').hidden && !$('listInputs').disabled : !$('connect').disabled);
    const steps = $('steps'), help = $('help');
    if (steps.hidden === showSteps) steps.hidden = !showSteps;
    if (help.hidden !== showSteps) help.hidden = showSteps;
  };
}
