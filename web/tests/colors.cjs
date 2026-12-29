// Exercise the real viewer and receiver messages. Only a synthetic USB port exists.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {once}=require('node:events');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const {fakeDevices}=require('./video-device.cjs');
const shots=path.resolve(__dirname,'../../build/web-tests');

async function exercise(page,base,language){
  const {field,schedules}=await import('./fields.mjs');
  await page.goto(base+'?lang='+language);
  await page.evaluate(()=>localStorage.setItem('esp-fpv.video.size','fast'));
  await page.locator('#connect').click();
  await page.waitForFunction(()=>document.body.hasAttribute('data-picture'));
  await page.evaluate(()=>{
    testPort.freeze();
    testPort.report('C5VRX5 version=5.0.0-usbvideo23');
    testPort.report('STATUS channel=R5 freq=5806 fw=5.0.0-usbvideo23 signal=78 video=1');
    testPort.report('USBVIDEO on 160x288/240 4bit mode=fast auto=0 test=0');
  });
  for(const [index,color] of [[2,true],[3,true],[4,true],[4,false],[2,true]]){
    const schedule=schedules[index];
    const [width,height,lines,spread,profile]=schedule;
    const wire=Array.from({length:12},(_,i)=>Buffer.from(field(schedule,i,{color})).toString('base64'));
    await page.evaluate(({wire,width,height,lines,profile})=>{
      clearInterval(testPort.job);
      testPort.report('USBVIDEO on '+width+'x'+lines+'/'+height+' 4bit mode='+profile+' auto=0 test=0');
      const stream=wire.map(x=>Uint8Array.from(atob(x),s=>s.charCodeAt(0)));
      let n=0;
      testPort.job=setInterval(()=>testPort.feed(stream[(n++)%stream.length].slice()),17);
    },{wire,width,height,lines,profile});
    await page.waitForFunction(({width,color})=>{
      const $=id=>document.getElementById(id);
      const hint=$('qualityHint').textContent;
      return $('picture').width===width && $('trueColor').checked===color && hint.includes(width+' px') &&
        (color?/Color/.test(hint):/Solo brillo|Luma only/.test(hint));
    },{width,color});
    assert.match(await page.locator('#sizeNote').textContent(),/tres tamaños|three sizes/);
    assert.match(await page.locator('#dimensions').textContent(),new RegExp(width+' × '+height));
    assert.equal(await page.locator('#videoSize').inputValue(),profile);
    assert.ok([2,3].includes(spread));
    if(language==='es' && color) await page.screenshot({path:path.join(shots,'ntsc-'+width+'.png')});
  }
  await page.evaluate(()=>clearInterval(testPort.job));
}
(async()=>{
  await fs.mkdir(shots,{recursive:true});
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const browser=await (process.argv[2]==='webkit'?webkit:chromium).launch();
  try {
    const base='http://127.0.0.1:'+app.address().port+'/';
    const {Stream}=await import('../stream.mjs');
    const stream=new Stream(()=>{});
    stream.push(await fs.readFile(path.join(__dirname,'../sample.stream')));
    for(const lang of ['en','es']){
      const page=await browser.newPage({viewport:{width:1200,height:770}});
      page.setDefaultTimeout(4200);
      await page.addInitScript(fakeDevices,{tail:stream.length});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      try {
        await exercise(page,base,lang);
        assert.deepEqual(errors,[]);
      } catch(e) {
        console.error(await page.evaluate(()=>['qualityHint','sizeNote','dimensions','videoSize','trueColor','rows','damaged'].map(id=>{
          const el=document.getElementById(id);
          return [id,el.value,el.textContent.slice(0,100),el.checked];
        })),errors);
        throw e;
      } finally {await page.close();}
      console.log('OK',lang,'NTSC 160, 240 and 320, color loss and return');
    }
  } finally {await browser.close();app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
