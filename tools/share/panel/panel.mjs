// Shows how the sharing goes, once a second, and has its two orders.
const LOOK_MS = 1000;
const $ = id => document.getElementById(id);

function set(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

async function look() {
  let state;
  try {
    state = await (await fetch('state')).json();
  } catch {                       // the program has ended
    $('sharing').hidden = true;
    $('ended').hidden = false;
    return;
  }
  for (const id of ['address', 'name', 'watching']) set(id, state[id]);
  set('state', state.text);
  $('address').href = state.address;
  $('search').disabled = !state.canSearch;
  setTimeout(look, LOOK_MS);
}

const order = name => () => fetch(name, {method: 'POST'}).catch(() => {});
$('search').onclick = order('search');
$('stop').onclick = order('stop');
look();
