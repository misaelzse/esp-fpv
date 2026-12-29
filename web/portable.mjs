// Build two local HTML files. All scripts, styles, and the PAL example are
// embedded. Serve the source tree with server.mjs when USB requires localhost.
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, copyFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const {rolldown} = await import(pathToFileURL(require.resolve('rolldown')).href);
const root = new URL('./',import.meta.url);
const dist = new URL('../build/visor-usb/',root);
await mkdir(dist,{recursive:true});
const read = name => readFile(new URL(name,root),'utf8');
const integrity = data => "'sha256-"+createHash('sha256').update(data).digest('base64')+"'";
const detector = await read('../build/visor-model/coco.worker.js');
if (/<\/script/i.test(detector)) throw Error('Unexpected script delimiter in detector');
for (const [page,entry,styles] of [['index.html','app.mjs',['viewer.css','display.css','radio/flight.css','radio/telemetry.css','radio/station.css']],['capturadora.html','camera.mjs',['viewer.css','radio/flight.css','radio/telemetry.css','radio/station.css']]]) {
  const bundle = await rolldown({input:fileURLToPath(new URL(entry,root)),platform:'browser'});
  const {output} = await bundle.generate({format:'iife',sourcemap:false});
  await bundle.close();
  if (output.length !== 1 || !output[0].code) throw Error('Expected a single script');
  const script = output[0].code.replace(/<\/script/gi,'<\\/script').replace(/\r\n/g,'\n');
  const css = (await Promise.all(styles.map(read))).join('\n').replace(/\r\n/g,'\n');
  let html = (await read(page))
    .replace("script-src 'self'","script-src 'wasm-unsafe-eval' "+integrity(script))
    .replace("worker-src 'self'","worker-src blob:")
    .replace("style-src 'self'",'style-src '+integrity(css))
    .replace("connect-src 'self'","connect-src 'none'")
    .replace(/  <link rel="stylesheet" href="[^"]+">\s*/g,'')
    .replace(/<link rel="stylesheet" href="[^"]+">\s*/g,'')
    .replace(/<script src="[^"]+" type="module"><\/script>/,()=>'<style>'+css+'</style>');
  let sample = '';
  if (page === 'index.html') {
    const lines = await rolldown({input:fileURLToPath(new URL('signal-worker.mjs',root)),platform:'browser'});
    const part = await lines.generate({format:'iife',sourcemap:false});
    await lines.close();
    if (part.output.length!==1 || !part.output[0].code) throw Error('Expected one line worker');
    const body=part.output[0].code.replace(/<\/script/gi,'<\\/script');
    sample += '<script type="text/plain" id="packedLines">'+body+'</script>';
    const data = await readFile(new URL('sample.stream',root));
    sample += '<template id="packedSample">'+data.toString('base64')+'</template>';
    const example = await readFile(new URL('objects.stream',root));
    sample += '<template id="packedObjects">'+example.toString('base64')+'</template>';
  }
  const packed = '<script type="text/plain" id="packedDetector">'+detector+'</script>';
  html = html.replace('</body>',()=>sample+packed+'<script>'+script+'</script></body>');
  if (/src="[^"]+\.mjs"|rel="stylesheet"/.test(html) || !html.includes('<style>')) throw Error('External asset in '+page);
  await writeFile(new URL(page,dist),html);
  console.log(page,Buffer.byteLength(html),'bytes');
}
for (const name of ['LICENSE-groundstation.txt','NOTICE-model.txt','README.md']) {
  await copyFile(new URL(name,root),new URL(name,dist));
}
