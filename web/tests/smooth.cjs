// Synthetic C5 rows only. Static modules are fulfilled in memory, without a server.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const web=path.resolve(__dirname,'..');
const output=path.resolve(web,'../build/web-tests/smooth');
const origin='http://127.0.0.1:37239';

function scene(w,h,n,noise=true){
  let seed=0x91ac2547+n;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const data=new Uint8Array(w*h);
  for(let x=0;x<w;x++){
    const hill=h*(.45+.07*Math.sin(12*x/w)+.045*Math.cos(19*x/w));
    for(let y=0;y<h;y++){
      let v=y<hill ? 14-Math.floor(y*8/h) : y<hill+14 ? 3 : 8-Math.floor(7*y/h);
      if(y>h*.55 && Math.abs(x-w*.54)<(y-h*.5)*.55)v=9;
      const mark=(x===w/2&&Math.abs(y-h/2)<13)||(y===h/2&&Math.abs(x-w/2)<13)||
        ((x===12||x===28)&&y>=10&&y<=20)||(y===10&&x>=12&&x<=28);
      const moving=x>=44+n&&x<52+n&&y>h*.17&&y<h*.29;
      if(mark||moving)v=15;
      else if(noise){
        const p=rand();
        if(p<.012)v=rand()<.5?0:15;
        else if(p<.52)v+=rand()<.5?-1:1;
      }
      data[y*w+x]=Math.max(0,Math.min(15,v))*17;
    }
  }
  return data;
}
function packet(crc16,w,h,n,y,data){
  const b=Buffer.alloc(12+w/2);
  b.set([0xc5,0x56,1,n&255]);
  b.writeUInt16LE(y,4);b.writeUInt16LE(w,6);b.writeUInt16LE(h,8);
  for(let x=0;x<w;x+=2)b[10+x/2]=(data[y*w+x]/17<<4)|(data[y*w+x+1]/17);
  b.writeUInt16LE(crc16(b,2,b.length-2),b.length-2);
  return b;
}
function frame(crc16,w,h,n){
  const source=scene(w,h,n);
  return Buffer.concat(Array.from({length:h},(_,y)=>packet(crc16,w,h,n,y,source)));
}
function chromaPacket(crc16,n,y,byte,pal=false) {
  const b=Buffer.alloc(52,byte);
  b.set([0xc5,0x56,pal?7:5,n,y,0,160,0,pal?144:120,0]);
  b.writeUInt16LE(crc16(b,2,50),50);
  return b;
}
module.exports={scene};

// Eight synthetic bars from specified RGB levels. Each C packet describes
// exactly the Y row immediately before it. No photographic input.
function bars(crc16,n,withColor){
  const rgb=[[1,1,1],[1,1,0],[0,1,1],[0,1,0],[1,0,1],[1,0,0],[0,0,1],[0,0,0]];
  const quant=v=>Math.min(15,Math.max(0,Math.round(v)));
  const values=rgb.map(v=>{
    const [r,g,b]=v.map(c=>c*.75);
    const y=.299*r+.587*g+.114*b;
    return [17*quant(15*y),quant(8+16*(b-y)/1.772)*16+quant(8+16*(r-y)/1.402)];
  });
  const data=Uint8Array.from({length:160*120},(_,i)=>values[Math.floor((i%160)/20)][0]);
  const lines=[];
  for(let y=0;y<120;y++){
    lines.push(packet(crc16,160,120,n,y,data));
    if(withColor&&y%4===0){
      const c=chromaPacket(crc16,n,y,0x88);
      for(let k=0;k<40;k++)c[10+k]=values[Math.floor(k/5)][1];
      c.writeUInt16LE(crc16(c,2,50),50);
      lines.push(c);
    }
  }
  return Buffer.concat(lines);
}

