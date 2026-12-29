// Run with Playwright on NODE_PATH. No access to physical USB hardware.
const {strict:assert}=require('node:assert');
const {once}=require('node:events');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,webkit}=require('playwright');

function fakeDisplay(){
  const channels={B1:5733,B2:5752,A1:5865,R2:5695,R3:5732,F1:5740};
  let controller;
  const encoder=new TextEncoder();
  const send=line=>controller.enqueue(encoder.encode(line+'\r\n'));
  const info={chan:'B1',mhz:5733,wide:0,gray:0,auto:1,scan:0,sync:0,test:0,fps:'0.0',sd:29822,fs:3,canfmt:1,busy:0,rec:0,sec:0,file:0,meter:1,signal:-1,frames:0,mute:0,page:0};
  const s=window.sim={cmds:[],wrong:false,opens:0,closed:0,send,
    next(v={}){Object.assign(info,v);send('LCD_STATE v=1 '+Object.entries(info).map(([k,n])=>k+'='+n).join(' '));},
    unplug(){controller.close();},
  };
  const port={getInfo(){return {usbVendorId:0x303a,usbProductId:0x1001};},
    async open(options){
      if(options.baudRate!==115200)throw Error('speed');
      s.opens++;
      this.readable=new ReadableStream({start(c){controller=c;}});
      this.writable=new WritableStream({write(bytes){
        const text=new TextDecoder().decode(bytes);
        if(text==='\nT\n'){send('LCD_C5 v=1');return;}
        if(!/^:[^\n]+\n$/.test(text))throw Error('bad command framing');
        const body=text.slice(1,-1);
        s.cmds.push(body);
        const [op,ch,wide,gray,auto,meter]=body.split(' ');
        if(op==='PREPARE')send('LCD_CONFIRM token=1234ABC7 mib=29822');
        if(op==='START')Object.assign(info,{rec:1,file:2,sec:1,frames:12});
        if(op==='STOP'){
          Object.assign(info,{rec:0});
          send('LCD_AVI file=00002 frames=12 ms=1010 bytes=30000 test=0 verify=1 skipped=0 limited=0');
        }
        if(op==='SCAN')Object.assign(info,{scan:1,sync:0});
        if(op==='CANCEL')Object.assign(info,{chan:ch,mhz:channels[ch],scan:0,auto:0});
        if(op==='SET'||op==='SAVE')Object.assign(info,{chan:ch,mhz:channels[ch],wide,gray,auto,meter});
        send('LCD_ACK cmd='+op+' result=OK');
        s.next();
        if(op==='SCAN'){
          send('LCD_STEP chan=R3 mhz=5732');
          send('LCD_MAP seen=030000000000 hits=020000000000');
        }
      }});
      if(s.wrong){send('STATUS channel=B1 freq=5733');return;}
      send('LCD_MAP seen=000000000000 hits=000000000000');
      s.next();
    },
    async close(){s.closed++;this.readable=this.writable=null;}
  };
  Object.defineProperty(navigator,'serial',{configurable:true,value:{
    getPorts:async()=>[], requestPort:async()=>port,
    addEventListener(){}, removeEventListener(){},
  }});
}

