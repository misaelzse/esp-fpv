import {Picture} from './stream.mjs';

const CAPACITY=96*1024, MAX_WAIT=80, BATCH=8, SILENCE=24, STALL=2400;

function openWorker() {
  const packed=document.getElementById('packedLines');
  if (!packed) return new Worker('signal-worker.mjs',{type:'module'});
  const url=URL.createObjectURL(new Blob([packed.textContent],{type:'text/javascript'}));
  try { return new Worker(url); }
  finally { URL.revokeObjectURL(url); }
}

// At most two buffers of signal bytes and one snapshot travel between
// the page and the worker. USB reads never wait for a canvas upload.
export class LineQueue {
  constructor(onFrame,onError,create=openWorker) {
    this.onFrame=onFrame;
    this.onError=onError;
    this.used=this.queued=this.dropped=this.damaged=0;
    this.closed=this.busy=false;
    this.worker=create();
    this.worker.onmessage=({data})=>this.receive(data);
    this.worker.onerror=this.worker.onmessageerror=()=>this.error();
    this.begin();
  }
  begin() {
    this.batch=this.spare || new ArrayBuffer(CAPACITY);
    this.spare=null;
    this.bytes=new Uint8Array(this.batch);
    this.view=new DataView(this.batch);
    this.used=this.queued=0;
  }
  push(wire,at) {
    if(this.closed) return;
    if (this.used+8+wire.byteLength>CAPACITY || (this.used && at-this.first>MAX_WAIT)) {
      if (!this.busy) {
        this.dispatch(false);
        if (this.closed) return;
      } else {
        // A slow decoder may shed a waiting batch, never accumulate seconds of stale video.
        this.dropped+=this.queued;
        this.used=this.queued=0;
      }
    }
    if (!this.used) this.first=at;
    this.view.setFloat64(this.used,at,true);
    this.bytes.set(wire,this.used+8);
    this.used+=wire.byteLength+8;
    this.queued++;
    // A pending quiet-time flush must not hold the first new line.
    if (!this.busy && this.queued===1 && (!this.timer || this.due>at+BATCH)) {
      clearTimeout(this.timer);
      this.delay(BATCH);
    }
  }
  delay(ms) {
    this.due=performance.now()+ms;
    this.timer=setTimeout(()=>this.dispatch(!this.used),ms);
  }
  dispatch(flush) {
    if (this.closed || this.busy) return;
    clearTimeout(this.timer);
    this.timer=null;
    this.busy=true;
    this.flushing=flush;
    const {batch,used,output}=this;
    this.output=null;
    this.begin();
    this.watchdog=setTimeout(()=>this.error(),STALL);
    try { this.worker.postMessage({batch,used,output,flush},output?[batch,output]:[batch]); }
    catch { this.error(); }
  }
  receive(frame) {
    if(this.closed) return;
    clearTimeout(this.watchdog);
    this.spare=frame.batch;
    this.output=frame.output;
    this.damaged+=frame.damaged;
    this.busy=false;
    if (frame.count) this.onFrame(frame);
    if (this.closed) return;
    if (this.done) {
      if (this.flushing && !this.used) {
        const done=this.done;
        this.done=null;
        done();
      } else this.dispatch(true);
    } else if (this.used) this.delay(Math.max(0,BATCH-(performance.now()-this.first)));
    else if (!this.flushing) this.delay(SILENCE);
  }
  finish(done) {
    if (this.closed || this.done) return;
    this.done=done;
    if (!this.busy) this.dispatch(true);
  }
  error() {
    if (this.closed) return;
    const notify=this.onError;
    this.close();
    notify();
  }
  close() {
    if (this.closed) return;
    this.closed=true;
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null;
    this.worker.terminate();
    // An ended file keeps its last picture and counters on screen. It
    // needs neither the decoder nor the transferred image and buffers.
    this.worker=this.onFrame=this.onError=this.done=null;
    this.view=this.bytes=this.batch=this.spare=this.output=null;
    this.timer=this.watchdog=null;
  }
}

// Real arrivals, distinct rows uploaded to the canvas and filled pixels
// have different meanings. Only decoder callbacks count as arrivals.
export class LinePicture extends Picture {
  constructor(mode,width,height) {
    super();
    this.signal=mode;
    this.width=width;
    this.height=height;
    this.pal=height===576;
    this.rgba=new Uint8ClampedArray(width*height*4);
    this.pending=new Uint8Array(height);
    this.pendingRows=this.drawnRows=0;
    this.firstAt=Infinity;
    this.lastAt=-Infinity;
  }
  accept({output,touched,count,arrival}) {
    this.rgba.set(new Uint8ClampedArray(output));
    this.arrival=arrival;
    this.totalRows+=count;
    for (let y=0;y<this.height;y++) if(touched[y]) {
      if(!this.pending[y]) {
        this.pending[y]=1;
        this.pendingRows++;
      }
      this.firstAt=Math.min(this.firstAt,arrival[y]);
      this.lastAt=Math.max(this.lastAt,arrival[y]);
    }
    this.changed=true;
  }
}