function fakeC5(){
  for(const key of ['mediaDevices','usb','serial','getUserMedia','webkitGetUserMedia','mozGetUserMedia','hid','bluetooth']){
    Object.defineProperty(Navigator.prototype,key,{value:undefined,configurable:false});
  }
  let input;
  const trace=window.testFilter={writes:[],commands:[],closed:0,requests:0,capture:[],uploads:[],worker:[]};
  let profile='auto';
  const format=()=>line('USBVIDEO on '+({normal:'240x216/180',sharp:'320x288/240'}[profile]||'160x144/120')+
    ' 4bit mode='+(profile==='auto'?'fast':profile)+' auto='+Number(profile==='auto')+' test=0');
  const line=text=>input.enqueue(new TextEncoder().encode(text+'\r\n'));
  trace.line=line;
  trace.frame=base64=>input.enqueue(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)));
  Object.defineProperty(navigator,'serial',{value:{async requestPort(){
    trace.requests++;
    return {
      getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
      async open(){
        this.readable=new ReadableStream({start(c){input=c;}});
        this.writable=new WritableStream({write(bytes){
          const key=String.fromCharCode(...bytes);
          trace.commands.push(key);
          if(key==='T'){
            line('STATUS channel=R1 freq=5658 afc_locked=1 video=1 fw=5.0.0-usbvideo14');
          }else if(key==='P'||key==='p'){
            profile=key==='p'?'auto':{auto:'fast',fast:'normal',normal:'sharp',sharp:'auto'}[profile];
            format();
          }else if(key==='s'){
            line('SCAN candidate A8 5725 MHz video=52 offset_khz=380 quality=73 NTSC');
            line('SCAN candidate R3 5732 MHz video=79 offset_khz=80 quality=94 NTSC');
            line('SCAN steady R3 5732 MHz video=92');
          }else if(key==='@A8'){
            line('[CHANNEL] A8 5725 MHz');
          }else throw Error('Unexpected command '+key);
        }});
        // Connected mid-stream. The size announcement precedes the firmware
        // revision, and this simulated device never repeats it on a query.
        format();
      },
      async close(){if(this.readable.locked||this.writable.locked)throw Error('Locked port');trace.closed++;}
    };
  }}});
  const put=CanvasRenderingContext2D.prototype.putImageData;
  CanvasRenderingContext2D.prototype.putImageData=function(...args){
    if(this.canvas.id)trace.uploads.push([this.canvas.id,performance.now(),args[4],args[6]]);
    return put.apply(this,args);
  };
  const stream=HTMLCanvasElement.prototype.captureStream;
  if(stream)HTMLCanvasElement.prototype.captureStream=function(...args){
    trace.capture.push(this.id);
    return stream.apply(this,args);
  };
  // Compare the actual model input to a separate resample of the raw canvas.
  // No model or photo is read in this test.
  window.Worker=class {
    constructor(url){
      if(!String(url).endsWith('coco.worker.js'))throw Error('Unexpected worker');
      queueMicrotask(()=>this.onmessage({data:{type:'ready'}}));
    }
    terminate(){}
    postMessage({frame}){
      const c=document.createElement('canvas');c.width=c.height=300;
      const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
      ctx.drawImage(document.getElementById('picture'),0,0,300,300);
      const expected=ctx.getImageData(0,0,300,300).data;
      trace.worker.push(new Uint8Array(frame).every((value,i)=>value===expected[i]));
      queueMicrotask(()=>this.onmessage({data:{type:'result',items:[],ms:1}}));
    }
  };
}

