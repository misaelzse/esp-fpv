// SPDX-License-Identifier: GPL-3.0-only
// The stand-alone C5 LCD and the USB image receiver use different protocols.
// Wait for a complete unsolicited LCD_STATE beacon before enabling any write.
import {serialTransport} from './usb.mjs';
import {PortReader} from './port-reader.mjs';
import {byName} from './tuner.mjs';
import {CONTROL,VIDEO,FILES,CHUNK,mediaEvent,Pictures} from './display-media.mjs';

const bitKeys = ['wide','gray','auto','scan','sync','test','canfmt','busy','rec','meter','mute'];
const limits = {sd:4194304,fs:4,sec:4294967295,file:99999,frames:4294967295,page:255};
const channel = (name,mhz) => {
  const c=byName(name);
  if(c && String(c.mhz)===mhz)return c;
};
// LCD_RX reports one completed measurement interval. It is not an identity,
// an acknowledgement or a heartbeat. Never use it to authorize a command.
const countKeys=['ms','ok','target','rows','lost','stale','full','over','spi','color','fill','defer'];
function panelReading(line){
  const r=Object.create(null);
  for(const token of line.slice(7).split(' ')){
    const pair=/^([a-z_]+)=([A-Za-z0-9.-]+)$/.exec(token);
    if(!pair||pair[1] in r)return;
    r[pair[1]]=pair[2];
  }
  const ch=channel(r.chan,r.freq);
  if(!ch||r.ready!=='1'||r.scan!=='0'||r.on!=='1'||r.sync===r.test||
    !['sync','test','wide','gray'].every(k=>/^[01]$/.test(r[k]))||
    !/^\d{1,3}\.\d$/.test(r.fps)||+r.fps>120||!/^\d{1,10}$/.test(r.min))return;
  const counts={};
  for(const k of countKeys){
    if(!/^\d{1,10}$/.test(r[k])||+r[k]>4294967295)return;
    counts[k]=+r[k];
  }
  if(counts.ms<100||counts.ms>5000||counts.ok*1000>120*counts.ms)return;
  return {kind:'reading',ch,test:r.test==='1',gray:r.gray==='1',wide:r.wide==='1',counts};
}

// Keep a short numeric window in memory. A partial interval can straddle a
// mode, source or channel change. Discard it, even if the new state is valid.
export class PanelReadings {
  constructor(){this.clear();}
  clear(){this.key='';this.at=null;this.rows=[];this.info=null;}
  select(s){
    const active=s&&s.mode!==FILES&&!s.scan&&!s.page&&!s.mute&&s.sync!==s.test;
    const key=active?[s.ch.id,s.mode,s.test,s.gray,s.wide,s.rec].join('/'):'';
    if(key===this.key)return;
    this.key=key;
    this.at=null;
    if(key){
      this.rows=[];
      this.info={channel:s.ch.id,mhz:s.ch.mhz,source:s.test?'pattern':'radio',
        usb:s.mode===VIDEO?'video':'control',recording:s.rec,gray:s.gray,
        aspect:s.wide&&!s.rec&&s.mode===CONTROL?'wide':'4:3'};
    }
  }
  push(e,s,now=performance.now()){
    this.select(s);
    if(!this.key||s.ch.id!==e.ch.id||s.test!==e.test||s.gray!==e.gray||s.wide!==e.wide)return;
    const elapsed=this.at===null?Infinity:now-this.at;
    if(elapsed<Math.min(400,e.counts.ms/2))return;
    this.at=now;
    if(elapsed>Math.max(3100,2*e.counts.ms)){
      this.rows=[];
      return;
    }
    this.rows.push({...e.counts});
    if(this.rows.length>10)this.rows.shift();
  }
  report(now=performance.now()){
    if(!this.rows.length)return;
    const totals={};
    for(const k of countKeys)totals[k]=this.rows.reduce((n,r)=>n+r[k],0);
    return {...this.info,live:!!this.key&&this.at!==null&&now-this.at<3100,
      panelFps:Math.round(totals.ok*10000/totals.ms)/10,totals,intervals:this.rows.slice()};
  }
}

