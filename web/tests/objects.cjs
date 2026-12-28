// Real offline COCO-SSD, deterministic local frames and a simulated UVC stream.
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');
const out = path.resolve(__dirname, '../../build/web-tests');
const portable = process.env.PORTABLE === '1';

function devices({rgb}) {
  const log = window.sources = {requested:[], devices:0, hidden:false, tracks:[]};
  Object.defineProperty(navigator,'serial',{value:{requestPort(){throw Error('unexpected USB request');}}});
  Object.defineProperty(navigator,'usb',{value:{requestDevice(){throw Error('unexpected USB request');}}});
  Object.defineProperty(navigator,'mediaDevices',{value:{
    async enumerateDevices(){
      log.devices++;
      return [{kind:'videoinput',deviceId:'reference',label:'Test card · 16/9'}];
    },
    async getUserMedia(options){
      log.requested.push(options);
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      canvas.width=640;
      canvas.height=360;
      const tiny = document.createElement('canvas');
      tiny.width=320;
      tiny.height=288;
      const bytes = Uint8ClampedArray.from(atob(rgb),ch=>ch.charCodeAt(0));
      tiny.getContext('2d').putImageData(new ImageData(bytes,320,288),0,0);
      const stream = canvas.captureStream(14);
      const [track] = stream.getVideoTracks();
      log.tracks.push(track);
      let n=0;
      const timer = setInterval(()=>{
        if (track.readyState==='ended') return clearInterval(timer);
        if (log.hidden) return;
        ctx.drawImage(tiny,0,0,640,360);
        ctx.fillStyle = (++n%2) ? '#181818' : '#484848';
        ctx.fillRect(0,0,4,4);
      },60);
      return stream;
    }
  }});
}