async function run(engine){
  const {crc16}=await import('../stream.mjs');
  const browser=await {chromium,webkit}[engine].launch({headless:true});
  const errors=[];
  try{
    const context=await browser.newContext({permissions:[],offline:true,serviceWorkers:'block',
      reducedMotion:'reduce',viewport:{width:390,height:844},locale:'es-AR',deviceScaleFactor:1});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url()), key=url.pathname.slice(1)||'index.html';
      if(url.origin===origin&&key==='sample.stream')
        return route.fulfill({contentType:'application/octet-stream',body:frame(crc16,160,120,0)});
      if(url.origin!==origin||!(/^(radio\/)?[a-z-]+\.(css|mjs)$/.test(key)||key==='index.html')){
        errors.push('Blocked non-fixture request '+key);return route.abort();
      }
      return route.fulfill({body:await fs.readFile(path.join(web,key)),contentType:key.endsWith('.css')?'text/css':
        key.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',
        headers:{'Permissions-Policy':'usb=(), serial=(), camera=(), microphone=(), display-capture=()'}});
    });
    await context.addInitScript(fakeC5);
    const page=await context.newPage();
    page.setDefaultTimeout(5500);
    page.on('pageerror',err=>errors.push(String(err)));
    await page.clock.install({time:new Date('2026-02-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-02-01T00:01:00Z'));
    const tick=n=>page.clock.runFor(n);
    const el=id=>page.locator('#'+id);
    const shot=name=>page.screenshot({path:path.join(output,engine+'-'+name+'.png')});
    const click=async id=>{
      const p=await el(id).evaluate(e=>{
        e.scrollIntoView({block:'nearest'});
        const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return {x,y,ok:!!r.width&&!e.disabled&&e.contains(document.elementFromPoint(x,y))};
      });
      assert.ok(p.ok,id+' not reachable');
      await page.mouse.click(p.x,p.y);
      await tick(32);
    };
    const send=async bytes=>{
      await page.evaluate(s=>testFilter.frame(s),bytes.toString('base64'));
      await tick(32);
    };
    const count=async id=>el(id).evaluate(c=>{
      const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let total=0,lit=0;
      for(let i=0;i<rgba.length;i+=4){total+=rgba[i];if(rgba[i])lit++;}
      return {width:c.width,height:c.height,total,lit};
    });
    const raw=()=>el('picture').evaluate(c=>c.toDataURL());
    await page.goto(origin+'/?lang=es');
    assert(!await el('denoise').isChecked());
    await click('connect');await tick(350);
    assert.deepEqual(await page.evaluate(()=>testFilter.commands),['T','P']);
    assert.equal(await page.evaluate(()=>localStorage.getItem('esp-fpv.video.size')),null);
    assert(await el('denoise').isChecked());
    assert(await el('processed').isHidden());
    assert.equal(await el('scanButton').innerText(),'Buscar mi dron');
    await shot('search');
    await click('scanButton');await tick(300);
    assert(await el('searchProgress').isVisible());
    assert.equal(await el('screenTitle').innerText(),'Buscando…');
    await shot('searching');
    await page.evaluate(()=>testFilter.line('SCAN result=found channel=R3'));
    await send(bars(crc16,1,false));await tick(220);
    assert.equal(await el('state').textContent(),'Encontrado · R3');
    assert.equal(await el('scanButton').textContent(),'Probar otro');
    const gray=await raw();
    await shot('bars-gray');
    await click('settings');
    assert.equal(await el('freshRows').innerText(),'0 / 120');
    await send(bars(crc16,1,false));
    await click('closeDrawer');await click('settings');
    assert.equal(await el('freshRows').innerText(),'120 / 120');
    await shot('fresh-rows');
    await tick(300);
    assert.equal(await el('freshRows').innerText(),'0 / 120');
    await click('closeDrawer');
    // Three pictures' worth of rows, two complete IDs and one canvas update.
    // Even the transition from 255 to 0 must not conflate those counts.
    const burst=bars(crc16,1,false);
    for(let i=0;i<10;i++) {
      const copy=bars(crc16,(255+i*2)&255,false);
      await send(Buffer.concat([copy,copy,bars(crc16,(i*2)&255,false)]));
      await tick(96);
    }
    await click('settings');
    const rate=async id=>Number((await el(id).textContent()).replace(',','.').match(/[\d.]+/)[0]);
    assert(await rate('usbRate')>await rate('completeRate'));
    assert(await rate('completeRate')>await rate('drawRate'));
    assert.equal(await rate('completeRate'),await rate('rate'));
    assert.match(await el('rate').textContent(),/^\d+,\d fps$/);
    assert.match(await el('usbRate').textContent(),/^≈/);
    assert.match(await el('drawRate').textContent(),/^≈/);
    await shot('usb-vs-drawn');
    await click('closeDrawer');
    const small=burst.subarray(0,24*92);
    for(let i=0;i<6;i++) {
      await send(small);
      await tick(96);
    }
    assert.equal(await el('rate').textContent(),'Parcial');
    assert(await el('rate').isVisible());
    assert.equal(await raw(),gray);
    await shot('partial');
    await click('quickLanguage');
    assert.equal(await el('rate').textContent(),'Partial');
    await click('quickLanguage');
    await tick(540);
    assert.equal(await el('rate').textContent(),'Pausa');
    assert.equal(await raw(),gray);
    await shot('paused');
    await click('picture');
    assert(await el('refreshStatus').isVisible());
    assert.equal(await el('refreshStatus').textContent(),'Pausa');
    await shot('paused-hidden-controls');
    await click('picture');
    await send(burst);
    assert(!await page.locator('body').evaluate(e=>e.hasAttribute('data-stale')));
    await tick(252);
    assert.equal(await el('rate').textContent(),'','discarded the measurement before the pause');
    for(let i=0;i<9;i++){await send(burst);await tick(100);}
    assert.match(await el('rate').textContent(),/^\d+,\d fps$/);
    assert.deepEqual(await page.evaluate(()=>testFilter.commands),['T','P','s']);
    await send(bars(crc16,1,true));
    assert.equal(await raw(),gray);
    const center=await el('processed').evaluate(c=>{
      const ctx=c.getContext('2d');
      return Array.from({length:8},(_,x)=>Array.from(ctx.getImageData(x*20+10,60,1,1).data).slice(0,3));
    });
    for(let k=0;k<8;k++)for(let i=0;i<3;i++){
      const expected=([7,6,3,2,5,4,1,0][k]>>(2-i))&1;
      assert(Math.abs(center[k][i]-expected*191)<25,JSON.stringify(center));
    }
    await shot('bars-color');
    await page.setViewportSize({width:1200,height:720});
    await tick(32);await shot('bars-wide');
    assert(await el('quality').isVisible());
    assert.equal(await el('fastVideo').getAttribute('aria-pressed'),'true');
    await click('detailVideo');await tick(280);
    await send(frame(crc16,240,180,2));await tick(300);
    assert.deepEqual(await page.evaluate(()=>testFilter.commands),['T','P','s','P']);
    assert.equal(await page.evaluate(()=>localStorage.getItem('esp-fpv.video.size')),'normal');
    assert.equal(await el('detailVideo').getAttribute('aria-pressed'),'true');
    assert.equal(await el('picture').evaluate(c=>c.width),240);
    assert(await el('signalColors').isHidden());
    await shot('detail');
    await page.setViewportSize({width:390,height:844});
    await click('settings');
    assert.equal(await el('videoSize').inputValue(),'normal');
    await el('videoSize').selectOption('sharp');await tick(270);
    await send(frame(crc16,320,240,3));await tick(275);
    assert.equal(await el('videoSize').inputValue(),'sharp');
    assert.equal(await el('picture').evaluate(c=>c.width),320);
    assert.equal(await el('dimensions').textContent().then(x=>x.replace(/\s/g,'')),'320×240');
    await shot('size-max');
    await page.setViewportSize({width:320,height:568});await tick(40);
    assert(await el('drawer').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert(await el('drawer').evaluate(e=>[...e.querySelectorAll('select')].every(b=>
      b.getBoundingClientRect().height>=44 && b.scrollWidth<=b.clientWidth+1)));
    await click('closeDrawer');
    assert.equal(await el('detailVideo').getAttribute('aria-pressed'),'false');
    assert.equal(await el('fastVideo').getAttribute('aria-pressed'),'false');
    assert.equal(await el('sharpVideo').getAttribute('aria-pressed'),'true');
    assert.match(await el('qualityHint').textContent(),/320 px/);
    await click('fastVideo');await tick(280);
    await send(bars(crc16,3,true));await tick(300);
    assert(await el('trueColor').isChecked());
    assert.equal(await el('fastVideo').getAttribute('aria-pressed'),'true');
    for (const [width,height] of [[1440,790],[844,390],[720,480],[640,360],[568,320],[551,375],[480,320],[375,667],[360,640],[320,568],[320,480],[390,844]]) {
      await page.setViewportSize({width,height});await tick(45);
      const covered=await page.evaluate(()=>['detailVideo','fastVideo','sharpVideo','flightBadge','scanButton','channelButton','photo','imageButton','quickFit','record','picture'].filter(name=>{
        const b=document.getElementById(name),r=b.getBoundingClientRect();
        if (b.hidden) return false;
        return !r.width||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }));
      const conflicts=await page.evaluate(()=>{
        const rect=el=>el.getBoundingClientRect(), issues=[];
        const keys=document.querySelectorAll('#quality button');
        for(const key of keys) {
          const a=rect(key);
          if(a.left<0 || a.right>innerWidth || a.width<44 || a.height<44 || key.scrollWidth>key.clientWidth+1) issues.push(key.id);
        }
        for(const item of [document.querySelector('#quality>div'),document.getElementById('qualityHint')]) {
          const a=rect(item);
          for(const id of ['flightBadge','quickFit','warning','channelButton','photo','record','imageButton','scanButton']){
            const el=document.getElementById(id), b=rect(el);
            if(b.width && b.height && a.right>b.left && a.left<b.right && a.top<b.bottom && a.bottom>b.top) {
              issues.push([item.id||'quality',id,Math.round(Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)),Math.round(Math.min(a.right,b.right)-Math.max(a.left,b.left))]);
            }
          }
        }
        return issues;
      });
      assert.deepEqual(conflicts,[],'Quality actions or labels overlap at '+width+' × '+height+': '+JSON.stringify(conflicts));
      await shot('size-'+width+'-'+height);
      assert.deepEqual(covered,[],'Covered targets '+width+': '+covered.join(','));
    }
    await page.setViewportSize({width:390,height:844});await tick(32);
    await click('scanButton');await tick(2250);
    assert.deepEqual(await page.evaluate(()=>testFilter.commands),['T','P','s','P','P','p','P','@A8']);
    assert.equal(await page.evaluate(()=>localStorage.getItem('esp-fpv.video.size')),'fast');
    assert.equal(await el('screenTitle').innerText(),'No encuentro el dron');
    assert.equal(await el('scanButton').innerText(),'Buscar de nuevo');
    await shot('search-none');
    // Independent Y and C transfers, including a weak/no-burst interval.
    const neutral=new Uint8Array(160*120).fill(102);
    const rgb=async()=>el('processed').evaluate(c=>Array.from(c.getContext('2d')
      .getImageData(40,11,1,1).data).slice(0,3));
    await send(chromaPacket(crc16,3,11,0x6e));
    assert(await el('processed').isHidden());
    await send(packet(crc16,160,120,3,11,neutral));
    assert(await el('trueColor').isDisabled());
    const originalY=await raw();
    await send(chromaPacket(crc16,3,11,0x6e));
    const colored=await rgb();
    assert(colored[0]>220 && colored[1]<75 && colored[2]<75);
    assert.equal(await raw(),originalY);
    await click('imageButton');
    assert(await el('trueColor').isChecked());
    assert(await el('saturationLine').isVisible());
    await click('trueColor');
    assert.deepEqual(await rgb(),[102,102,102]);
    await click('trueColor');
    assert.deepEqual(await rgb(),colored);
    await el('saturation').evaluate(e=>{e.value='0'; e.dispatchEvent(new Event('input'));});
    assert.deepEqual(await rgb(),[102,102,102]);
    await el('saturation').evaluate(e=>{e.value='100'; e.dispatchEvent(new Event('input'));});
    assert.deepEqual(await rgb(),colored);
    await click('closeImage');
    await tick(580);
    assert.deepEqual(await rgb(),[102,102,102]);
    assert(await el('trueColor').isDisabled());
    assert.equal(await raw(),originalY);
    await page.evaluate(()=>testFilter.line('[CHANNEL] R3 5732 MHz'));
    await tick(35);
    assert(await el('processed').isHidden());
    const delays=[];
    for(const [w,h] of [[160,120],[320,240]]){
      const first=new Uint8Array(w*h).fill(17);
      const y=h/2;
      await page.evaluate(()=>testFilter.uploads.length=0);
      await send(packet(crc16,w,h,1,y,first));
      assert(await el('processed').isVisible());
      const expected={width:w,height:h,total:17*w,lit:w};
      assert.deepEqual(await count('picture'),expected);
      assert.deepEqual(await count('processed'),expected);
      const uploads=await page.evaluate(()=>testFilter.uploads);
      assert.deepEqual(uploads.map(x=>x[0]),['picture','processed']);
      delays.push(uploads[1][1]-uploads[0][1]);
      assert.equal(delays.at(-1),0,'Filtering deferred the first row to a later frame');
      await send(packet(crc16,w,h,1,y+5,first));
      assert.deepEqual(await page.evaluate(()=>testFilter.uploads.at(-1).slice(2)),[y+4,3]);
      for(let n=1;n<=10;n++)await send(frame(crc16,w,h,n));
      assert.equal(await el('picture').evaluate(c=>c.width),w);
      const before=await raw();
      assert.notEqual(before,await el('processed').evaluate(c=>c.toDataURL()));
      await shot(w+'-smooth');
      await click('imageButton');
      assert.equal(await page.locator('label[for=denoise]').textContent(),'Suavizar');
      await shot(w+'-panel');
      await click('denoise');
      assert(await el('processed').isHidden());
      await click('closeImage');
      await shot(w+'-raw');
      assert.equal(await raw(),before);
      await click('imageButton');
      await click('denoise');
      assert(await el('processed').isVisible());
      await click('closeImage');
      assert.equal(await raw(),before);
    }
    await click('quickLanguage');
    assert.equal(await page.locator('label[for=denoise]').textContent(),'Smooth');
    await click('imageButton');await click('detectObjects');await click('closeImage');
    await send(frame(crc16,320,240,11));await tick(300);
    assert.ok(await page.evaluate(()=>testFilter.worker.length>0&&testFilter.worker.every(Boolean)));
    const original=await raw();
    const [saved]=await Promise.all([page.waitForEvent('download'),click('photo')]);
    const photo=(await fs.readFile(await saved.path())).toString('base64');
    const unchanged=await page.evaluate(async b64=>{
      const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
      const raw=document.getElementById('picture');
      const pixels=raw.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return raw.width===img.width&&raw.height===img.height&&ctx.getImageData(0,0,c.width,c.height).data.every((v,i)=>pixels[i]===v);
    },photo);
    assert.ok(unchanged);
    assert.equal(await raw(),original);
    if(await el('record').isVisible()){
      await click('record');
      assert(await el('detailVideo').isDisabled());
      assert(await el('videoSize').isDisabled());
      assert.deepEqual(await page.evaluate(()=>testFilter.capture),['picture']);
      await send(frame(crc16,320,240,12));
      await page.waitForTimeout(140);
      await click('record');await tick(150);
    }
    await page.evaluate(()=>testFilter.line('[CHANNEL] R2 5695 MHz'));
    await tick(260);
    await send(packet(crc16,320,240,13,12,new Uint8Array(320*240).fill(34)));
    assert.deepEqual(await count('processed'),{width:320,height:240,lit:320,total:34*320});
    await click('imageButton');
    await click('resetImage');
    assert(!await el('denoise').isChecked());
    assert(await el('processed').isHidden());
    await click('closeImage');await click('connect');await tick(300);
    assert.equal(await page.evaluate(()=>testFilter.closed),1);
    await click('sample');await tick(90);
    // Same async loader as the local file below. Poll the real fetch as well
    // as the virtual animation clock, especially on a loaded WebKit worker.
    for(let i=0;i<20&&!await el('picture').isVisible();i++) {
      await page.waitForTimeout(15);
      await tick(30);
    }
    assert(await el('picture').isVisible());
    assert(!await el('denoise').isChecked());
    assert(await el('processed').isHidden());
    await click('sample');
    await el('fileInput').setInputFiles({name:'synthetic.stream',mimeType:'application/octet-stream',buffer:frame(crc16,320,240,0)});
    // File.arrayBuffer and WebKit's loader run outside the virtual page clock.
    for(let i=0;i<20&&!await el('picture').isVisible();i++) {
      await page.waitForTimeout(15);
      await tick(150);
    }
    assert(await el('picture').isVisible());
    assert(!await el('denoise').isChecked());
    assert(await el('processed').isHidden());
    assert.equal(await page.evaluate(()=>testFilter.requests),1);
    assert.deepEqual(errors,[]);
    console.log(engine,'OK · 160x120, 240x180 and 320x240, same-frame first row, 3-line updates, ES/EN, raw PNG, detector input, channel reset, file and sample unchanged',await page.evaluate(()=>({recordedFrom:testFilter.capture,detectorSamples:testFilter.worker.length})));
  }finally{await browser.close()}
}
if(require.main===module)(async()=>{
  await fs.mkdir(output,{recursive:true});
  for(const engine of process.argv.length>2?process.argv.slice(2):['chromium','webkit'])await run(engine);
})().catch(e=>{console.error(String(e).slice(0,800),e.stack?.split('\n').slice(-4));process.exit(1)});