export function displayEvent(line) {
  if(line.length<=756&&/^LCD_(DATA|FILE|LIST) /.test(line))return mediaEvent(line);
  if(line.length>512 || !/^[ -~]+$/.test(line))return;
  // The LCD logo is up before the receiver finishes initialization. A
  // single boot hint extends discovery but never authorizes a USB write.
  const boot=/^LCD_RX ready=0 chan=([RABEFL][1-8]) freq=(\d{4}) scan=0 sig=-?\d+ sync=0 on=0 .*\bms=0 fps=0\.0 .*\bmin=\d+$/.exec(line);
  if(boot&&channel(boot[1],boot[2]))return {kind:'boot'};
  if(line.startsWith('LCD_RX ready=1 '))return panelReading(line);
  if(line.startsWith('LCD_STATE v=1 ')){
    const r=Object.create(null);
    for(const token of line.slice(14).split(' ')){
      const field=/^([a-z]+)=([A-Za-z0-9.-]+)$/.exec(token);
      if(!field || field[1] in r)return;
      r[field[1]]=field[2];
    }
    const ch=channel(r.chan,r.mhz);
    if(!ch || !/^\d{1,3}\.\d$/.test(r.fps) || +r.fps>120 ||
        !/^(?:-1|\d{1,2}|100)$/.test(r.signal))return;
    const s={ch,fps:+r.fps,signal:+r.signal};
    for(const k of bitKeys){
      if(r[k]!=='0' && r[k]!=='1')return;
      s[k]=r[k]==='1';
    }
    for(const [k,max] of Object.entries(limits)){
      if(!/^\d{1,10}$/.test(r[k]) || +r[k]>max)return;
      s[k]=+r[k];
    }
    s.media=false;
    s.mode=CONTROL;
    if(r.media!==undefined || r.mode!==undefined){
      if(r.media!=='1'||!/^[012]$/.test(r.mode))return;
      for(const key of ['sent','drops']){
        if(!/^\d{1,10}$/.test(r[key])||+r[key]>4294967295)return;
        s[key]=+r[key];
      }
      s.mode=+r.mode;
      s.media=true;
    }
    if(!s.sync || s.scan || s.test || s.mode===FILES)s.signal=-1;
    return {kind:'state',s};
  }
  let m=/^LCD_STEP chan=([RABEFL][1-8]) mhz=(\d{4})$/.exec(line);
  if(m){
    const ch=channel(m[1],m[2]);
    if(ch)return {kind:'step',ch};
  }
  m=/^LCD_MAP seen=([0-9a-f]{12}) hits=([0-9a-f]{12})$/.exec(line);
  if(m){
    const masks=s=>s.match(/../g).map(x=>parseInt(x,16));
    const seen=masks(m[1]),hits=masks(m[2]);
    if(hits.some((n,i)=>n & ~seen[i]))return;
    return {kind:'map',seen,hits};
  }
  m=/^LCD_ACK cmd=([A-Z]+) result=([A-Z_]+)$/.exec(line);
  if(m)return {kind:'ack',name:m[1],result:m[2]};
  m=/^LCD_CONFIRM token=([A-F0-9]{8}) mib=(\d+)$/.exec(line);
  if(m&&m[1]!=='00000000')return {kind:'confirmation',token:m[1],size:+m[2]};
  m=/^LCD_AVI file=(\d{5}) frames=(\d+) ms=(\d+) bytes=(\d+) test=([01]) verify=([01]) skipped=(\d+) limited=(\d+)$/.exec(line);
  if(m)return {kind:'clip',file:m[1],frames:+m[2],ms:+m[3],bytes:+m[4],test:m[5]==='1',verified:m[6]==='1'};
  m=/^SCAN result=(held|none_kept|found) channel=([RABEFL][1-8])$/.exec(line);
  if(m)return {kind:'end',ch:byName(m[2]),result:m[1]};
}

export function settingsCommand(s,save=false){
  if(!s.ch || byName(s.ch.id)?.mhz!==s.ch.mhz || !['wide','gray','auto','meter'].every(k=>typeof s[k]==='boolean'))throw Error('INVALID');
  return [save?'SAVE':'SET',s.ch.id,+s.wide,+s.gray,+s.auto,+s.meter].join(' ');
}

export function canPrepare(s){
  return !!(s?.canfmt && !s.mode && s.sd>=1024 && s.sd<=32768 && !s.rec && !s.busy &&
    !s.scan && !s.test && !s.sync && s.page===0);
}

const command=/^(?:SCAN|CANCEL [RABEFL][1-8]|START|STOP|(?:SET|SAVE) [RABEFL][1-8](?: [01]){4}|PREPARE|ERASE [A-F0-9]{8})$/;
const mediaCommand=/^(?:MODE (?:CONTROL|VIDEO|FILES)|LIST \d{1,5}|READ \d{5} \d{1,8}|CLOSE|TEST)$/;
const modes=['CONTROL','VIDEO','FILES'];
const encode=body=>new TextEncoder().encode(':'+body+'\n');
const bounded = (p,ms)=>new Promise(resolve=>{
  const t=setTimeout(resolve,ms);
  Promise.resolve(p).catch(()=>{}).finally(()=>{clearTimeout(t);resolve();});
});

