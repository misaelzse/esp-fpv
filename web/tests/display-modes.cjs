// SPDX-License-Identifier: GPL-3.0-only
// Playwright sees a deterministic Web Serial endpoint. Never opens a real port.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,webkit}=require('playwright');

function serialFixture(){
  const enc=new TextEncoder(), frames=48;
  let ctl,timer,picture,movie,active;
  const info={chan:'B1',mhz:5733,wide:1,gray:0,auto:1,scan:0,sync:0,test:0,fps:'0.0',sd:29822,fs:3,canfmt:1,busy:0,
    rec:0,sec:0,file:0,meter:1,signal:-1,frames:0,mute:0,page:0,media:1,mode:0,sent:0,drops:0};
  const line=text=>ctl.enqueue(enc.encode('\n'+text+'\r\n'));
  const next=(values={})=>{
    Object.assign(info,values);
    line('LCD_STATE v=1 '+Object.entries(info).map(([k,n])=>k+'='+n).join(' '));
  };
  const cacheFixture=()=>{
    const canvas=document.createElement('canvas');canvas.width=224;canvas.height=168;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffe000';ctx.fillRect(0,0,224,168);
    ctx.fillStyle='black';ctx.fillRect(112,0,112,168);
    peer.paint?.(ctx);
    const raw=Uint8Array.from(atob(canvas.toDataURL('image/jpeg').split(',')[1]),c=>c.charCodeAt(0));
    const sig=(b,k,s)=>b.set(enc.encode(s),k);
    const put=(b,k,x)=>new DataView(b.buffer).setUint32(k,x,true);
    const size=Math.ceil((raw.length+8)/512)*512;
    picture=new Uint8Array(size).fill(255);
    sig(picture,0,'00dc');put(picture,4,size-8);
    picture.set(raw.subarray(0,raw.length-2),8);picture[size-1]=217;
    const idx=512+frames*size;
    movie=new Uint8Array(idx+8+16*frames);
    sig(movie,0,'RIFF');put(movie,4,movie.length-8);sig(movie,8,'AVI LIST');
    put(movie,32,50000);put(movie,44,16);put(movie,48,frames);put(movie,64,224);put(movie,68,168);
    sig(movie,108,'vidsMJPG');put(movie,140,frames);sig(movie,188,'MJPG');
    put(movie,504,4+frames*size);sig(movie,508,'movi');sig(movie,idx,'idx1');put(movie,idx+4,16*frames);
    for(let i=0;i<frames;i++){
      movie.set(picture,512+i*size);const k=idx+8+i*16;
      sig(movie,k,'00dc');put(movie,k+4,16);put(movie,k+8,4+i*size);put(movie,k+12,size-8);
    }
  };
  const hex=n=>n.toString(16).padStart(8,'0');
  function block(type,id,at,data){
    const body=data.subarray(at,at+512);
    const prefix=type+' '+hex(id)+' '+hex(at)+' '+hex(data.length);
    let sum=-1;
    for(const c of [...enc.encode(prefix),...body]){
      sum^=c;
      for(let i=0;i<8;i++)sum=(sum>>>1)^((sum&1)?0xedb88320:0);
    }
    return 'LCD_DATA '+prefix+' '+hex(~sum>>>0)+' '+btoa(String.fromCharCode(...body));
  }
  const peer=window.c5Fixture={writes:[],fault:'',next,line,close(){active=false;clearInterval(timer);ctl.close();},
    bytes:()=>Array.from(movie),
    reading:()=>line('LCD_RX ready=1 chan=B1 freq=5733 scan=0 sig=8 sync='+info.sync+
      ' on=1 wide='+info.wide+' test='+info.test+' gray='+info.gray+' ms=1200 fps=20.0 ok=24 target=25 rows=4140 lost=17 stale=1 full=0 over=0 spi=0 color=1 fill=10 defer=3 sd=29822 read=1 fs=3 mount=0 t_us=1234 heap=7672 min=5540'),
    frame(broken=false){
      const id=++info.sent;
      for(let i=0;i<picture.length;i+=512)if(!broken||i!==0)line(block('V',id,i,picture));
    }
  };
  const respond=async b=>{
    const body=new TextDecoder().decode(b);
    if(!/^:[^\r\n]+\n$/.test(body))throw Error('unexpected command framing');
    const cmd=body.slice(1,-1);peer.writes.push(cmd);
    const [name,arg,at]=cmd.split(' ');
    if(name==='MODE'){
      info.mode=['CONTROL','VIDEO','FILES'].indexOf(arg);info.page=info.mode===2?3:0;
    }else if(name==='TEST')info.test=1;
    else if(name==='LIST'){
      if(info.mode!==2)throw Error('unexpected LIST');
      if(peer.files){
        for(const [id,n] of peer.files)
          line('LCD_FILE id='+String(id).padStart(5,'0')+' size='+(520+n*(picture.length+16))+' frames='+n+' ms='+n*50);
        line('LCD_LIST count='+peer.files.length+' next=0 ignored=0');
      }else if(peer.fault!=='empty'){
        line('LCD_FILE id='+(+arg?'00003':'00002')+' size='+movie.length+' frames='+frames+' ms=2400');
        line('LCD_LIST count=1 next='+(+arg?'0':'17')+' ignored='+(+arg?'0':'16'));
      }else line('LCD_LIST count=0 next=0 ignored=0');
    }else if(name==='READ'){
      if(info.mode!==2)throw Error('unexpected READ');
      if(peer.fault==='slow')await new Promise(r=>setTimeout(r,380));
      if(!active)return;
      for(let i=+at;i<Math.min(+at+32768,movie.length);i+=512){
        if(['bad','once'].includes(peer.fault)&&i===0){if(peer.fault==='once')peer.fault='';continue;}
        line(block('F',+arg,i,movie));
      }
    }else if(!['KEEP','CLOSE'].includes(name))throw Error('unexpected write '+name);
    line('LCD_ACK cmd='+name+' result=OK');
    if(name==='MODE'||name==='TEST')next();
  };
  const port={getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    async open(){
      cacheFixture();active=true;
      this.readable=new ReadableStream({start(c){ctl=c;}});
      this.writable=new WritableStream({write:respond});
      next();timer=setInterval(()=>next(),1000);
    },
    async close(){active=false;clearInterval(timer);}
  };
  Object.defineProperty(navigator,'serial',{configurable:true,value:{
    getPorts:async()=>[],requestPort:async()=>port,addEventListener(){},removeEventListener(){},
  }});
}

