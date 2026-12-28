// The inputs are moving browser canvases and synthetic camera labels. No real camera.
const {strict: assert} = require('node:assert');
const path = require('node:path');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const {chromium,webkit} = require('playwright');
const out = path.resolve(__dirname,'../../build/web-tests');

function mock() {
  const state = window.devices = {asked:[], lists:0, tracks:[], granted:false, mode:'normal'};
  const source = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    const rendered = canvas.captureStream(15);
    const track = rendered.getVideoTracks()[0];
    state.tracks.push(track);
    let n = 0;
    const timer = setInterval(()=>{
      if (track.readyState === 'ended') return clearInterval(timer);
      if (state.mode === 'stalled') return;
      ctx.fillStyle = '#20558a';
      ctx.fillRect(0,0,640,360);
      ctx.fillStyle = '#ffb84e';
      ctx.fillRect((n++*9)%600,90,40,180);
    },58);
    return rendered;
  };
  state.unplug = () => {
    const track = state.tracks.at(-1);
    track.stop();
    track.dispatchEvent(new Event('ended'));
  };
  const media = {
    async enumerateDevices() {
      state.lists++;
      if (!state.granted) return [{kind:'videoinput',label:'',deviceId:''}];
      return [
        {kind:'videoinput',label:'Built-in camera', deviceId:'first'},
        {kind:'audioinput',label:'Microphone', deviceId:'mic'},
        {kind:'videoinput',label:'USB Capture · Test card', deviceId:'usb-video'},
      ];
    },
    async getUserMedia(request) {
      state.asked.push(request);
      if (state.mode === 'deny') throw new DOMException('No','NotAllowedError');
      if (state.mode === 'wait') await new Promise(resolve=>{state.resume=resolve;});
      if (request.audio!==false) throw Error('unexpected audio');
      state.granted=true;
      return source();
    },
  };
  Object.defineProperty(navigator,'mediaDevices',{value:media,configurable:true});
}

