// The arm switch on the screen. It shows what the session says and never decides anything itself.
import {armTexts} from './arm-texts.mjs';
import {benchLimit} from './drive.mjs';

// What the switch shows: a state with its color, whether the lever is up, and one line that explains it.
export function armLook(view, older, lang, unconfirmed = false) {
  const {states, notes, reasons, limit} = armTexts[lang];
  const state = view?.drone === 'silent' ? 'silent' : view?.arm ?? 'disarmed';
  const note = () => {
    if (older) return notes.older;
    if (!view) return unconfirmed ? notes.ended : notes.closed;
    if (!view.ready) return notes.search;
    const objection=state==='refused' ? view.refusal : view.objection;
    if (state==='disarmed' && objection==='center' && view.atRest) return notes.resting;
    if ((state==='disarmed' || state==='refused') && objection==='mode' && view.modes===3)
      return reasons.reportedMode;
    if (state === 'refused') return reasons[view.refusal];
    if (state === 'disarmed') return notes[view.objection] ?? reasons[view.objection];
    return notes[state];
  };
  return {
    state,
    // Without a session nobody reports what the drone does.
    word: states[view ? state : 'closed'],
    note: note(),
    up: Boolean(view?.switchUp),
    usable: Boolean(view?.ready || view?.switchUp),
    limit: limit.replace('{percent}', ((view?.limit ?? benchLimit) - 1000) / 10),
  };
}

// The line at the top of the page: the drone, not the switch. The bench session never arms and does not name a drone state.
export function armGuard(view, lang) {
  const {states, guard} = armTexts[lang];
  return guard.replace('{state}', states[view ? view.drone ?? 'disarmed' : 'closed']);
}

const markup = `
  <button id="armLever" type="button" role="switch" aria-checked="false" aria-keyshortcuts="R" aria-describedby="armState armNote">
    <i></i><b>ARM</b><kbd>R</kbd>
  </button>
  <div id="armWords">
    <strong id="armState" role="status"></strong>
    <span id="armNote"></span>
  </div>
  <div id="armLimits">
    <strong id="armWarning"></strong>
    <span id="armLimit"></span>
  </div>`;

export function bindArmSwitch(slot, flick) {
  slot.innerHTML = markup;
  const [lever, state, note, warning, limit] =
    ['Lever', 'State', 'Note', 'Warning', 'Limit'].map(name => slot.querySelector('#arm' + name));
  const put = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  lever.onclick = flick;
  // Space belongs to the sticks, and a key that is held must not flick the switch again and again.
  lever.onkeydown = event => { if (event.repeat || event.code === 'Space') event.preventDefault(); };
  let unconfirmed = false; // the last session ended before the drone reported that it is disarmed
  return function paint(view, older, lang) {
    if (view) unconfirmed = view.drone !== 'disarmed';
    const look = armLook(view, older, lang, unconfirmed);
    slot.dataset.arm = look.state;
    slot.toggleAttribute('data-unconfirmed', !view && unconfirmed);
    lever.disabled = !look.usable;
    lever.setAttribute('aria-checked', String(look.up));
    lever.ariaLabel = armTexts[lang].name;
    put(state, look.word);
    put(note, look.note);
    put(limit, look.limit);
    put(warning, armTexts[lang].warning);
  };
}