export class DisplayLink {
  constructor(onEvent,onLoss){
    this.notify=onEvent;
    this.pictures=new Pictures();
    this.lost=onLoss;
    this.closed=false;
  }
  async choose(api){
    const transport=serialTransport(api,'c5');
    const handle=await transport.choose();
    if(this.closed)return;
    const port=await transport.open(handle);
    if(this.closed){await port.close().catch(()=>{});return;}
    this.port=port;
    try{
      this.reader=new PortReader(port,8192);
      this.writer=port.writable.getWriter();
      this.deadline(7500);
      this.receive();
    }catch(e){await this.close();throw e;}
  }
  deadline(ms){
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.fail(this.state?'lost':'wrong'),ms);
  }
  async receive(){
    const reader=this.reader, decode=new TextDecoder();
    let buffer='',skip=false,cuts=0;
    try{
      while(!this.closed){
        const {value,done}=await reader.read();
        if(this.closed)return;
        if(done)break;
        if(cuts!==reader.cuts){cuts=reader.cuts;skip=true;buffer='';this.pictures.reset();}
        for(const c of decode.decode(value,{stream:true})){
          if(c==='\n'){
            if(!skip){
              const event=displayEvent(buffer.replace(/\r$/,''));
              if(event)this.accept(event);
            }
            buffer='';skip=false;
          }else if(buffer.length>=756)skip=true;
          else if(!skip)buffer+=c;
        }
      }
    }catch{/* Treat removal like EOF. */}
    this.fail('lost');
  }
  // Only a live connection may keep the radio in Video or Files.
  heartbeat(){
    clearInterval(this.pulse);
    if(!this.state.mode)return;
    this.pulse=setInterval(()=>{
      if(this.closed||this.pending||this.pinging||!this.writer)return;
      this.pinging=true;
      this.writer.write(encode('KEEP')).catch(()=>this.fail('lost')).finally(()=>{this.pinging=false;});
    },2000);
  }
  done(p){
    clearTimeout(p.timer);
    this.pending=null;
  }
  packet(e,p){
    if(e.kind==='picture'){
      const s=this.state;
      if(s?.mode===VIDEO&&(s.sync||s.test)&&!s.scan&&!s.page){
        const jpeg=this.pictures.push(e);
        if(jpeg)this.notify({kind:'preview',jpeg,id:e.id});
      }
      return;
    }
    if(this.state?.mode!==FILES||!p||p.invalid)return;
    if(e.kind==='sector'&&p.name==='READ'){
      if(e.id!==p.id||e.at!==p.at+p.used||p.used+e.bytes.length>CHUNK||p.size&&p.size!==e.size){
        p.invalid=true;return;
      }
      p.size=e.size;
      p.data.set(e.bytes,p.used);
      p.used+=e.bytes.length;
    }else if(p.name==='LIST'){
      if(e.kind==='file'&&!p.list&&p.items.length<8&&!p.items.some(f=>f.id===e.id))p.items.push(e);
      else if(e.kind==='list'&&!p.list&&(!e.next||e.next>p.at))p.list=e;
      else p.invalid=true;
    }
  }
  accept(e){
    if(this.closed)return;
    const p=this.pending;
    if(e.kind==='boot'){
      if(!this.state&&!this.starting){
        this.starting=true;
        this.deadline(10000);
        this.notify(e);
      }
      return;
    }
    if(['picture','sector','file','list'].includes(e.kind))return this.packet(e,p);
    if(e.kind==='state'){
      const prior=this.state;
      this.state=e.s;
      if(prior?.mode!==e.s.mode)this.heartbeat();
      if(e.s.mode!==VIDEO||e.s.scan||e.s.page||(!e.s.sync&&!e.s.test)||
          prior?.ch.id!==e.s.ch.id||prior?.test!==e.s.test)this.pictures.reset();
      if(p?.name==='MODE'&&p.acknowledged&&p.mode===e.s.mode){
        this.done(p);p.resolve();
      }
      if(p&&['LIST','READ'].includes(p.name)&&e.s.mode!==FILES)p.invalid=true;
      if(!canPrepare(e.s)||this.approval?.size!==e.s.sd)this.approval=null;
      if(p?.name!=='ERASE')this.deadline(5100);
    }else if(e.kind==='map'){
      this.map=e;
      if(!this.state)return;
    }else if(!this.state)return;
    if(e.kind==='step'||e.kind==='end'){
      this.approval=null;this.pictures.reset();
      this.state={...this.state,ch:e.ch,scan:e.kind==='step',sync:false,signal:-1};
    }
    if(e.kind==='confirmation'){
      if(p?.name==='PREPARE' && this.state.sd===e.size && canPrepare(this.state))
        p.confirmation={...e,expires:performance.now()+19000};
      return;
    }
    if(e.kind==='ack'){
      if(p?.name!==e.name)return;
      if(p.name==='ERASE')this.deadline(5100);
      if(p.name==='MODE'&&e.result==='OK'&&this.state.mode!==p.mode){
        p.acknowledged=true;return; // Wait for the board's own mode beacon.
      }
      this.done(p);
      if(e.result!=='OK')p.reject(Error(e.result));
      else if(p.name==='LIST'){
        if(p.invalid||!p.list||p.list.count!==p.items.length)p.reject(Error('INCOMPLETE'));
        else p.resolve({...p.list,items:p.items});
      }else if(p.name==='READ'){
        if(p.invalid||!p.size||p.used!==Math.min(CHUNK,p.size-p.at))p.reject(Error('INCOMPLETE'));
        else p.resolve({data:p.data.subarray(0,p.used),size:p.size});
      }
      else if(p.name==='PREPARE'){
        if(!p.confirmation||!canPrepare(this.state)||p.confirmation.size!==this.state.sd)
          p.reject(Error('DENIED'));
        else {
          this.approval={...p.confirmation};
          p.resolve(p.confirmation);
        }
      }else p.resolve();
      return;
    }
    if(e.kind==='state'&&this.map){this.notify(this.map);this.map=null;}
    this.notify(e);
  }
  send(body){
    if(this.closed||!this.state||!this.writer)return Promise.reject(Error('lost'));
    if(this.pending)return Promise.reject(Error('BUSY'));
    const s=this.state;
    if(typeof body!=='string'||/[\r\n]/.test(body)||
        !(command.test(body)||s.media&&mediaCommand.test(body)))return Promise.reject(Error('INVALID'));
    const [name,arg,start]=body.split(' ');
    const fileOp=['READ','LIST','CLOSE'].includes(name);
    if(name!=='MODE'&&fileOp!==(s.mode===FILES))return Promise.reject(Error('INVALID'));
    if(name==='MODE'&&(s.busy||s.rec||s.page===4||s.page===5||s.page===10||
        (arg==='FILES'&&s.test)))return Promise.reject(Error('BUSY'));
    if(name==='MODE'&&arg==='FILES'&&!s.fs)return Promise.reject(Error('NO_FS'));
    if(name==='TEST'&&(s.mode!==VIDEO||s.page||s.test||s.scan||s.sync||s.busy||s.rec))return Promise.reject(Error('BUSY'));
    if((name==='LIST'&&+arg>65535)||(name==='READ'&&(!+arg||+start%CHUNK||+start>=30000000)))
      return Promise.reject(Error('INVALID'));
    // Only this connection's most recent PREPARE may authorize a single request.
    const approval=this.approval;
    this.approval=null;
    if(name==='ERASE'&&(!approval||approval.size!==this.state.sd||approval.expires<=performance.now()||
       body!=='ERASE '+approval.token))return Promise.reject(Error('DENIED'));
    if((name==='PREPARE'||name==='ERASE')&&!canPrepare(this.state))return Promise.reject(Error('DENIED'));
    if(name==='START'&&(!this.state.sync||this.state.test||this.state.scan||!this.state.fs||this.state.busy||this.state.rec))return Promise.reject(Error('NO_VIDEO'));
    return new Promise((resolve,reject)=>{
      const wait=name==='ERASE'?240000:6500;
      const p={name,resolve,reject,timer:setTimeout(()=>this.fail('timeout'),wait)};
      if(name==='MODE')p.mode=modes.indexOf(arg);
      if(name==='LIST')Object.assign(p,{items:[],at:+arg});
      if(name==='READ')Object.assign(p,{id:+arg,at:+start,used:0,data:new Uint8Array(CHUNK)});
      this.pending=p;
      this.deadline(wait+1000);
      // Never repeat a command on an ACK timeout. STOP/START/ERASE are not idempotent.
      this.writer.write(encode(body)).catch(()=>this.fail('lost'));
    });
  }
  fail(reason){
    if(this.closed)return;
    this.close().then(()=>this.lost(reason));
  }
  async close(){
    if(this.closed)return this.closing;
    this.closed=true;
    const exit=(this.state?.mode||this.pending?.name==='MODE')&&!this.state?.rec&&!this.state?.busy;
    clearTimeout(this.timer);
    clearInterval(this.pulse);
    this.pictures.reset();
    if(this.pending){
      clearTimeout(this.pending.timer);
      this.pending.reject(Error('lost'));
      this.pending=null;
    }
    this.state=this.approval=null;
    this.closing=(async()=>{
      try{if(exit&&this.writer)await bounded(this.writer.write(encode('MODE CONTROL')),250);}catch{}
      try{if(this.reader)await bounded(this.reader.cancel(),450);}catch{}
      try{this.reader?.releaseLock();}catch{}
      try{this.writer?.releaseLock();}catch{}
      try{if(this.port)await bounded(this.port.close(),850);}catch{}
    })();
    await this.closing;
  }
}
