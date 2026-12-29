// Use the receiver C sources for both decoder and combined-port tests.
// SIGNAL_DIR can supply precomputed synthetic captures of a different build.
const fs=require('node:fs/promises');
const path=require('node:path');
const {promisify}=require('node:util');
const run=promisify(require('node:child_process').execFile);
const out=path.resolve(__dirname,'../../build/web-tests');
const root=path.resolve(__dirname,'../../video/firmware');
const {readFileSync}=require('node:fs');
const version=Number(process.env.SIGNAL_VERSION||readFileSync(path.join(root,'version.txt'),'utf8').trim().replace('usbvideo',''));
const controlled=!!process.env.SIGNAL_DIR;

async function make(standards=['ntsc','pal'],modes=['coded','fine','samples']) {
  if (controlled) return;
  await fs.mkdir(out,{recursive:true});
  const script=path.join(out,'line-source-'+process.pid);
  try {
    await run(process.env.CC||'cc',['-std=gnu11','-O2','-I'+root+'/src','-I'+root+'/tests',
      path.join(__dirname,'line-source.c'),...['vstream','vidcap','vidrow','chroma','vidmode','testcard','rawline','phase_code'].map(x=>root+'/src/'+x+'.c'),'-lm','-o',script]);
    for (const std of standards) for (const mode of modes) {
      const {stdout}=await run(script,[std,mode,'2000','24','950'],{encoding:'buffer',maxBuffer:3000000});
      await fs.writeFile(file(std,mode),stdout);
    }
  } finally { await fs.rm(script,{force:true}); }
}
const file=(std,mode)=>path.join(process.env.SIGNAL_DIR||out,version+'-'+std+'-'+mode+'-24.stream');
module.exports={out,version,make,file};
