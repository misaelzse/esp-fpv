// node tests/continuous.cjs [both|chromium|webkit] [both|byob|usb] [3] [fast|sizes]
// fast adds 510 kB/s at 160 px with and without optional 1:4 chroma.
// sizes also exercises Detalle and Máximo near the test card's measured throughput.
// stdout is JSON. Only in-memory fixtures are allowed. No server or device.
// usb16 is for replay on the legacy single-transfer implementation only.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const web=path.resolve(__dirname,'..');
const origin='http://127.0.0.1:37239';

function installFake(kind) {
  for(const key of ['mediaDevices','usb','serial','getUserMedia','webkitGetUserMedia','mozGetUserMedia','hid','bluetooth']){
    Object.defineProperty(Navigator.prototype,key,{value:undefined,configurable:false});
  }
  const log=window.pipeTest={kind,commands:[],errors:[],opens:0,closes:0,readers:[],reads:0,scan:0,
    usb:{size:0,peak:0,aborted:[],maxReceived:0,outOfOrder:0,split:0,full:0,short:0}};
  addEventListener('unhandledrejection',event=>log.errors.push('Unhandled rejection '+event.reason));
  const encoder=new TextEncoder();
  const text=str=>encoder.encode(str+'\r\n');
  const now=()=>performance.now();
  const id={vendorId:0x303a,productId:0x1001};
  const expect=(valid,error)=>{if(!valid)throw Error(error)};
  const candidate=[
    'SCAN candidate R3 5732 MHz video=41 offset_khz=-73 quality=0 PAL',
    'SCAN candidate A8 5725 MHz video=62 offset_khz=478 quality=0 PAL',
    'SCAN candidate B1 5733 MHz video=30 offset_khz=-976 quality=0 NTSC',
    'SCAN candidate F1 5740 MHz video=53 offset_khz=-795 quality=0 NTSC',
    'SCAN result=found channel=A8'
  ].join('\r\n');
  function begin(push){
    log.opens++;
    log.push=push;
    log.line=str=>push(text(str));
    log.line('C5VRX5 version=5.0.0-usbvideo4 demod=D32');
  }
  function write(bytes){
    const command=String.fromCharCode(...bytes);
    log.commands.push(command);
    if(command==='T'){
      log.line('STATUS channel=R1 freq=5658 afc_locked=1 video=1 fw=5.0.0-usbvideo4');
      log.line('USBVIDEO on 160x120 4bit');
    } else if(command==='s'){
      log.scan=now();
      log.line(candidate);
    } else if(command==='@R3'){
      log.tryDelay=now()-log.scan;
      log.line('[CHANNEL] R3 5732 MHz');
    } else {
      log.errors.push('Unexpected command '+command);
      throw Error('Unexpected command');
    }
  }
  if(kind==='byob'){
    Object.defineProperty(navigator,'serial',{value:{async requestPort(){
      return {
        getInfo:()=>({usbVendorId:id.vendorId,usbProductId:id.productId}),
        async open(){
          this.readable=new ReadableStream({type:'bytes',start(c){begin(bytes=>c.enqueue(bytes))}});
          const native=this.readable.getReader.bind(this.readable);
          this.readable.getReader=options=>{
            const reader=native(options);
            log.readers.push(options?.mode||'default');
            const read=reader.read.bind(reader);
            reader.read=(...args)=>{
              expect(args[0]?.byteLength===16384,'Missing 16 KiB BYOB read');
              log.reads++;
              return read(...args);
            };
            return reader;
          };
          this.writable=new WritableStream({write});
        },
        async close(){
          expect(!this.readable.locked&&!this.writable.locked,'Closing locked port');
          log.closes++;
        }
      };
    }}});
  } else {
    Object.defineProperty(navigator,'usb',{value:{async requestDevice(){
      const pending=[],queue=[],stats=log.usb;
      const size=kind==='usb16'?16384:1024,depth=kind==='usb16'?1:12;
      let closed=false,sent=0,settled=0;
      const pump=()=>{
        while(queue.length&&pending.length){
          const request=pending[0],bytes=queue.shift();
          expect(bytes.length<=request.size-request.used,'Oversized transfer');
          request.buffer.set(bytes,3+request.used);
          request.used+=bytes.length;
          // Ordinary stream allows a short final packet. Bulk mode issues
          // exclusively 64-byte packets and waits for a full transfer.
          if(log.bulk&&request.used<request.size)continue;
          pending.shift();
          stats.maxReceived=Math.max(stats.maxReceived,request.used);
          if(request.used===request.size)stats.full++;
          else stats.short++;
          const finish=()=>{
            if(request.number<settled)stats.outOfOrder++;
            settled=Math.max(settled,request.number);
            request.resolve({status:'ok',data:new DataView(request.buffer.buffer,3,request.used)});
          };
          if(log.reverseNext){log.reverseNext=false;setTimeout(finish,2)}
          else finish();
        }
      };
      return {
        ...id,
        configuration:null,
        async open(){
          begin(bytes=>{
            expect(!closed,'Write after close');
            if(log.bulk)expect(bytes.length===64,'Expected a full 64-byte packet');
            if(bytes.length>size)stats.split++;
            for(let i=0;i<bytes.length;i+=size)queue.push(bytes.subarray(i,i+size));
            pump();
          });
        },
        async selectConfiguration(number){
          expect(number===1,'Wrong configuration');
          this.configuration={interfaces:[
            {interfaceNumber:0,alternate:{interfaceClass:255,endpoints:[]}},
            {interfaceNumber:1,alternate:{interfaceClass:10,endpoints:[
              {type:'bulk',direction:'in',endpointNumber:2},{type:'bulk',direction:'out',endpointNumber:3}
            ]}}
          ]};
        },
        async claimInterface(number){expect(number===1,'Unexpected interface')},
        async transferIn(endpoint,requested){
          expect(endpoint===2&&size===requested&&pending.length<depth&&!closed,'Invalid simulated USB read');
          log.reads++;
          stats.size=requested;
          return new Promise((resolve,reject)=>{
            pending.push({size,resolve,reject,number:++sent,used:0,buffer:new Uint8Array(size+8).fill(0xff)});
            stats.peak=Math.max(stats.peak,pending.length);
            pump();
          });
        },
        async transferOut(endpoint,bytes){
          expect(endpoint===3&&!closed,'Invalid simulated USB write');
          write(bytes);
          return {status:'ok',bytesWritten:bytes.length};
        },
        async close(){
          closed=true;
          stats.aborted.push(pending.length);
          for(const request of pending.splice(0))request.reject(new DOMException('Mock disconnected','AbortError'));
          queue.length=0;
          log.closes++;
        }
      };
    }}});
  }
}

