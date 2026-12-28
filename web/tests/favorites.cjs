const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {once} = require('node:events');
const portable = process.env.PORTABLE === '1';
const out=path.resolve(__dirname,'../../build/web-tests');
async function check(url) {
  require('node:fs').mkdirSync(out,{recursive:true});
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try {
      for (const lang of ['es','en']){
        const page=await browser.newPage({viewport:{width:390,height:844}});
        page.setDefaultTimeout(8000);
        const errors=[];
        page.on('request',request=>{if (!request.url().startsWith(new URL('.',url).href)&&!request.url().startsWith('data:')) errors.push(request.url())});
        page.on('pageerror',err=>errors.push(err.message));
        page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
        await page.addInitScript(()=>{
          const unexpected=()=>{throw Error('unexpected device request')};
          Object.defineProperty(navigator,'serial',{value:{requestPort:unexpected}});
          Object.defineProperty(navigator,'usb',{value:{requestDevice:unexpected}});
        });
        const field=id=>page.locator('#'+id).textContent();
        const click=id=>page.click('#'+id);
        const ids=()=>page.locator('#favoriteList button').evaluateAll(nodes=>nodes.map(n=>n.dataset.channel));
        const show=async(id, band='R')=>{
          await page.waitForSelector('#channelsView:visible');
          await page.locator('#bands button').filter({hasText:band}).click();
          await page.click('#channelGrid [data-channel='+id+']');
          await page.waitForFunction(ch=>document.querySelector('#tuned').textContent.startsWith(ch+' · '),id);
          await page.waitForSelector('#picture:visible');
          await click('channelButton');
        };
        const shot=async name=>{
          if(engine===chromium&&!portable) await page.screenshot({path:path.join(out,'favorites-'+name+'-'+lang+'.png')});
        };
        await page.goto(url+'?demo=channels&lang='+lang);
        await page.waitForSelector('#channelsView:visible');
        assert.equal(await field('tuned'),'R1 · 5658 MHz');
        assert.deepEqual(await ids(),[]);
        await shot('start');
        await click('saveChannel');
        assert.deepEqual(await ids(),['R1']);
        assert.equal(await field('tuned'),'R1 · 5658 MHz');
        await show('R7');
        await click('saveChannel');
        await show('F8','F');
        await click('saveChannel');
        assert.deepEqual(await ids(),['R1','R7','F8']);
        await page.click('#favoriteList [data-channel=R7]');
        await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='R7 · 5880 MHz');
        await page.waitForSelector('#picture:visible');
        await click('channelButton');
        await shot('saved');
        assert.match(await field('saveChannel'),lang==='es'?/Quitar R7/:/Remove R7/);
        await click('saveChannel');
        assert.deepEqual(await ids(),['R1','F8']);
        assert.equal(await field('tuned'),'R7 · 5880 MHz');
        await page.reload();
        await page.waitForSelector('#channelsView:visible');
        assert.deepEqual(await ids(),['R1','F8']);
        await page.click('#favoriteList [data-channel=F8]');
        await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='F8 · 5880 MHz');
        await page.waitForSelector('#picture:visible');
        await click('channelButton');
        for (const [width,height] of [[320,568],[390,844],[568,320],[667,375],[768,1024],[1280,820]]) {
          await page.setViewportSize({width,height});
          const issues=await page.evaluate(()=>{
            const drawer=document.getElementById('radioDrawer');
            return [drawer,...drawer.querySelectorAll('button')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+1).map(el=>[el.id,el.scrollWidth,el.clientWidth]);
          });
          assert.deepEqual(issues,[],'Overflow '+width+' '+JSON.stringify(issues));
        }
        await shot('desktop');
        await click('closeRadio');
        await click('sample');
        assert(await page.locator('#connect').isVisible());
        assert(await page.locator('#cameraLink').isVisible());
        await click('sample');
        await page.waitForSelector('#picture:visible');
        await click('channelButton');
        assert.deepEqual(await ids(),['R1','F8']);
        await page.evaluate(()=>localStorage.setItem('esp-droid.favorites',
          JSON.stringify(['F8','F8','R7','R0','bad',42,null,'L8','R1','R4','B3','F2'])));
        await page.reload();
        await page.waitForSelector('#channelsView:visible');
        assert.deepEqual(await ids(),['F8','R7','L8','R1','R4','B3','F2']);
        await page.setViewportSize({width:320,height:568});
        await page.click('#favoriteList [data-channel=F2]');
        await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='F2 · 5760 MHz');
        await page.evaluate(()=>localStorage.setItem('esp-droid.favorites','bad-json'));
        await page.reload();
        await page.waitForSelector('#channelsView:visible');
        assert.deepEqual(await ids(),[]);
        await page.addInitScript(() => { Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError');}}) });
        await page.reload();
        await page.waitForSelector('#channelsView:visible');
        await click('saveChannel');
        assert.deepEqual(await ids(),['R1']);
        assert(await page.locator('#noStorage').isVisible());
        assert.deepEqual(errors,[]);
        await page.close();
        console.log(engine.name(),lang,portable?'portable':'localhost','OK · mark/remove, duplicate frequencies, saved choices, corrupt/blocked storage, 6 sizes');
      }
    } finally { await browser.close(); }
  }
}
(async()=>{
  if (portable) return check(pathToFileURL(path.resolve(out,'../visor-usb/index.html')).href);
  const {server}=await import('../server.mjs');
  const app=server().listen(0,'127.0.0.1');
  await once(app,'listening');
  try { await check('http://127.0.0.1:'+app.address().port+'/'); }
  finally { app.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