async function main(){
  const {server}=await import('../server.mjs');
  const app=server();
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const engine=process.env.WEBKIT?webkit:chromium;
  let browser;
  try{
    browser=await engine.launch();
    const page=await browser.newPage({viewport:{width:1250,height:840}});
    const errors=[];
    page.setDefaultTimeout(2800);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
    const out=path.resolve(__dirname,'../../build/web-tests');
    await fs.mkdir(out,{recursive:true});
    const shot=async name=>{if(engine===chromium)await page.screenshot({path:path.join(out,'display-'+name+'.png'),animations:'allow',caret:'initial'});};
    const click=id=>page.locator('#display'+id).click();
    const get=id=>page.locator('#display'+id).textContent();
    const writes=()=>page.evaluate(()=>sim.cmds);
    const wait=expr=>page.waitForFunction(expr);
    const location=process.env.C5_PAGE||'http://127.0.0.1:'+app.address().port+'/';
    await page.addInitScript(fakeDisplay);
    await page.goto(location);
    await shot('intro');
    // Choosing a display through the ordinary video entry closes the port and
    // routes to the right panel without sending a video or radio command.
    await page.locator('#connect').click();
    await wait(()=>displayPanel.open&&sim.closed===1);
    assert.deepEqual(await writes(),[]);
    await click('Close');
    await click('Open');
    await shot('offline');
    await click('Connect');
    await wait(()=>document.getElementById('displayChannel').textContent==='B1');
    assert.deepEqual(await writes(),[]);
    assert.equal(await page.locator('#displayGrid button').count(),48);
    assert.ok(await page.locator('#displayRecord').isDisabled());
    assert.ok(await page.locator('#displayGrid').isHidden());
    // A sweep on the board found E7 as a candidate, but the receiver never
    // confirmed video. The map and result can arrive without the step events.
    await page.evaluate(()=>sim.next({sync:1,fps:'29.9',signal:76}));
    await wait(()=>!document.getElementById('displayRecord').disabled);
    await page.evaluate(()=>{
      sim.send('LCD_MAP seen=ffffffffffff hits=000000400000');
      sim.send('SCAN result=found channel=E7');
    });
    await wait(()=>document.getElementById('displayChannel').textContent==='E7');
    assert.equal(await get('MHz'),'5925');
    assert.ok(await page.locator('#displayRecord').isDisabled(),'E7 needs its own video lock');
    assert.equal(await page.locator('#displayScale .lit').count(),0);
    assert.ok(await page.locator('#displayGrid').isHidden());
    await page.evaluate(()=>sim.next({chan:'E7',mhz:5925,sync:0,signal:-1,fps:'0.0'}));
    await page.evaluate(()=>sim.next({chan:'B1',mhz:5733}));
    await wait(()=>document.getElementById('displayChannel').textContent==='B1');
    assert.ok(await page.locator('#displayRecord').isDisabled());
    assert.deepEqual(await writes(),[]);
    // Manual tuning holds the requested channel even with auto initially enabled.
    assert.ok(await page.locator('#displayAuto').isChecked());
    await click('Next');
    assert.equal((await writes()).at(-1),'SET B2 0 0 0 1');
    assert.ok(!await page.locator('#displayAuto').isChecked());
    await click('Auto');
    await page.locator('#displayPick').selectOption('B1');
    assert.equal((await writes()).at(-1),'SET B1 0 0 0 1');
    await click('Scan');
    await wait(()=>document.getElementById('displayChannel').textContent==='R3');
    assert.equal(await page.locator('#displayGrid [data-status=hit]').count(),1);
    await shot('scan');
    await page.locator('#displayGrid [data-channel="F1"]').click();
    assert.equal((await writes()).at(-1),'CANCEL F1');
    await wait(()=>document.getElementById('displayGrid').hidden);
    await click('Scan');
    await wait(()=>document.getElementById('displayChannel').textContent==='R3');
    await click('Scan');
    assert.equal((await writes()).at(-1),'CANCEL R3');
    assert.ok(await page.locator('#displayGrid').isHidden());
    await page.locator('#displayPick').selectOption('B1');
    await click('Next');
    assert.equal(await get('Channel'),'B2');
    await click('Prev');
    assert.equal(await get('Channel'),'B1');
    await click('Next');
    await click('Color');await click('Meter');await click('Auto');
    await page.locator('button[data-wide="1"]').click();
    await click('Save');
    assert.equal((await writes()).at(-1),'SAVE B2 1 1 1 0');
    await page.evaluate(()=>sim.next({sync:1,fps:'29.9',signal:76}));
    await wait(()=>!document.getElementById('displayRecord').disabled);
    assert.equal(await page.locator('#displayScale .lit').count(),8);
    await click('Record');
    await wait(()=>document.getElementById('displayRecord').getAttribute('aria-pressed')==='true');
    assert.ok(await page.locator('#displayScan').isDisabled());
    assert.ok(await page.locator('#displayPrepare').isDisabled());
    await shot('record');
    await click('Record');
    assert.ok((await get('Clip')).includes('FPV00002.AVI'));
    await page.evaluate(()=>sim.next({sync:0,fps:'0.0',signal:80}));
    await page.locator('#displayFormatBox summary').click();
    await click('Prepare');
    await page.locator('#displayPhrase').fill('NO');
    assert.ok(await page.locator('#displayErase').isDisabled());
    await page.locator('#displayPhrase').fill('BORRAR');
    assert.ok(await page.locator('#displayErase').isEnabled());
    await page.evaluate(()=>sim.next({sync:1}));
    await wait(()=>document.getElementById('displayConfirmation').hidden);
    assert.ok(!(await writes()).some(x=>x.startsWith('ERASE')));
    await page.evaluate(()=>sim.next({sync:0,signal:-1}));
    await click('Prepare');
    await page.locator('#displayPhrase').fill('BORRAR');
    await click('Erase');
    assert.equal((await writes()).at(-1),'ERASE 1234ABC7');
    await page.locator('#displayFormatBox summary').click();
    await page.evaluate(()=>sim.unplug());
    await wait(()=>document.getElementById('displayPanel').dataset.connected==='false');
    assert.ok((await get('Message')).includes('USB'));
    await click('Close');
    await page.locator('#quickLanguage').click();
    await click('Open');await click('Connect');
    await wait(()=>document.getElementById('displayPanel').dataset.connected==='true');
    assert.equal(await get('Title'),'C5 display');
    for(const [width,height] of [[870,540],[768,730],[710,570],[640,400],[490,670],[440,790],[430,760],[390,850],[360,740],[320,568]]){
      await page.setViewportSize({width,height});
      const metrics=await page.evaluate(()=>{
        const el=document.getElementById('displayPanel');
        const rect=id=>document.getElementById(id).getBoundingClientRect();
        const header=Array.from(document.querySelectorAll('.identity .brand, .identity button')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>0).sort((a,b)=>a.left-b.left);
        return [el.scrollWidth-el.clientWidth,rect('displayGrid').right<=innerWidth,
          header.every((r,i)=>r.left>=0 && r.right<=innerWidth+1 && (!i||r.left>=header[i-1].right-1))];
      });
      if(!metrics[2])console.log(await page.evaluate(()=>[...document.querySelectorAll('.identity .brand,.identity button')].map(x=>[x.id,Math.round(x.getBoundingClientRect().left),Math.round(x.getBoundingClientRect().right)])));
      assert.deepEqual(metrics,[0,true,true],width+'px '+metrics.join());
      if(width===390)await shot('phone');
    }
    await click('Close');
    await wait(()=>sim.closed>=3);
    const start=(await writes()).length;
    await page.evaluate(()=>{sim.wrong=true;});
    await click('Open');await click('Connect');
    await page.waitForTimeout(130);
    assert.ok(await page.locator('#displaySave').isDisabled());
    await click('Close');
    assert.equal((await writes()).length,start);
    assert.deepEqual(errors,[]);
    console.log('OK · LCD · 48 channels, cancel, preferences, recording, format guard, loss, wrong device, ES/EN and 320–1250 px');
  }finally{await browser?.close();app.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
