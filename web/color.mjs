// Color of the C5 picture: one packet with 40 cells for every fourth row of a field.
export const CELLS=40;

// Fields that share the rows of a picture. Receivers up to usbvideo21 leave lines out in the two smaller sizes.
const layouts={
  '160x120':1,'160x144':1,'160x240':2,'160x288':2,
  '240x180':2,'240x216':2,'240x240':3,'240x288':3,
  '320x240':3,'320x288':3,
};
const palHeights=new Set([144,216,288]);
export function fieldsOf(width,height,pal) {
  return palHeights.has(height)===!!pal ? layouts[width+'x'+height]||0 : 0;
}
export function hasColor(width,height,pal) { return fieldsOf(width,height,pal)>0; }

const chromaAge=350;
// Permit split USB reads without carrying old color into a moving patch.
// The rows between two color rows come from the other fields of the picture.
const readWindow=15, fieldTime=17;
// OSD outlines and thin white strokes share a chroma sample with up to
// three background pixels. Fade only the last quantization step at each end.
const colorGain=Float32Array.from({length:256},(_,y)=>Math.min(1,y/17,(255-y)/17));
// The two cells around each pixel, and the part of the right one.
function cellTaps(width) {
  const left=new Uint8Array(width), right=new Uint8Array(width), mix=new Float32Array(width);
  for (let x=0;x<width;x++) {
    const pos=Math.max(0,Math.min(CELLS-1,(x+.5)*CELLS/width-.5));
    left[x]=pos;
    right[x]=Math.min(CELLS-1,left[x]+1);
    mix[x]=pos-left[x];
  }
  return {left,right,mix};
}
function sameMotion(samples,prev,x,i,shift,delta) {
  const d=((samples[x]>>shift)&15)-((prev[i]>>shift)&15);
  return Math.abs(d)>=2 && delta*d>0;
}