async function run(engine,url) {
  const browser=await ({chromium,webkit})[engine].launch();
  const errors=[];
  const requests=[];
  try {
    const page=await browser.newPage({viewport:{width:1280,height:824},acceptDownloads:true});
    page.setDefaultTimeout(18000);
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
    await page.addInitScript(mock);
    await page.addInitScript(require('./radio-device.cjs').fakeSerial);
    await page.goto(url);
    const click = name=>page.click('#'+name);
    const field = name=>page.textContent('#'+name);
    const shot = name=>engine!=='webkit' && page.screenshot({path:path.join(out,'camera-'+name+'.png'),fullPage:true});
    const get = key=>page.evaluate(key=>devices[key],key);
    const mode = value=>page.evaluate(v=>devices.mode=v,value);
    await click('cameraLink');
    await page.waitForSelector('body[data-state="idle"]');
    assert.equal(await get('lists'),0);
    assert.deepEqual(await get('asked'),[]);
    await shot('start');
    await mode('deny');
    await click('listInputs');
    await page.waitForSelector('#notice:visible');
    assert.match(await field('notice'),/denegó/);
    await click('settings');
    await page.click('#language [lang=en]');
    assert.match(await field('notice'),/denied camera access/);
    await page.click('#language [lang=es]');
    await click('closeDrawer');
    await mode('wait');
    await click('listInputs');
    await page.waitForFunction(()=>!!devices.resume);
    await click('listInputs');
    await page.evaluate(()=>devices.resume());
    await page.waitForFunction(()=>devices.tracks.length===1&&devices.tracks[0].readyState==='ended');
    assert.equal(await page.locator('#startCamera').isHidden(),true);
    await mode('normal');
    await click('listInputs');
    assert.equal(await page.locator('#cameraInput option').count(),3);
    assert.equal(await page.locator('#startCamera').isDisabled(),true);
    await page.setViewportSize({width:375,height:700});
    await shot('listed');
    await page.selectOption('#cameraInput','usb-video');
    await page.setViewportSize({width:1280,height:824});
    const before = (await get('asked')).length;
    await click('startCamera');
    await page.waitForSelector('#picture:visible');
    const actions = await get('asked');
    assert.equal(actions.length,before+1);
    assert(actions.every(a=>a.audio===false));
    assert.deepEqual(actions.at(-1).video.deviceId,{exact:'usb-video'});
    assert.equal(await field('dimensions'),'640 × 360');
    assert.equal(await field('deviceName'),'USB Capture · Test card');
    await page.waitForFunction(()=>+document.querySelector('#frames').textContent>=3);
    const rgb = await page.evaluate(()=>Array.from(document.querySelector('#picture').getContext('2d').getImageData(2,5,1,1).data));
    assert(rgb[2]>rgb[1] && rgb[1]>rgb[0]);
    await shot('video');
    await require('./with-video.cjs')(page,shot,'esp8266');
    await click('gridButton');
    const grid = () => page.locator('#gridLines').boundingBox();
    const fit = await grid();
    assert(Math.abs(fit.width-1280)<1 && Math.abs(fit.height-720)<1 && Math.abs(fit.y-52)<1, JSON.stringify(fit));
    await click('fitButton');
    assert(Math.abs((await grid()).height-824)<1);
    await click('imageButton');
    await page.check('#monochrome');
    assert.match(await page.locator('#picture').evaluate(node => getComputedStyle(node).filter), /grayscale/);
    assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelector('#picture').getContext('2d').getImageData(2,5,1,1).data)),rgb);
    await click('resetImage');
    await click('closeImage');
    assert(await page.locator('#gridLines').isHidden());
    await click('picture');
    assert(await page.locator('#settings').isHidden());
    assert(await page.locator('#source').isVisible());
    await page.locator('#picture').press('Enter');
    assert(await page.locator('#stopSlot #startCamera').isVisible());
    // A muted USB input must hide stale video, restore the stop control,
    // and resume without a second permission prompt or new camera request.
    await click('picture');
    await page.evaluate(()=>Object.defineProperty(devices.tracks.at(-1),'muted',{
      configurable:true, get(){ return devices.mode==='stalled'; }
    }));
    await mode('stalled');
    await page.waitForSelector('#picture',{state:'hidden'});
    assert(await page.locator('#startCamera').isVisible());
    assert(await page.locator('#photo').isDisabled());
    assert.equal(await field('state'),'Esperando imagen');
    await mode('normal');
    await page.waitForSelector('#picture:visible');
    assert.equal((await get('asked')).length,before+1);
    assert(await page.locator('#photo').isEnabled());
    await click('settings');
    await page.click('#language [lang=en]');
    await click('closeDrawer');
    assert.equal(await field('state'),'Receiving video');
    assert.equal(await field('deviceName'),'USB Capture · Test card');
    assert.equal(await page.locator('#cameraInput').inputValue(),'usb-video');
    assert.equal(await page.locator('#cameraInput option').first().textContent(),'Select camera…');
    assert.equal((await get('asked')).length,before+1);
    await page.setViewportSize({width:320,height:740});
    await shot('phone');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    const [photo]=await Promise.all([page.waitForEvent('download'),click('photo')]);
    const png=await fs.readFile(await photo.path());
    assert.equal(png.readUInt32BE(16),640);
    assert.equal(png.readUInt32BE(20),360);
    if(engine==='chromium'){
      await click('record');
      await page.waitForFunction(()=>document.getElementById('record').getAttribute('aria-pressed')==='true');
      await page.waitForFunction(()=>/0:0[1-9]/.test(document.querySelector('#record').textContent));
      const [clip]=await Promise.all([page.waitForEvent('download'),click('record')]);
      await clip.saveAs(path.join(out,'uvc-test'+path.extname(clip.suggestedFilename())));
    }
    await click('startCamera');
    await page.waitForSelector('body[data-state="idle"]');
    assert(await page.evaluate(()=>devices.tracks.every(t=>t.readyState==='ended')));
    await click('startCamera');
    await page.waitForSelector('#picture:visible');
    await page.evaluate(()=>devices.unplug());
    await page.waitForSelector('#notice:visible');
    assert.match(await field('notice'),/disconnected/);
    assert.equal(await page.locator('#picture').isHidden(),true);
    assert.equal(await page.locator('#photo').isDisabled(),true);
    assert.deepEqual(requests.filter(u=>!u.startsWith(new URL('.',url).href)&&!u.startsWith('data:')),[]);
    assert.deepEqual(errors,[]);
    console.log(engine,'OK · no camera on page load, permission failure, cancellation, source selection, USB capture simulation, signal loss and recovery, photo, disconnect and device removal');
  } finally {
    if(errors.length) console.error(errors.slice(0,3));
    await browser.close();
  }
}

(async()=>{
  await fs.mkdir(out,{recursive:true});
  if (process.env.PORTABLE === '1') {
    const file = require('node:url').pathToFileURL(path.resolve(out,'../visor-usb/index.html')).href;
    for (const engine of process.argv.length>2 ? process.argv.slice(2) : ['chromium','webkit']) await run(engine,file);
    return;
  }
  const {server}=await import('../server.mjs');
  const app=server().listen(0,'127.0.0.1');
  await once(app,'listening');
  try {
    for (const engine of process.argv.length>2 ? process.argv.slice(2) : ['chromium','webkit'])
      await run(engine,'http://127.0.0.1:'+app.address().port+'/');
  } finally {app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