async function main(){
  const {server}=await import('../server.mjs');
  const app=server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const engine=process.env.WEBKIT?webkit:chromium;
  let browser;
  try{
    browser=await engine.launch();
    const page=await browser.newPage({viewport:{width:1190,height:864},acceptDownloads:true});
    const errors=[],downloads=[],reports=[];
    page.setDefaultTimeout(4900);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
    page.on('download',d=>(d.suggestedFilename().endsWith('.json')?reports:downloads).push(d.suggestedFilename()));
    await page.addInitScript(serialFixture);
    const $=id=>page.locator('#display'+id);
    const click=id=>$(id).click();
    const wait=fn=>page.waitForFunction(fn);
    const mode=id=>page.locator('#displayModes [data-mode='+id+']');
    const url=process.env.C5_PAGE||'http://127.0.0.1:'+app.address().port+'/';
    const layout=async(name,widths=[320,390,710,711,768,920,1190])=>{
      for(const width of widths){
        await page.setViewportSize({width,height:width>710?720:680});
        const errors=await page.evaluate(()=>{
          const panel=document.getElementById('displayPanel');
          const issues=[];
          if(panel.scrollWidth-panel.clientWidth>1)issues.push('panel overflow');
          const bounds=panel.getBoundingClientRect();
          for(const el of panel.querySelectorAll('button,select,canvas,progress,.lcd-frequency,.lcd-modes,.lcd-legend,.lcd-counts,.lcd-counts dd,.lcd-export')){
            const r=el.getBoundingClientRect();
            if(!r.width||!r.height)continue;
            if(r.left<bounds.left||r.right>bounds.right+1||el.scrollWidth>el.clientWidth+1)
              issues.push((el.id||el.className||el.textContent.trim())+' overflow');
          }
          return issues;
        });
        assert.deepEqual(errors,[],name+' '+width+'px '+errors);
      }
    };
    for(const lang of ['es','en']){
      await page.goto(url+'?display=c5&lang='+lang);
      assert.ok(await mode('VIDEO').isDisabled());
      assert.equal((await mode('FILES').innerText()).trim(),lang==='es'?'Archivos':'Files');
      await click('Connect');
      await wait(()=>displayPanel.dataset.connected==='true');
      assert.equal(await page.locator('[data-wide="1"]').getAttribute('aria-pressed'),'true');
      await mode('VIDEO').click();
      await wait(()=>!displayStage.hidden&&!displayPattern.disabled);
      assert.equal(await page.locator('[data-wide="0"]').getAttribute('aria-pressed'),'true');
      assert.ok(await $('FormatBox').isHidden());
      assert.ok(await $('Save').isHidden());
      await layout('video idle '+lang);
      await click('Pattern');
      await wait(()=>displaySource.textContent.toLowerCase().startsWith('prueba')||displaySource.textContent.startsWith('Test'));
      assert.ok(await mode('FILES').isDisabled());
      await page.locator('#displayQuality summary').click();
      assert.equal(await $('Results').isHidden(),true);
      await page.evaluate(()=>c5Fixture.reading());
      await page.waitForTimeout(470);
      await page.evaluate(()=>c5Fixture.reading());
      await wait(()=>!displayResults.hidden&&displayRepaired.textContent==='10'&&displayMissed.textContent==='17');
      assert.ok((await $('Sample').innerText()).includes(lang==='es'?'Prueba':'Test'));
      await layout('diagnostics '+lang);
      const report=page.waitForEvent('download');
      await click('Export');
      const json=await report;
      assert.equal(json.suggestedFilename(),'C5-B1-pattern.json');
      const data=JSON.parse(await fs.readFile(await json.path(),'utf8'));
      assert.equal(data.source,'pattern');
      assert.equal(data.panelFps,20);
      assert.equal(data.totals.fill,10);
      assert.equal(data.totals.lost,17);
      assert.equal(data.intervals.length,1);
      assert.equal(data.intervals[0].sd,undefined);
      assert.ok(!JSON.stringify(data).includes('LCD_'));
      await json.delete();
      await page.evaluate(()=>c5Fixture.frame(true));
      assert.equal(await $('Video').isHidden(),true);
      await page.evaluate(()=>c5Fixture.frame());
      await wait(()=>!displayVideo.hidden);
      const pixels=await page.evaluate(()=>{
        const ctx=displayVideo.getContext('2d');
        return [ctx.getImageData(12,8,1,1).data[0],ctx.getImageData(180,8,1,1).data[0]];
      });
      assert.ok(pixels[0]>200&&pixels[1]<45);
      if(lang==='es'&&engine===chromium&&await $('Full').isVisible()){
        await click('Full');
        await wait(()=>document.fullscreenElement===displayStage);
        await click('Full');
        await wait(()=>!document.fullscreenElement);
      }
      await wait(()=>displayVideo.hidden);
      await page.evaluate(()=>c5Fixture.next({test:0,sync:1,signal:82,fps:'23.4'}));
      await wait(()=>!displayStage.hidden&&displayPattern.hidden&&displayScale.querySelectorAll('.lit').length===9);
      await wait(()=>displayResults.hidden);
      await page.evaluate(()=>c5Fixture.reading());
      await page.waitForTimeout(470);
      await page.evaluate(()=>c5Fixture.reading());
      await wait(()=>!displayResults.hidden&&displaySample.textContent.includes('Radio'));
      await page.evaluate(()=>c5Fixture.frame());
      await wait(()=>!displayVideo.hidden);
      await page.evaluate(()=>c5Fixture.next({scan:1,sync:0}));
      await wait(()=>!displayGrid.hidden&&displayVideo.hidden);
      await wait(()=>displaySample.dataset.live==='false');
      assert.ok((await $('Sample').innerText()).includes(lang==='es'?'Última medición':'Last reading'));
      await layout('video scan '+lang,[320,390,711,768,1190]);
      await page.evaluate(()=>c5Fixture.next({scan:0,rec:1,sync:1}));
      await wait(()=>displayRecord.getAttribute('aria-pressed')==='true');
      assert.ok(await mode('FILES').isDisabled());
      await page.evaluate(()=>c5Fixture.next({rec:0,sync:0}));
      await mode('FILES').click();
      await wait(()=>displayList.children.length===1&&!displayReload.disabled);
      assert.ok(await $('Body').isHidden()&&await $('FormatBox').isHidden());
      await layout('files '+lang);
      await click('More');await wait(()=>displayList.textContent.includes('FPV00003'));
      await click('Back');await wait(()=>displayList.textContent.includes('FPV00002'));
      const download=page.locator('#displayList button');
      await page.evaluate(()=>{c5Fixture.fault='bad';});
      await download.click();
      await wait(()=>displayMessage.dataset.kind==='error'&&displayTransfer.hidden);
      assert.equal((await page.evaluate(()=>c5Fixture.writes.filter(x=>x==='READ 00002 0'))).length,3);
      await page.evaluate(()=>{c5Fixture.fault='slow';});
      await download.click();
      await click('Abort');
      await wait(()=>displayTransfer.hidden&&displayFilesNotice.textContent.toLowerCase().includes('cancel'));
      assert.equal(downloads.length,lang==='es'?0:1);
      await page.evaluate(()=>{c5Fixture.fault='once';});
      const ready=page.waitForEvent('download');
      await download.click();
      const dl=await ready;
      assert.equal(dl.suggestedFilename(),'FPV00002.AVI');
      assert.deepEqual(await fs.readFile(await dl.path()),Buffer.from(await page.evaluate(()=>c5Fixture.bytes())));
      await dl.delete();
      await page.evaluate(()=>{c5Fixture.fault='empty';});
      await click('Reload');await wait(()=>!displayList.children.length&&displayFilesNotice.textContent.length>0);
      // BOOT on the board changes the mode without a request from the page.
      await page.evaluate(()=>c5Fixture.next({mode:0,page:0}));
      await wait(()=>displayPanel.dataset.mode==='0');
      assert.equal(await page.locator('[data-wide="1"]').getAttribute('aria-pressed'),'true');
      await page.evaluate(()=>{c5Fixture.fault='slow';});
      await mode('FILES').click();await download.click();
      await page.evaluate(()=>c5Fixture.close());
      await wait(()=>displayPanel.dataset.connected==='false');
      assert.ok(await $('Video').isHidden()&&await $('Files').isHidden()&&await $('Quality').isHidden());
      assert.equal(await $('Sample').textContent(),'');
      assert.equal(await $('Repaired').textContent(),'');
      assert.ok((await $('Message').innerText()).includes('USB'));
      const writes=await page.evaluate(()=>c5Fixture.writes);
      assert.ok(!writes.some(x=>/START|ERASE|SAVE|SET |PREPARE/.test(x)));
    }
    assert.equal(reports.length,2);
    assert.equal(downloads.length,2);
    assert.deepEqual(errors,[]);
    console.log('OK · LCD · ES/EN, diagnostics, JSON, JPEG, USB dropout, BOOT, both views, missing frame, pagination, bad range, retry, cancel, AVI and 320–1190 px');
  }finally{await browser?.close();app.close();}
}
module.exports={serialFixture};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