async function run(engine, url, rgb) {
  const browser = await {chromium,webkit}[engine].launch();
  const errors = [], unexpected = [];
  try {
    const page = await browser.newPage({viewport:{width:1280,height:820}, acceptDownloads:true});
    page.setDefaultTimeout(14000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text().slice(0,180));});
    page.on('request',r=>{
      if (![new URL('.',url).href,'blob:','data:'].some(prefix=>r.url().startsWith(prefix))) unexpected.push(r.url());
    });
    await page.addInitScript(devices,{rgb});
    const click = id => page.click('#'+id);
    const field = id => page.textContent('#'+id);
    const shot = name => engine==='chromium' && !portable && page.screenshot({path:path.join(out,'objects-'+name+'.png')});
    const cat = async (lang='es') => {
      await page.waitForFunction(word=>[...document.querySelectorAll('.objectBox span')].some(el=>
        el.textContent.startsWith(word) && el.offsetWidth>0),lang==='es'?'Gato':'Cat');
      assert.match(await field('detectionStatus'),/\d+ ms/);
    };
    const verifyDisplay = async (name,fill=false) => {
      const issues = await page.evaluate(fill=>{
        const bad=[];
        const video=document.querySelector('#picture').getBoundingClientRect();
        const tools=[...document.querySelectorAll('#videoControls button, .hud button, .hud .status,.hud .channel,.fps,#warning,#quickFit')].filter(e=>e.offsetWidth);
        const overlap=(a,b)=>a.left<b.right-1 && a.right>b.left+1 && a.top<b.bottom-1 && a.bottom>b.top+1;
        const bounds = {left:0,top:0,right:innerWidth,bottom:innerHeight};
        const docked = !fill && (innerHeight-video.height >= 304 || innerWidth-video.width >= 136);
        for(const btn of document.querySelectorAll('#videoControls button')){
          if (!btn.offsetWidth) continue;
          const r=btn.getBoundingClientRect(), icon=btn.querySelector('i').getBoundingClientRect();
          if(r.width<43.5||r.height<43.5)bad.push('small '+btn.id);
          if(icon.left<bounds.left-1||icon.top<bounds.top-1||icon.right>bounds.right+1||icon.bottom>bounds.bottom+1)bad.push('outside '+btn.id);
          if(docked && overlap(r,video))bad.push('blocks picture '+btn.id);
          if(!docked && !overlap(icon,video))bad.push('detached '+btn.id);
          if(!btn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))bad.push('blocked '+btn.id);
        }
        for(const el of document.querySelectorAll('.objectBox span')){
          const r=el.getBoundingClientRect();
          if (!r.width) bad.push('hidden label');
          for (const c of tools) {
            const ctrl = c.getBoundingClientRect();
            if (overlap(r,ctrl)) bad.push(['control overlap',c.id || c.className,
              [r.left,r.top,r.width,r.height],[ctrl.left,ctrl.top,ctrl.width,ctrl.height]]);
          }
          if (r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)bad.push('cropped label');
        }
        if(document.elementFromPoint(innerWidth/2,innerHeight/2)?.id!=='picture')bad.push('center blocked');
        if (document.body.hasAttribute('data-fill')!==fill)bad.push('crop setting');
        return bad;
      },fill);
      assert.deepEqual(issues,[],name+' '+JSON.stringify(issues));
    };
    const fit = async (name,fill=false) => {
      for(const [w,h] of [[320,568],[390,844],[568,320],[667,375],[844,390],[1024,600],[1280,820]]) {
        await page.setViewportSize({width:w,height:h});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        await verifyDisplay(name+' '+w+'x'+h,fill);
        if ([390,667,1280].includes(w)) await shot(name+'-'+w);
      }
    };
    const readPhoto = async () => {
      const [saved]=await Promise.all([page.waitForEvent('download'),click('photo')]);
      return fs.readFile(await saved.path());
    };

    let workers=0;
    page.on('worker',()=>workers++);
    await page.goto(url);
    await click('sample');
    await page.waitForSelector('#picture:visible');
    await click('imageButton');
    assert.equal(workers,0);
    assert(!await page.isChecked('#detectObjects'));
    await click('objectExample');
    await cat();
    assert.equal(workers,1);
    assert.equal(await field('standard'),'PAL · 4 bits');
    assert.equal(await field('source'),'Simulación');
    const score = await field('detectionStatus');
    await fit('c5');
    const photo = await readPhoto();
    if (engine === 'chromium' && !portable) {
      await click('record');
      await page.waitForFunction(()=>/0:0[1-9]/.test(document.getElementById('record').textContent));
      await cat();
      const [clip] = await Promise.all([page.waitForEvent('download'),click('record')]);
      const target = path.join(out,'objects-recording'+path.extname(clip.suggestedFilename()));
      await clip.saveAs(target);
      assert((await fs.stat(target)).size>500);
    }
    await click('picture');
    assert(await page.isHidden('#detectionLayer'));
    assert(await page.isHidden('#photo'));
    await page.keyboard.press('Escape');
    await cat();
    await click('settings');
    await page.click('#language [lang=en]');
    await click('closeDrawer');
    await cat('en');
    assert.equal(workers,1);
    await click('imageButton');
    await shot('controls');
    await page.locator('#confidence').press('End');
    await page.waitForFunction(()=>document.getElementById('detectionStatus').textContent.startsWith('No detections'));
    assert.equal(await page.locator('.objectBox').count(),0);
    await page.locator('#confidence').press('Home');
    await cat('en');
    await click('fitButton');
    await click('closeImage');
    await fit('c5-filled',true);
    await click('imageButton');
    await click('resetImage');
    assert(!await page.isChecked('#detectObjects'));
    assert.equal(await page.inputValue('#confidence'),'50');
    assert.equal(await page.locator('.objectBox').count(),0);
    await click('closeImage');
    assert.deepEqual(await readPhoto(),photo,'the overlay changed a saved picture');
    await click('sample');
    await page.waitForSelector('body[data-state=idle]');
    assert.deepEqual(await page.evaluate(()=>[sources.requested.length,sources.devices]),[0,0]);

    await click('cameraLink');
    await click('listInputs');
    await page.selectOption('#cameraInput','reference');
    await click('startCamera');
    await page.waitForSelector('#picture:visible');
    await click('imageButton');
    await click('detectObjects');
    await click('closeImage');
    await cat('en');
    const uvc = await field('detectionStatus');
    const before = Number(await field('frames'));
    // Force the late-appearing frame counter to grow while the boxes are
    // already on screen. A resize must not be necessary to avoid a collision.
    await page.setViewportSize({width:844,height:390});
    await click('fitButton');
    await page.evaluate(()=>{document.getElementById('rate').textContent='120.0 fps';});
    await verifyDisplay('late frame rate',true);
    await click('fitButton');
    await fit('uvc');
    await click('fitButton');
    await fit('uvc-filled',true);
    await page.waitForFunction(start=>Number(document.getElementById('frames').textContent)>start+8,before);
    const asked = await page.evaluate(()=>sources.requested);
    assert.equal(asked.length,1);
    assert.equal(asked[0].audio,false);
    await page.evaluate(()=>{sources.hidden=true;});
    await page.waitForSelector('#picture',{state:'hidden'});
    assert.equal(await page.locator('.objectBox').count(),0);
    await page.evaluate(()=>{sources.hidden=false;});
    await cat('en');
    await click('startCamera');
    assert.equal(await page.locator('.objectBox').count(),0);
    assert(!await page.isChecked('#detectObjects'));
    assert(await page.evaluate(()=>sources.tracks.every(t=>t.readyState==='ended')));
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log(engine,portable?'portable':'localhost','OK · C5',score,'· UVC',uvc,'· 28 overlay layouts, label translation, threshold, raw PNG, camera recovery, no external requests');
  } finally {
    if(errors.length)console.error(errors.slice(0,4));
    await browser.close();
  }
}

(async()=>{
  await fs.mkdir(out,{recursive:true});
  const {Stream,Picture}=await import('../stream.mjs');
  const p=new Picture(), stream=new Stream(row=>p.put(row));
  stream.push(await fs.readFile(path.join(__dirname,'../objects.stream')));
  const rgb=Buffer.from(p.rgba).toString('base64');
  const engines=process.argv.length>2?process.argv.slice(2):['chromium','webkit'];
  if(portable){
    for(const engine of engines)await run(engine,pathToFileURL(path.resolve(out,'../visor-usb/index.html')).href,rgb);
  } else {
    const {server}=await import('../server.mjs');
    const app=server().listen(0,'127.0.0.1');
    await once(app,'listening');
    try { for(const engine of engines)await run(engine,'http://127.0.0.1:'+app.address().port+'/',rgb); }
    finally{app.close();}
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