async function instrument(){
  const {crc16,Stream,Picture,Receiver}=await import('/stream.mjs');
  const {PictureLook}=await import('/look.mjs');
  const log=window.pipeTest;
  const $=id=>document.getElementById(id);
  const now=()=>performance.now();
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const round=n=>Number(n.toFixed(3));
  const quantile=(a,p)=>a.length?round(a.slice().sort((x,y)=>x-y)[Math.ceil(p*a.length)-1]):null;
  const every=(condition,error)=>{if(!condition)throw Error(error)};
  const until=async (fn,ms=1400)=>{
    const end=now()+ms;
    while(!fn()){
      if(now()>end)throw Error('Timeout '+fn+' '+JSON.stringify(log.commands)+' '+$('state').textContent);
      await delay(8);
    }
  };
  const frame=(w,h,n,level=null)=>{
    const bytes=new Uint8Array(12+w/2);
    const y=n%h,k=Math.floor(n/h);
    bytes.set([0xc5,0x56,1,k&255,y&255,y>>>8,w&255,w>>>8,h&255,h>>>8]);
    if(level!==null)bytes.fill(level*17,10,bytes.length-2);
    else {
      // Synthetic texture, moving vertical mark, impulses and a static cross.
      let r=(n+1)*7919;
      const value=x=>{
        r=(Math.imul(r,1664525)+1013904223)>>>0;
        if((x+k*2)%w<8||x===w/2||y===h/2)return 15;
        if(r<43000000)return 0;
        return (y<h/2?12:3)+(x%30<14?1:0)+((r>>>24)%3)-1;
      };
      for(let x=0;x<w;x+=2)bytes[10+x/2]=value(x)*16+value(x+1);
      bytes[10]=(n>>>8)&255;
      bytes[11]=n&255;
    }
    const crc=crc16(bytes,2,bytes.length-2);
    bytes[bytes.length-2]=crc&255;
    bytes[bytes.length-1]=crc>>>8;
    return bytes;
  };
  const counters={picture:0,processed:0};
  const rxTick=Receiver.prototype.tick;
  Receiver.prototype.tick=function(t){log.lastTick=now();return rxTick.call(this,t)};
  const accept=Picture.prototype.put;
  const uploaded=Picture.prototype.uploaded;
  Picture.prototype.uploaded=function(){
    const before=this.drawnRows;
    uploaded.call(this);
    if(log.test)log.test.reportedDrawn+=this.drawnRows-before;
  };
  const acceptColor=Picture.prototype.putColor;
  Picture.prototype.putColor=function(...args){
    const ok=acceptColor.apply(this,args);
    if(ok&&log.test)log.test.receivedColor++;
    return ok;
  };
  Picture.prototype.put=function(...args){
    const result=accept.apply(this,args);
    if(log.test)log.test.accepted++;
    return result;
  };
  const push=Stream.prototype.push;
  Stream.prototype.push=function(bytes){
    const test=log.test;
    if(!test)return push.call(this,bytes);
    const before=now(),good=this.good,bad=this.bad,invalid=this.invalid;
    const result=push.call(this,bytes);
    const end=now();
    test.reads++;
    test.bytes+=bytes.length;
    test.decodeMs+=end-before;
    test.maxDecodeMs=Math.max(test.maxDecodeMs,end-before);
    test.good+=this.good-good;
    test.bad+=this.bad-bad;
    test.invalid+=this.invalid-invalid;
    if(this.good!==good){
      test.latest=end;
      test.maxBacklog=Math.max(test.maxBacklog,test.sent-test.accepted);
      test.transport.push(end-test.emitted[test.good-1]);
      for(let i=test.good-(this.good-good);i<test.good;i++)test.rowWait.push(end-test.emitted[i]);
    }
    return result;
  };
  const paint=PictureLook.prototype.paint;
  PictureLook.prototype.paint=function(...args){
    const start=now();
    const result=paint.apply(this,args);
    if(log.test)log.test.filterPaintMs+=now()-start;
    return result;
  };
  const put=CanvasRenderingContext2D.prototype.putImageData;
  CanvasRenderingContext2D.prototype.putImageData=function(...args){
    const id=this.canvas.id;
    if(id in counters)counters[id]++;
    const test=log.test;
    if(!test||!(id in counters))return put.apply(this,args);
    const before=now();
    const result=put.apply(this,args);
    const t=now();
    if(id==='picture'){
      const index=test.accepted-1;
      const y=index%test.h,i=y*test.w*4,rgba=args[0].data;
      const shown=(((rgba[i]*16+rgba[i+4])*16+rgba[i+8])*16+rgba[i+12])/17;
      if(shown!==(index&65535)||y<args[4]||y>=args[4]+args[6])test.stale++;
      if(test.lastPainted===test.accepted)test.duplicates++;
      test.rawUploadMs+=t-before;
      test.perPaint.push(test.accepted-test.lastPainted);
      // A new row can replace the same y before the next display callback.
      // Count that separately from losses in transport or decoding.
      const first=Math.max(test.lastPainted,test.accepted-test.h);
      test.replaced+=first-test.lastPainted;
      for(let i=first;i<test.accepted;i++)test.visibleWait.push(t-test.emitted[i]);
      test.rawTimes.push(t);
      test.lastPainted=test.accepted;
      test.firstRowWait.push(t-test.emitted[index+1-test.perPaint.at(-1)]);
      test.latestRowWait.push(t-test.latest);
      test.rawY+=args[6];
    }else{
      test.displayUploadMs+=t-before;
      test.overTimes.push(t);
      test.pairDelay.push(t-test.rawTimes.at(-1));
      test.displayY+=args[6];
    }
    return result;
  };
  const snapshot=()=>{
    const facts={title:$('state').textContent,channel:$('tuned').textContent,
      visible:document.body.hasAttribute('data-picture'),uploads:{...counters}};
    for(const id of ['picture','processed']){
      const c=$(id);
      const hidden=c.hidden||!c.getClientRects().length;
      let total=0,count=0;
      if(!hidden){
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        for(let j=0;j<data.length;j+=4){if(data[j])count++;total+=data[j]}
      }
      facts[id]={hidden,total,count};
    }
    return facts;
  };
  const oneRow=(info,value)=>{
    for(const id of ['picture','processed']){
      every(!info[id].hidden&&info[id].count===160&&info[id].total===160*17*value,
        'Unexpected residue on '+id+' '+JSON.stringify(info));
    }
  };
  const fresh=info=>info.picture.hidden&&info.processed.hidden&&!info.visible;
  const connect=async ()=>{
    $('connect').click();
    await until(()=>!$('scanButton').hidden&&!$('scanButton').disabled&&$('state').textContent!=='Identificando la placa');
    every($('denoise').checked,'Live smoothing default');
  };
  const disconnect=async()=>{
    $('connect').click();
    await until(()=>document.body.dataset.state==='idle'&&log.opens===log.closes);
    const snapshotOff=snapshot();
    every(fresh(snapshotOff),'Video left on disconnect');
    return snapshotOff;
  };
  log.probe=async()=>{
    await connect();
    every(fresh(snapshot()),'Stale on connect');
    log.push(frame(160,120,5,15));
    await until(()=>document.body.hasAttribute('data-picture'));
    oneRow(snapshot(),15);
    // A fresh line is pending when the user presses Scan. It must be discarded.
    log.push(frame(160,120,9,15));
    await delay(0);
    $('scanButton').click();
    await until(()=>$('state').textContent.includes('A8'));
    const onScan=snapshot();
    every(fresh(onScan)&&!document.querySelector('dialog[open]'),'Stale video or dialog during scan');
    await until(()=>$('state').textContent.includes('R3'),3000);
    const onTry=snapshot();
    every(fresh(onTry)&&!$('stopSearch').hidden&&!document.querySelector('dialog[open]'),'Stale frame on try');
    every(log.tryDelay>=1999&&log.tryDelay<2600,'Unexpected trial wait '+log.tryDelay);
    every(log.commands.join(',')==='T,s,@R3','Incorrect channel switch '+log.commands);
    log.push(frame(160,120,4,2));
    await until(()=>document.body.hasAttribute('data-picture'));
    const onFirst=snapshot();
    oneRow(onFirst,2);
    every($('stopSearch').hidden,'Search continued after valid video');

    // A device-side channel change arrives directly after an unpainted row.
    // Wait for the regular 250ms status tick first, so the race is reproducible.
    const tick=log.lastTick;
    await until(()=>log.lastTick!==tick);
    await next();
    const beforeChange=snapshot();
    const time=now();
    const old=frame(160,120,16,15),channel=new TextEncoder().encode('[CHANNEL] R2 5695 MHz\r\n');
    const bundle=new Uint8Array(old.length+channel.length);
    bundle.set(old);bundle.set(channel,old.length);
    log.push(bundle);
    await delay(0);
    await next();
    const nextFrame=snapshot();
    await until(()=>fresh(snapshot()));
    const oldVisibleMs=round(now()-time);
    const unexpectedOldPaint=nextFrame.uploads.picture>beforeChange.uploads.picture;
    log.push(frame(160,120,17,3));
    await until(()=>document.body.hasAttribute('data-picture'));
    const afterChange=snapshot();oneRow(afterChange,3);
    // Two epochs in one burst. No row from the first may survive.
    // Complete responses 2 and 3 before 1, while preserving byte order on
    // the endpoint. A consumer using Promise.race would paint the old row.
    if(log.kind==='usb')log.reverseNext=true;
    log.push(frame(160,120,18,14));
    log.line('[CHANNEL] R1 5658 MHz');
    log.push(frame(160,120,19,1));
    await until(()=>$('tuned').textContent.includes('R1')&&document.body.hasAttribute('data-picture'));
    const sameBurst=snapshot();oneRow(sameBurst,1);
    log.push(frame(160,120,20,14));
    await Promise.resolve();
    const disconnected=await disconnect();
    await connect();
    const reconnected=snapshot();every(fresh(reconnected),'Residue on reconnect');
    log.push(frame(160,120,28,4));
    await until(()=>document.body.hasAttribute('data-picture'));
    const afterReconnect=snapshot();oneRow(afterReconnect,4);
    return {commands:log.commands.slice(),trialMs:round(log.tryDelay),onScan,onTry,onFirst,
      deviceChannelChange:{beforeChange,nextFrame,unexpectedOldPaint,oldVisibleAtNextFrame:!fresh(nextFrame),
        clearedWithinMs:oldVisibleMs,afterChange},sameBurst,disconnected,reconnected,afterReconnect};
  };
  log.close=async()=>{
    await disconnect();
    await delay(20);
    return {commands:log.commands,readers:log.readers,opens:log.opens,closes:log.closes,
      errors:log.errors,reads:log.reads,usb:log.usb};
  };
  log.feed=async({w,smooth,seconds,bulk=false,fast=false,color=false,load=510000})=>{
    const h=w*3/4,yBytes=12+w/2,packetSize=yBytes+(color?13:0);
    const target=fast?load:330000,rate=bulk||fast?target/packetSize:3600;
    // Multiples of 4096 rows end exactly at both a 1 and a 16 KiB boundary.
    // Neither case needs a short packet to release the last transfer.
    const rows=bulk||fast?Math.ceil(rate*seconds/4096)*4096:rate*seconds;
    if($('denoise').checked!==smooth)$('denoise').click();
    every($('denoise').checked===smooth,'Switch did not respond');
    const payload=new Uint8Array(rows*packetSize);
    const ends=new Uint32Array(rows);
    let cursor=0;
    for(let n=0;n<rows;n++){
      const line=frame(w,h,n);
      payload.set(line,cursor);
      ends[n]=cursor+=yBytes;
      if(color&&n%4===0){
        const c=new Uint8Array(52);
        c.set(line.subarray(0,10));
        c[2]=5;
        for(let i=0;i<40;i++)c[10+i]=[0x88,0xc7,0x59,0x7c][(i+(n>>5))&3];
        const crc=crc16(c,2,50);
        c[50]=crc&255;c[51]=crc>>>8;
        payload.set(c,cursor);
        cursor+=52;
      }
    }
    every(cursor===payload.length,'Packet layout error');
    // One unmeasured warm-up field in this resolution and display mode.
    for(let i=0;i<h*packetSize;i+=8192)log.push(payload.slice(i,Math.min(i+8192,h*packetSize)));
    await next();await next();
    const previousRows=Number($('rows').textContent);
    const usbStart={...log.usb};
    log.bulk=bulk;
    const s=log.test={w,h,smooth,accepted:0,receivedColor:0,good:0,bad:0,invalid:0,sent:0,lastPainted:0,
      rawTimes:[],overTimes:[],firstRowWait:[],latestRowWait:[],pairDelay:[],transport:[],perPaint:[],
      rowWait:[],visibleWait:[],replaced:0,reportedDrawn:0,
      decodeMs:0,filterPaintMs:0,rawUploadMs:0,displayUploadMs:0,reads:0,bytes:0,
      emitted:new Float64Array(rows),rawY:0,displayY:0,stale:0,duplicates:0,maxDecodeMs:0,maxBacklog:0};
    const fragments=[1,29,777,411,8191,2049,38,16384,415,11,861,1509,8,4097,452,259,117];
    let j=0,boundaries=0,maxBurst=0,batches=0,sentBytes=0;
    const start=now();
    while(s.sent<rows){
      // Drive bytes by wall time. Recover missed timer slots in one burst.
      await delay(bulk?2:[5,8,9,12,7,22,6,8,9][batches%9]);
      const arrival=now();
      const dueBytes=Math.min(payload.length,bulk?64*Math.floor((arrival-start)*target/64000):
        packetSize*Math.floor((arrival-start)*rate/1000));
      if(dueBytes<=sentBytes)continue;
      let due=s.sent;
      while(due<rows&&ends[due]<=dueBytes)due++;
      batches++;
      maxBurst=Math.max(maxBurst,due-s.sent);
      s.emitted.fill(arrival,s.sent,due);
      s.sent=due;
      while(sentBytes<dueBytes){
        const end=Math.min(dueBytes,sentBytes+(bulk?64:fragments[j%fragments.length]));
        j++;
        // ReadableByteStreamController may transfer and detach the buffer.
        log.push(payload.slice(sentBytes,end));
        if(color ? ![0,92,144,236,328].includes(end%420) : end%packetSize)boundaries++;
        sentBytes=end;
      }
    }
    const pushed=now();
    await until(()=>s.accepted===rows&&s.lastPainted===rows);
    log.test=null;
    log.bulk=false;
    const lastDisplay=(smooth?s.overTimes:s.rawTimes).at(-1);
    const paints=s.rawTimes.length;
    const gaps=s.rawTimes.slice(1).map((t,i)=>t-s.rawTimes[i]);
    const status={reportedRate:$('rate').textContent,damaged:$('damaged').textContent,
      rowsAtLastUiTick:Number($('rows').textContent),previousRows};
    const result={
      width:w,height:h,smooth,seconds,rate,packetSize,rows,bytes:payload.length,batches,maxBurst,
      colorRows:s.receivedColor,
      usb:log.kind==='byob'?null:{requestSize:log.usb.size,full:log.usb.full-usbStart.full,
        short:log.usb.short-usbStart.short,packetBytes:bulk?64:null},
      fragments:j,midPacketSplits:boundaries,
      delivery:{bytes:s.bytes,readCount:s.reads,good:s.good,bad:s.bad,invalid:s.invalid,
        accepted:s.accepted,feedMs:round(pushed-start),decodeEndMs:round(s.latest-start),
        rowsPerSec:round(rows*1000/(s.latest-start)),fieldEquivPerSec:round(rows*1000/(s.latest-start)/h),
        bytesPerSec:round(payload.length*1000/(s.latest-start)),
        rowToDecodeMedianMs:quantile(s.rowWait,.5),rowToDecodeP95Ms:quantile(s.rowWait,.95),
        pushMs:round(s.decodeMs),maxPushMs:round(s.maxDecodeMs),
        fragmentToAcceptedP95Ms:quantile(s.transport,.95),peakQueuedInBurst:s.maxBacklog},
      paint:{raw:paints,processed:s.overTimes.length,latestRow:s.lastPainted,
        batchesPerSec:round(paints*1000/(lastDisplay-start)),lastMs:round(lastDisplay-start),
        drainMs:round(Math.max(0,lastDisplay-pushed)),gapMedianMs:quantile(gaps,.5),
        gapP95Ms:quantile(gaps,.95),gapMaxMs:round(Math.max(...gaps)),
        rowsPerPaintMedian:quantile(s.perPaint,.5),rowsPerPaintMax:Math.max(...s.perPaint),
        overwrittenBeforeUpload:s.replaced,uploadedRows:s.visibleWait.length,
        rowToPaintMedianMs:quantile(s.visibleWait,.5),rowToPaintP95Ms:quantile(s.visibleWait,.95),
        oldestRowWaitP95Ms:quantile(s.firstRowWait,.95),newestRowWaitP95Ms:quantile(s.latestRowWait,.95),
        rawToProcessedP95Ms:quantile(s.pairDelay,.95),staleUploads:s.stale,duplicates:s.duplicates,
        filterPaintMs:round(s.filterPaintMs),rawUploadMs:round(s.rawUploadMs),
        processedUploadMs:round(s.displayUploadMs),rawBandHeight:s.rawY,processedBandHeight:s.displayY},
      status
    };
    every(s.good===rows&&s.accepted===rows&&s.bad===0&&s.invalid===0&&s.bytes===payload.length,'Row loss');
    every(s.receivedColor===(color?rows/4:0),'Lost or out-of-order color packet');
    every(s.rowWait.length===rows&&s.visibleWait.length+s.replaced===rows,'Row accounting');
    every(s.reportedDrawn===s.visibleWait.length,'HUD row estimate differs from observed canvas uploads');
    if(bulk)every(j*64===payload.length&&!result.usb.short&&result.usb.full*result.usb.requestSize===payload.length,
      'Short packet or incomplete bulk stream');
    every(s.stale===0&&!s.duplicates&&paints>1,'Stale or stalled animation');
    every(s.overTimes.length===(smooth?paints:0)&&$('processed').hidden===!smooth,
      'Mismatched display uploads, raw='+paints+' processed='+s.overTimes.length+' smooth='+smooth+' color='+color);
    every($('damaged').textContent==='0'&&$('rate').textContent.includes('≈'),'Missing live row estimate');
    return result;
  };
}

