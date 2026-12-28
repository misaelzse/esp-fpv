// Build a self-contained worker. Model files come from TensorFlow's COCO-SSD
// distribution. The viewer never contacts the model host at runtime.
import {createHash} from 'node:crypto';
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = new URL('./', import.meta.url);
const out = new URL('../build/visor-model/', root);
const cache = process.env.COCO_CACHE || fileURLToPath(new URL('../build/model-cache/',root));
const base = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/';
const hashes = {
  'model.json': '3770b2528339b1e3340cb74360e1e40401816b009779aeb8d0cce3a4353ea3a9',
  'group1-shard1of5': '0e7af0f713e98521252321f7f84892c31cefccccec3ac64c84e5065b75ed5646',
  'group1-shard2of5': '74cc6cfc2c4510c9cd81b8ad4cebf6f6a8f305119bb365ce0eb96276da38519a',
  'group1-shard3of5': '50383033f893eae136392a403e8f70ade5efd90867df5695c4ca5ac640e14f38',
  'group1-shard4of5': 'd856dc534c780068bbf6c666ce1516df2c8433d87578aa31fcdf197de7058cc2',
  'group1-shard5of5': '3d356f1fb6dfca6af78c56db34d9326706d0196e303f9de6b04f236ca79ed309',
};
async function checked(name) {
  if (!Object.hasOwn(hashes, name)) throw Error('Unknown model shard');
  const path = resolve(cache,name);
  let bytes, downloaded = false;
  try { bytes = await readFile(path); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const resp = await fetch(base + name, {signal:AbortSignal.timeout(60000)});
    if (!resp.ok) throw Error(name+' returned HTTP '+resp.status);
    bytes = Buffer.from(await resp.arrayBuffer());
    downloaded = true;
  }
  if (createHash('sha256').update(bytes).digest('hex') !== hashes[name]) throw Error('Unexpected content for '+name);
  if (downloaded) await writeFile(path,bytes);
  return bytes;
}
await mkdir(cache,{recursive:true});
await mkdir(out,{recursive:true});
const graph = JSON.parse(await checked('model.json'));
const weights = Buffer.concat(await Promise.all(graph.weightsManifest[0].paths.map(checked)));
const modules = [
  '@tensorflow/tfjs-core/dist/tf-core',
  '@tensorflow/tfjs-backend-cpu/dist/tf-backend-cpu',
  '@tensorflow/tfjs-backend-wasm/dist/tf-backend-wasm',
  '@tensorflow/tfjs-converter/dist/tf-converter',
  '@tensorflow-models/coco-ssd/dist/coco-ssd',
];
const parts = [];
const dependency = path => new URL('./node_modules/'+path, root);
for (const name of modules) {
  const code = await readFile(dependency(name+'.min.js'),'utf8');
  parts.push(code.replace(/^\/\/# sourceMappingURL=.*$/gm, ''));
}
const wasm = {};
for (const filename of ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm']) {
  wasm[filename] = (await readFile(dependency('@tensorflow/tfjs-backend-wasm/dist/'+filename))).toString('base64');
}
parts.push('const assets = '+JSON.stringify({graph, weights:weights.toString('base64'), wasm}));
parts.push(await readFile(new URL('object-worker.js', root), 'utf8'));
const worker = parts.join('\n;\n').replace(/<\/script/gi,'<\\/script');
const target = new URL('coco.worker.js',out);
const temp = new URL('coco.worker.js.tmp',out);
await writeFile(temp, worker);
await rename(temp, target);
console.log('COCO-SSD worker', Buffer.byteLength(worker), 'bytes',createHash('sha256').update(worker).digest('hex'));
