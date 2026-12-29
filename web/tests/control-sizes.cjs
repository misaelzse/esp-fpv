// The real Controls view with a video-only fake serial transport, no USB access.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {once} = require('node:events');
const {chromium,webkit} = require('playwright');
const {fakeDevices} = require('./video-device.cjs');
const output=path.resolve(__dirname,'../../build/web-tests');
const screens=[[1920,1080],[1830,911],[1750,875],[1700,900],[1651,840],[1520,830],[1440,790],[1379,710],
  [1280,720],[1230,700],[1229,666],[1100,640],[1024,768],[890,527],[820,390],[700,390],
  [568,320],[390,844],[320,568]];

async function run(browser,base,lang) {
  const page=await browser.newPage({viewport:{width:1440,height:790}});
  const issues=[];
  page.on('pageerror',error=>issues.push(error.message));
  page.setDefaultTimeout(4800);
  const stream=new (await import('../stream.mjs')).Stream(()=>{});
  stream.push(await fs.readFile(path.join(__dirname,'../sample.stream')));
  await page.addInitScript(fakeDevices,{tail:stream.length});
  await page.goto(base+'?mode=controls&lang='+lang);
  await page.locator('#benchConnect').click();
  await page.waitForFunction(()=>document.body.hasAttribute('data-picture'));
  assert.equal(await page.locator('#benchSizes').isVisible(),false);
  await page.evaluate(()=>{
    testPort.report('C5VRX5 version=5.0.0-usbvideo23');
    testPort.report('STATUS channel=R5 freq=5806 fw=5.0.0-usbvideo23 signal=78 video=1');
    testPort.report('USBVIDEO on 160x288/240 4bit mode=fast auto=1 test=0');
  });
  const key=k=>page.locator('#benchSizes [data-size="'+k+'"]');
  const accept=async(k,line)=>{
    await page.waitForFunction(k=>testPort.commands.filter(c=>c==='P'||c==='p').join('')===k,k);
    await page.evaluate(s=>testPort.report('USBVIDEO on '+s+' test=0'),line);
  };
  const applied=async k=>page.waitForFunction(k=>document.querySelector('#benchSizes [data-size="'+k+'"]').getAttribute('aria-pressed')==='true' &&
    document.getElementById('benchSizes').getAttribute('aria-busy')==='false',k);
  await accept('P','160x288/240 4bit mode=fast auto=0');
  await accept('PP','240x288/240 4bit mode=normal auto=0');
  await accept('PPP','320x288/240 4bit mode=sharp auto=0');
  await applied('sharp');
  assert.equal(await page.evaluate(()=>localStorage.getItem('esp-fpv.video.size')),null);
  assert.equal(await key('sharp').getAttribute('aria-label'),lang==='es'?'Nítido 320 px':'Sharp 320 px');
  const failures=[];
  for (const [width,height] of screens) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(75);
    const errors=await page.evaluate(()=>{
      const result=[];
      const seen=[];
      for(const b of document.querySelectorAll('#benchHeader button,#benchHeader time,#benchLinks>div,.benchBrand')) {
        const r=b.getBoundingClientRect();
        if (!r.width || !r.height)continue;
        const id=b.id||b.dataset.size||b.className;
        if (r.right>innerWidth+.5 || r.left<-.5 || r.bottom>innerHeight+.5 || r.top<-.5)result.push('outside '+id);
        if (b.dataset.size && r.width<31)result.push('size '+id);
        if(b.dataset.size && !b.disabled && !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))result.push('covered '+id);
        for(const [name,other] of seen)if(Math.min(other.right,r.right)-Math.max(other.left,r.left)>1 &&
          Math.min(other.bottom,r.bottom)-Math.max(other.top,r.top)>1)result.push(name+' overlaps '+id);
        seen.push([id,r]);
      }
      return result;
    });
    if (lang==='es' && ([1440,1100,820,390].includes(width)||errors.length))
      await page.screenshot({path:path.join(output,'profiles-'+width+'.png')});
    if(errors.length)failures.push([width,errors]);
  }
  await key('normal').click();
  await accept('PPPp','160x288/240 4bit mode=fast auto=1');
  await accept('PPPpP','160x288/240 4bit mode=fast auto=0');
  await accept('PPPpPP','240x288/240 4bit mode=normal auto=0');
  await applied('normal');
  await key('fast').click();
  await accept('PPPpPPp','160x288/240 4bit mode=fast auto=1');
  await accept('PPPpPPpP','160x288/240 4bit mode=fast auto=0');
  await applied('fast');
  await key('sharp').click();
  await accept('PPPpPPpPP','240x288/240 4bit mode=normal auto=0');
  await accept('PPPpPPpPPP','320x288/240 4bit mode=sharp auto=0');
  await applied('sharp');
  assert.equal(await page.evaluate(()=>localStorage.getItem('esp-fpv.video.size')),'sharp');
  assert.deepEqual(issues,[]);
  assert.deepEqual(failures,[]);
  console.log('OK',lang,screens.length,'layouts, confirmed 320 → 240 → 160 → 320');
  await page.close();
}

(async()=>{
  await fs.mkdir(output,{recursive:true});
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const browser=await (process.argv[2]==='webkit'?webkit:chromium).launch();
  try {
    for (const lang of ['es','en'])await run(browser,'http://127.0.0.1:'+app.address().port+'/',lang);
  } finally {await browser.close();app.closeAllConnections();app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