async function exercise(engine,kind,seconds){
  const browser=await {chromium,webkit}[engine].launch({headless:true});
  const issues=[];
  try{
    const context=await browser.newContext({permissions:[],offline:true,serviceWorkers:'block',
      reducedMotion:'reduce',viewport:{width:390,height:844},locale:'es-AR',deviceScaleFactor:1});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url()), key=url.pathname.slice(1)||'index.html';
      if(url.origin===origin&&key==='radio/literadio-3.jpg')
        return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'});
      if(url.origin!==origin||!(/^(radio\/)?[a-z-]+\.(css|mjs)$/.test(key)||key==='index.html')){
        issues.push('Blocked non-fixture '+key);return route.abort();
      }
      return route.fulfill({body:await fs.readFile(path.join(web,key)),contentType:key.endsWith('.css')?'text/css':
        key.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',
        headers:{'Permissions-Policy':'usb=(), serial=(), camera=(), microphone=(), display-capture=()'}});
    });
    await context.addInitScript(installFake,kind);
    const page=await context.newPage();
    page.on('pageerror',err=>issues.push(String(err)));
    await page.goto(origin+'/?lang=es',{timeout:6000});
    await page.evaluate(instrument);
    const probe=await page.evaluate(()=>pipeTest.probe());
    console.error(engine,kind,'trial',probe.trialMs,'ms, unsolicited change',JSON.stringify(probe.deviceChannelChange));
    const flows=[];
    for(const w of kind==='usb16'?[]:[160,320])for(const smooth of [true,false]){
      const flow=await page.evaluate(opts=>pipeTest.feed(opts),{w,smooth,seconds});
      flows.push(flow);
      console.error(engine,kind,w,smooth?'on':'off',flow.delivery.rowsPerSec,'rows/s',
        flow.paint.raw,'raw',flow.paint.processed,'filtered',flow.paint.drainMs,'ms drain');
    }
    const bulk=kind==='byob'?null:await page.evaluate(seconds=>pipeTest.feed({w:160,smooth:true,seconds,bulk:true}),seconds);
    if(bulk)console.error(engine,kind,'full 64B packets',bulk.delivery.bytesPerSec,'B/s',
      bulk.delivery.rowToDecodeP95Ms,'ms p95 decode',bulk.paint.rowToPaintP95Ms,'ms p95 to canvas');
    const high=[];
    if(['fast','sizes'].includes(process.argv[5]))for(const color of [false,true]){
      const run=await page.evaluate(opts=>pipeTest.feed(opts),{w:160,smooth:true,seconds,bulk:kind==='usb',fast:true,color});
      high.push(run);
      console.error(engine,kind,'510kB/s',run.delivery.bytesPerSec,run.colorRows,'color',run.paint.rowToPaintP95Ms,'ms p95 to canvas');
    }
    if(process.argv[5]==='sizes')for(const [w,load] of [[240,675000],[320,710000]]){
      const run=await page.evaluate(opts=>pipeTest.feed(opts),{w,smooth:true,seconds,bulk:kind==='usb',fast:true,load});
      high.push(run);
      console.error(engine,kind,w,run.delivery.bytesPerSec,'B/s',run.paint.rowToPaintP95Ms,'ms p95 to canvas');
    }
    const close=await page.evaluate(()=>pipeTest.close());
    assert.deepEqual(close.commands,['T','s','@R3','T']);
    assert.deepEqual(close.readers,kind==='byob'?['byob','byob']:[]);
    assert.equal(close.opens,2);
    assert.equal(close.closes,2);
    if(kind==='usb'){
      assert.equal(close.usb.size,1024);
      assert.equal(close.usb.peak,12);
      assert(close.usb.maxReceived<=1024&&close.usb.split>0&&close.usb.full>0&&close.usb.short>0);
      assert.equal(close.usb.outOfOrder,1);
      assert.deepEqual(close.usb.aborted,[12,12]);
    }
    if(kind==='usb16'){
      assert.equal(close.usb.size,16384);
      assert.equal(close.usb.peak,1);
      // The original single request may already be fulfilled when the
      // first disconnect interrupts the final in-flight row.
      assert([0,1].includes(close.usb.aborted[0]));
      assert.equal(close.usb.aborted[1],1);
    }
    assert.deepEqual(close.errors,[]);
    assert.deepEqual(issues,[]);
    await context.close();
    return {engine,version:browser.version(),kind,probe,flows,bulk,high,close};
  }finally{await browser.close()}
}
(async()=>{
  const [browser='both',link='both',duration='3']=process.argv.slice(2);
  const seconds=Number(duration);
  assert(['both','chromium','webkit'].includes(browser));
  assert(['both','byob','usb','usb16'].includes(link));
  assert(Number.isInteger(seconds)&&seconds>=2&&seconds<=10);
  const reports=[];
  for(const engine of browser==='both'?['chromium','webkit']:[browser]){
    for(const kind of link==='both'?['byob','usb']:[link])reports.push(await exercise(engine,kind,seconds));
  }
  const stale=reports.filter(r=>r.probe.deviceChannelChange.oldVisibleAtNextFrame||r.probe.deviceChannelChange.unexpectedOldPaint);
  console.log(JSON.stringify({synthetic:true,wallClock:true,seconds,staleOnDeviceChange:stale.length,reports},null,2));
  if(stale.length)process.exitCode=2;
})().catch(error=>{console.error(error);process.exitCode=1});
