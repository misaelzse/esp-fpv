// Runs the reader of the stream outside the thread of the page.
import {PictureShader} from './picture-shader.mjs';
import {SharedReader} from './shared-reader.mjs';

let reader = null;

self.onmessage = ({data}) => {
  if (data.canvas) reader = new SharedReader(PictureShader.open(data.canvas), data.address, view => postMessage(view));
  if ('visible' in data) reader.show(data.visible);
};

const able = typeof requestAnimationFrame === 'function' && typeof OffscreenCanvas === 'function'
  && PictureShader.open(new OffscreenCanvas(1, 1)) !== null;
postMessage({able});
