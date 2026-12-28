// The build prepends the TF.js browser distributions and local model assets.
// This classic worker never receives a device, a stream or a network URL.
(() => {
  const {tf, cocoSsd} = self;
  const decode = text => {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
    const bytes = atob(text), data = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
    return data;
  };

  async function backend() {
    if (typeof WebAssembly !== 'undefined') {
      try {
        // Keep one CPU thread for inference. Serve only the bundled WASM
        // binaries through TF's platform adapter, also on file: URLs.
        tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
        tf.env().platform.fetch = async path => {
          if (!Object.hasOwn(assets.wasm, path)) throw Error('Unknown TF.js asset');
          return new Response(decode(assets.wasm[path]));
        };
        tf.wasm.setWasmPaths('', true);
        await WebAssembly.compile(new Uint8Array([0,97,115,109,1,0,0,0]));
        if (await tf.setBackend('wasm')) return;
      } catch {}
    }
    if (!await tf.setBackend('cpu')) throw Error('TF.js backend unavailable');
  }

  let detector;
  async function init() {
    await backend();
    const {modelTopology, weightsManifest} = assets.graph;
    const weightData = decode(assets.weights).buffer;
    const modelUrl = tf.io.fromMemory({modelTopology, weightSpecs:weightsManifest[0].weights, weightData});
    detector = await cocoSsd.load({base:'lite_mobilenet_v2', modelUrl});
    self.postMessage({type:'ready', backend:tf.getBackend()});
  }

  self.onmessage = async ({data}) => {
    let input;
    try {
      input = tf.browser.fromPixels({data:new Uint8Array(data.frame), width:300, height:300});
      const start = performance.now();
      const items = await detector.detect(input, 8, data.threshold);
      self.postMessage({type:'result', items, ms:Math.round(performance.now()-start)});
    } catch (e) {
      self.postMessage({type:'error', reason:String(e.message || e)});
    } finally {
      input?.dispose();
    }
  };
  init().catch(e => self.postMessage({type:'error', reason:String(e.message || e)}));
})();
