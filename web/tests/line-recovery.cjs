// The same page holds two separate synthetic ports. Only the video fixture
// receives C5 keys. This test never opens a physical device.
'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');
const {fakeDevices}=require('./video-device.cjs');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const {out,version,make,file}=require('./line-fixture.cjs');
const engine=process.argv[2]||'chromium';
const seconds=Number(process.env.LINE_SECONDS||9);
const rows='USBVIDEO on 320x288/240 4bit mode=sharp auto=0 test=0';

async function run(browser,base,stream,bytes){
  const page=await browser.newPage({viewport:{width:1440,height:820}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  const click=id=>page.locator('#'+id).click();
  const wait=(f,v)=>page.waitForFunction(f,v);
  const sent=()=>page.evaluate(()=>testPort.commands.filter(c=>['r','w','q'].includes(c)));
  const connect=async(ver,phone=false)=>{
    await page.goto(base+'?lang=en');
    await page.evaluate(()=>{try{localStorage.setItem('esp-fpv.video.size','sharp');}catch{}});
    await click('connect');
    await wait(()=>document.body.hasAttribute('data-picture'));
    await page.evaluate(({ver,rows,data})=>{
      window.data=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      testPort.report('C5VRX5 version=5.0.0-usbvideo'+ver);
      testPort.report(rows);
      window.savedAt=performance.now();
      window.stats={send:0,longest:0};
    },{ver,rows,data:bytes.toString('base64')});
    await click('imageButton');
    if(phone || ver<30) {
      await page.waitForTimeout(350);
      assert.ok(!await page.isVisible('#lineMode'));
      await page.evaluate(()=>{
        const el=document.getElementById('lineMode');
        el.value='coded';
        el.dispatchEvent(new Event('change'));
      });
      assert.deepEqual(await sent(),[]);
      await click('closeImage'); await click('connect');
      return;
    }
    await page.waitForSelector('#lineMode:enabled');
    await page.evaluate(()=>testPort.freeze());
  };
  const choose=async()=>{
    await page.selectOption('#lineMode','coded');
    await wait(()=>testPort.commands.at(-1)==='r');
    await page.evaluate(()=>testPort.report('USBVIDEO on lines=coded'));
  };
  const restore=async()=>{
    await wait(()=>testPort.commands.filter(c=>c==='r').length===2);
    await page.evaluate(rows=>{
      testPort.report(rows);testPort.resume();
    },rows);
    await wait(()=>document.body.hasAttribute('data-picture') &&
      document.getElementById('picture').width===320 && document.getElementById('lineMode').value==='rows');
    assert.deepEqual(await sent(),['r','r']);
    if(await page.isVisible('#closeImage')) await click('closeImage');
    await page.waitForSelector('#quality:visible');
    await click('connect');
  };
  try {
    await page.addInitScript(fakeDevices,stream);
    await connect(29);
    await connect(version);
    await choose();
    await restore(); // confirmed mode but no valid lines
    await connect(version);
    await page.evaluate(()=>{window.Worker=class {constructor(){throw Error('Unavailable');}};});
    await choose();
    await page.evaluate(()=>testPort.feed(window.data.slice(0,800)));
    await restore();
    console.log('OK v29, silent signal and unavailable worker return to rows.');
    await connect(version);
    await page.evaluate(()=>{
      window.Worker=class Delayed extends Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message',event=>{
            event.stopImmediatePropagation();
            setTimeout(()=>{
              this.onmessage?.(event);
              if(event.data.count) window.delayedLine=true;
            },550);
          });
        }
      };
    });
    await choose();
    await page.evaluate(()=>testPort.feed(window.data.slice(0,3500)));
    await wait(()=>window.delayedLine);
    await page.waitForTimeout(90);
    assert.ok(!await page.evaluate(()=>document.body.hasAttribute('data-picture') &&
      document.getElementById('picture').width===640),'expired worker output was shown as a live picture');
    await restore();
    console.log('OK late worker response stays off screen.');
    await connect(version);
    await choose();
    await page.evaluate(()=>{
      testPort.feed(window.data.slice(0,3500));
    });
    await wait(()=>document.body.hasAttribute('data-picture') && document.getElementById('picture').width===640);
    await wait(()=>document.body.hasAttribute('data-stale'));
    await page.evaluate(()=>testPort.feed(window.data.slice(-2300)));
    await wait(()=>document.getElementById('picture').width===640 &&
        !document.body.hasAttribute('data-stale') && document.body.hasAttribute('data-picture'));
    // A whole second of the old channel must not survive after the packet gap.
    const used=await page.evaluate(()=>{
      const c=document.getElementById('picture'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let n=0;
      for(let y=0;y<c.height;y++) if(p[(y*c.width+610)*4]>10) n++;
      return n;
    });
    assert.ok(used>0 && used<140,'old lines seen '+used);
    if(await page.isVisible('#closeImage')) await click('closeImage');
    await click('connect');
    await wait(()=>testPort.closed===1);
    assert.deepEqual(await sent(),['r','r']);
    console.log('OK gap and clean close',used);
    await connect(version);
    await choose();
    await page.evaluate(()=>{
      let offset=0,prior=performance.now(),expected=0;
      function push(){
        const now=performance.now();
        const n=Math.min(60000,Math.floor((now-prior)*data.length/2000));
        prior=now;expected+=n;
        while(expected>=512) {
          const size=Math.min(512,data.length-offset);
          testPort.feed(data.slice(offset,offset+size));
          offset=(offset+size)%data.length;
          expected-=size;
          stats.send+=size;
        }
      }
      window.live=setInterval(push,4);
    });
    await wait(()=>document.body.hasAttribute('data-picture') && document.getElementById('picture').width===640);
    if(await page.isVisible('#closeImage')) await click('closeImage');
    await click('flightBadge');
    await page.screenshot({path:path.join(out,'line-link-'+engine+'.png')});
    await click('flightWithVideo');
    await wait(()=>document.body.hasAttribute('data-console'));
    assert.deepEqual(await sent(),['r']);
    assert.equal(await page.evaluate(()=>testPort.closed),0);
    await page.evaluate(fakeSerial);
    await page.evaluate(fakeDrive);
    await page.evaluate(()=>{
      fixture.kind='c3';
      const commands=fixture.drive.commands;
      let last=null;
      commands.push=function(frame){
        const t=performance.now();if(last!==null) stats.longest=Math.max(stats.longest,t-last);
        last=t;return Array.prototype.push.call(this,frame);
      };
    });
    await click('flightConnect');
    await page.check('#flightSafe');await click('flightStart');
    await wait(()=>document.getElementById('flightDeck').dataset.phase==='live');
    await page.waitForTimeout(440);
    assert.equal(await page.isDisabled('#lineMode'),true);
    await page.evaluate(()=>{
      const el=document.getElementById('lineMode');
      el.value='fine';el.dispatchEvent(new Event('change'));
    });
    for(let i=0;i<seconds;i++) {
      await page.waitForTimeout(1000);
      const x=await page.evaluate(()=>({
        phase:document.getElementById('flightDeck').dataset.phase,
        video:document.body.dataset.state,drops:document.getElementById('signalDrops').textContent,
        rows:+document.getElementById('rows').textContent,
        commands:fixture.drive.commands.length,bytes:stats.send
      }));
      assert.equal(x.phase,'live',JSON.stringify(x));
      assert.equal(x.video,'video');
      assert.ok(x.rows>0 && x.commands>5);
    }
    const stats=await page.evaluate(()=>({...window.stats,count:fixture.drive.commands.length,
      arm:fixture.drive.commands.some(x=>x.arm),throttle:fixture.drive.commands.some(x=>x.sticks.split(' ')[3]!=='1000'),
      drops:document.getElementById('signalDrops').textContent,rows:document.getElementById('rows').textContent,
      crc:document.getElementById('damaged').textContent,rate:document.getElementById('signalRate').textContent}));
    console.log('Combined synthetic ports',JSON.stringify(stats));
    assert.equal(stats.arm,false);assert.equal(stats.throttle,false);assert.equal(stats.crc,'0');
    if (!process.env.PROFILE_LINES) assert.equal(stats.drops,'0');
    assert.ok(stats.longest<280);
    assert.deepEqual(await sent(),['r']);
    // A surprise video loss deliberately stops the bench, even disarmed.
    // A manual release from the Video menu has its own test in station.cjs.
    await page.evaluate(()=>{clearInterval(live);testPort.unplug();});
    await wait(()=>document.body.dataset.state==='idle' && !document.body.hasAttribute('data-picture'));
    await wait(()=>document.getElementById('flightDeck').dataset.phase==='lost' &&
      fixture.closed===1 && testPort.closed===1);
    assert.equal(await page.evaluate(()=>fixture.drive.armed),false);
    const last=await page.evaluate(()=>fixture.writes.join('').trim().split('\n'));
    assert.equal(last.filter(line=>line==='STOP').length,1);
    assert.equal(last.at(-1),'STOP');
    assert.match(last.at(-2),/^B2 \d+ 1500 1500 1500 1000 0 0$/);
    const n=await page.evaluate(()=>fixture.drive.commands.length);
    await page.waitForTimeout(360);
    assert.equal(await page.evaluate(()=>fixture.drive.commands.length),n);
    await page.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{value:'Android synthetic test',configurable:true}));
    await connect(version,true);
    assert.deepEqual(errors,[]);
    console.log('OK simulated USB loss, disarmed control and desktop-only options');
  } catch(error) {
    console.error(await page.evaluate(()=>({state:document.body.dataset.state,phase:document.querySelector('#flightDeck')?.dataset?.phase,
      mode:document.querySelector('#lineMode')?.value,hidden:document.getElementById('lineChoices')?.hidden,
      commands:testPort.commands,notice:document.querySelector('#notice')?.textContent})));
    await page.screenshot({path:path.join(out,'line-recovery-fail-'+engine+'.png')});
    throw error;
  } finally {await page.close();}
}
(async()=>{
  const {Stream}=await import('../stream.mjs');
  const sample=await fs.readFile(path.join(__dirname,'../sample.stream'));
  const parser=new Stream(()=>{});
  parser.push(sample);
  await make(['ntsc'],['coded']);
  const bytes=await fs.readFile(file('ntsc','coded'));
  const server=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(server,'listening');
  const base=process.env.PORTABLE==='1'?pathToFileURL(path.join(out,'../visor-usb/index.html')).href:'http://127.0.0.1:'+server.address().port+'/';
  const browser=await (engine==='webkit'?webkit:chromium).launch();
  try{await run(browser,base,{fixture:sample.toString('base64'),tail:parser.length},bytes);}
  finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
