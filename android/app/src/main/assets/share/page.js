'use strict';

const RETRY_MS = 1000;
const picture = document.getElementById('picture');
const state = document.getElementById('state');
const fit = document.getElementById('fit');
fit.onclick = () => picture.classList.toggle('fill');

/** Shows a picture and frees the memory of the one before. */
async function show(blob) {
  const before = picture.src;
  picture.src = URL.createObjectURL(blob);
  await picture.decode();
  if (before) URL.revokeObjectURL(before);
  fit.hidden = picture.hidden = false;
  state.hidden = true;
}

/** Covers the last picture, which must not look like the current one. */
function cover(text) {
  fit.hidden = picture.hidden = true;
  if (state.textContent !== text) state.textContent = text;
  state.hidden = false;
}

/** The server answers when it has a picture newer than the last one, so there is no need to wait between requests. */
async function watch() {
  let last = 0;
  for (;;) {
    try {
      const answer = await fetch(`picture?after=${last}`);
      if (answer.status === 200) {
        last = answer.headers.get('X-Picture');
        await show(await answer.blob());
      } else if (answer.status === 204) {
        cover(state.dataset.waiting);
      } else {
        throw new Error(answer.statusText);
      }
    } catch {
      cover(state.dataset.lost);
      await new Promise(resume => setTimeout(resume, RETRY_MS));
    }
  }
}

watch();