// Only present on firmware that sends colour packets. Keep the decoded luma
// untouched for recording and detection. Storage is bounded by image height.
export class ChromaPlane {
  constructor(width,height,arrival=null,fields=1) {
    this.width=width;
    this.cell=width/CELLS;
    this.pairWindow=readWindow+(fields-1)*fieldTime;
    this.taps=cellTaps(width);
    this.arrival=arrival;
    this.at = new Float64Array(height).fill(-Infinity);
    this.period = new Float32Array(height);
    this.expanded = new Array(height);
    this.tmpBlue = new Float64Array(CELLS);
    this.tmpRed = new Float64Array(CELLS);
    this.ready = new Uint8Array(height);
    this.values = new Uint8Array(height*CELLS);
    this.luma = new Uint8Array(height*CELLS);
    this.near = new Float64Array(height).fill(-Infinity);
    this.referenceAt = new Float64Array(height).fill(-Infinity);
    this.reference = new Uint8Array(height*CELLS);
    this.blue = new Float32Array(height*CELLS);
    this.red = new Float32Array(height*CELLS);
    this.touched = new Uint8Array(height); // rows whose color changed since the last paint
    this.last = -Infinity;
    this.firstDirty=Infinity;
    this.lastDirty=-1;
    this.expiry=Infinity;
  }
  // Mean brightness of the pixels under a cell.
  brightness(rgba,i) {
    const cell=this.cell;
    let sum=cell>>1;
    for (let k=0,p=4*cell*i;k<cell;k++,p+=4) sum+=rgba[p];
    return Math.floor(sum/cell);
  }
  trust(rgba,i,previous) {
    const delta=Math.abs(this.brightness(rgba,i)-previous);
    return Math.min(1,Math.max(0,(48-delta)/24));
  }
  invalidate(y) {
    this.ready[y]=0;
    this.touch(y);
    this.firstDirty=Math.min(this.firstDirty,y);
    this.lastDirty=Math.max(this.lastDirty,y);
  }
  // A chroma line also shades nearby Y-only rows. Before replacing one,
  // keep its own co-timed brightness. A different line across a horizontal
  // edge would be a poor motion reference. Do not rebase on repeated Y.
  remember(y,when,rgba,next) {
    const age=next-this.at[y];
    if (age>this.pairWindow && age<chromaAge) this.invalidate(y);
    const t=this.near[y];
    if (this.at[y]===t || this.referenceAt[y]===t || Math.abs(when-t)>this.pairWindow) return;
    this.referenceAt[y]=t;
    const start=y*CELLS;
    for (let i=start;i<start+CELLS;i++) this.reference[i]=this.brightness(rgba,i);
  }
  put(y,data,now,rgba) {
    const dt = now-this.at[y];
    const reset=dt<0 || dt>=chromaAge || (dt>=110 && dt>2.25*this.period[y]);
    if (dt>0 && dt<chromaAge) this.period[y]=dt;
    else if (dt!==0) this.period[y]=0;
    // One update per measured cell, independent of the browser paint cadence.
    // A new burst after a gap or a moving edge replaces history immediately.
    // In flat areas retain fractional nibbles for small variations.
    const {blue,red,luma} = this;
    for (let x=0;x<CELLS;x++) {
      const i=CELLS*y+x, b=data[x]>>4, r=data[x]&15;
      const level=rgba ? this.brightness(rgba,i) : 0;
      const shift=Math.max(Math.abs(b-blue[i]),Math.abs(r-red[i]));
      let mix;
      if (reset || Math.abs(level-luma[i])>=30) mix=1;
      else if (shift>=3.5) {
        // A lone, one-packet burst error is not a moving color boundary.
        // A matching adjacent change or the next measurement confirms it.
        const prev=this.values, db=b-(prev[i]>>4), dr=r-(prev[i]&15);
        const s=Math.abs(db)>=Math.abs(dr)?4:0, d=s?db:dr;
        const confirmed=Math.abs(d)<=2 ||
          (x>0 && sameMotion(data,prev,x-1,i-1,s,d)) ||
          (x<CELLS-1 && sameMotion(data,prev,x+1,i+1,s,d));
        mix=confirmed?1:.20;
      } else if (dt>=140 || shift>=2.5) mix=.60;
      else {
        // A repeated shade with matching or steady neighbors is likely real.
        // Accept small sustained changes faster than isolated color noise.
        const sample=data[x], prev=this.values;
        const stable=shift>.30 && sample===prev[i] &&
          (x===0 || data[x-1]===sample || data[x-1]===prev[i-1]) &&
          (x===CELLS-1 || data[x+1]===sample || data[x+1]===prev[i+1]);
        mix=stable ? .50 : shift>=1.5 ? .30 : .21;
      }
      blue[i]+=mix*(b-blue[i]);
      red[i]+=mix*(r-red[i]);
      luma[i]=level;
    }
    this.values.set(data,CELLS*y); // The stream's receive slab can be reused now.
    this.invalidate(y);
    this.last = this.at[y] = now;
    this.near.fill(now,Math.max(0,y-4),y+5);
    this.expiry=Math.min(this.expiry,now+chromaAge);
  }
  // A sample colors up to four rows on each side, as far as the next measured row.
  touch(y) {
    const {at,touched} = this;
    touched[y]=1;
    for (const step of [-1,1]) {
      for (let k=y+step; Math.abs(k-y)<=4 && at[k]===-Infinity; k+=step) touched[k]||=1;
    }
  }
  fresh(now) { return now >= this.last && now-this.last < chromaAge; }
  // Each measured row is a neighbor for up to eight additional Y rows.
  // Expand it once per update. Keep the two axes independent of contrast,
  // saturation and output luma. 60 rows of 240 pixels use 225 KiB here.
  expand(y,steady,source) {
    const delayed=source && this.arrival && this.arrival[y]>this.at[y]+this.pairWindow;
    const mode=(steady?2:1)+(delayed?2:0);
    if (this.ready[y]===mode) return this.expanded[y];
    const width=this.width, row=this.expanded[y]??=new Float64Array(2*width);
    let base=y*CELLS, {blue,red,values}=this;
    if (delayed) {
      // A moving cell must stop tinting both its horizontal and vertical
      // neighbors. Weigh its contribution before either interpolation.
      for (let x=0;x<CELLS;x++) {
        const i=base+x, trust=this.trust(source,i,this.luma[i]);
        this.tmpBlue[x]=8+((steady?blue[i]:values[i]>>4)-8)*trust;
        this.tmpRed[x]=8+((steady?red[i]:values[i]&15)-8)*trust;
      }
      blue=this.tmpBlue;
      red=this.tmpRed;
      base=0;
    }
    const {left,right,mix}=this.taps;
    for(let x=0;x<width;x++) {
      const l=base+left[x],r=base+right[x],u=mix[x];
      if (steady || delayed) {
        row[x]=blue[l]*(1-u)+blue[r]*u;
        row[width+x]=red[l]*(1-u)+red[r]*u;
      } else {
        const p=values[l],q=values[r];
        row[x]=(p>>4)*(1-u)+(q>>4)*u;
        row[width+x]=(p&15)*(1-u)+(q&15)*u;
      }
    }
    this.ready[y]=mode;
    return row;
  }
  // A sample may affect the four rows above and below. Expiration changes
  // the same band even if another part of the picture still has color.
  takeBand(now,scaleY=1) {
    let first=this.firstDirty,last=this.lastDirty;
    this.firstDirty=Infinity;
    this.lastDirty=-1;
    if (now>=this.expiry) {
      this.expiry=Infinity;
      for (let y=0; y<this.at.length; y++) {
        const t=this.at[y];
        if (t===-Infinity) continue;
        if (t+chromaAge>now) this.expiry=Math.min(this.expiry,t+chromaAge);
        else {
          this.at[y]=-Infinity;
          this.touched[y]=2; // its surroundings follow when all expired rows are known
          first=Math.min(first,y);
          last=Math.max(last,y);
        }
      }
    }
    for (let y=0; y<this.touched.length; y++) if (this.touched[y]===2) this.touch(y);
    return last<0?null:{top:Math.max(0,first-4)*scaleY,bottom:Math.min(this.at.length,last+5)*scaleY};
  }
  // Samples are centred on groups of pixels across the row. Only interpolate close
  // measured lines. When scaleY is 2 (480/576 woven output), source holds packed
  // 8-bit pre-contrast woven luma while wireSource holds the wire RGBA buffer.
  apply(output,valid,now,saturation,steady=false,topY=0,bottomY=this.at.length,source=null,rows=null,scaleY=1,wireSource=null,blended=null,blendedLuma=null) {
    if (!this.fresh(now) || !saturation) return;
    const scale = saturation * 255 / 16, {width,cell,pairWindow} = this;
    const {at,arrival} = this;
    const minTime = now - chromaAge;
    const expandSrc = scaleY === 2 ? wireSource : source;
    const gainTab = colorGain;
    for (let y=topY;y<bottomY;y++) {
      const hasRow = scaleY === 2 ? (valid[y] || valid[y^1]) : valid[y];
      if (!hasRow || (rows && !rows[y])) continue;
      const yWire = scaleY === 2 ? y >> 1 : y;
      const yFrac = scaleY === 2 ? y * .5 : y;
      let above=yWire, below=scaleY === 2 ? Math.min(at.length-1,yWire+(y&1)) : y;
      while (above>=0 && yWire-above<=4 && at[above]<=minTime) above--;
      while (below<at.length && below-yWire<=4 && at[below]<=minTime) below++;
      const top=above>=0 && yWire-above<=4, bottom=below<at.length && below-yWire<=4;
      if (!top && !bottom) continue;
      if (!top) above=below;
      if (!bottom) below=above;
      const f = above===below ? 0 : Math.max(0,Math.min(1,(yFrac-above)/(below-above)));
      const a=this.expand(above,steady,expandSrc),b=above===below?a:this.expand(below,steady,expandSrc);
      const stamp=Math.max(at[above],at[below]);
      const baseline=above!==yWire && expandSrc && arrival && arrival[yWire]>stamp+pairWindow &&
        this.referenceAt[yWire]===stamp ? this.reference : null;
      // Judge the original pre-contrast sample (using deinterlaced luma on blended rows).
      // The pixels of a cell share each motion weight, just as on the wire.
      const useBlended = !!(blended && blendedLuma && blended[y]);
      const original = useBlended ? blendedLuma : (source || output);
      const origStride = (useBlended || (scaleY === 2 && source)) ? 1 : 4;
      const origRow = !useBlended && scaleY === 2 && source && !valid[y] ? (y ^ 1) : y;
      let i=y*width*4, origI=origRow*width*origStride;
      if (baseline) {
        let factor=scale;
        for (let x=0;x<width;x++,i+=4,origI+=origStride) {
          if (x%cell===0) {
            const ci=yWire*CELLS+x/cell;
            factor=scale*this.trust(expandSrc,ci,baseline[ci]);
          }
          const g=gainTab[original[origI]];
          if (!g) continue;
          const level=output[i], gain=g*factor;
          const cb=(a[x]+(b[x]-a[x])*f-8)*gain;
          const cr=(a[width+x]+(b[width+x]-a[width+x])*f-8)*gain;
          output[i]=level+1.402*cr;
          output[i+1]=level-.344136*cb-.714136*cr;
          output[i+2]=level+1.772*cb;
        }
      } else if (f===0) {
        for (let x=0;x<width;x++,i+=4,origI+=origStride) {
          const g=gainTab[original[origI]];
          if (!g) continue;
          const level=output[i], gain=g*scale;
          const cb=(a[x]-8)*gain;
          const cr=(a[width+x]-8)*gain;
          output[i]=level+1.402*cr;
          output[i+1]=level-.344136*cb-.714136*cr;
          output[i+2]=level+1.772*cb;
        }
      } else {
        for (let x=0;x<width;x++,i+=4,origI+=origStride) {
          const g=gainTab[original[origI]];
          if (!g) continue;
          const level=output[i], gain=g*scale;
          const cb=(a[x]+(b[x]-a[x])*f-8)*gain;
          const cr=(a[width+x]+(b[width+x]-a[width+x])*f-8)*gain;
          output[i]=level+1.402*cr;
          output[i+1]=level-.344136*cb-.714136*cr;
          output[i+2]=level+1.772*cb;
        }
      }
    }
  }
}
