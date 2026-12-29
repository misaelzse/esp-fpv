// Measurements only. This module has no transport, input handlers or device commands.
// Times are relative to the start of this session, in milliseconds.
const unsigned = [0,4294967295], channel = [750,2250], angle = [-32768,32767];
const types = {
  replies:unsigned, rssi1_dbm:[-127,0], rssi2_dbm:[-127,0], quality_pct:[0,100],
  snr_db:[-128,127], model_match:[0,1], mode:/^(?:(?:ANGL|HOR|ACRO|AIR|RTH|PASS|POSH|ALTH|CHIR)[!*?]?|!FS!|lost|other)$/,
  disable_count:[0,32], disable_mask:unsigned,
  cells:[0,255], voltage_cv:[0,655350], current_ca:[-32768,655350], consumed_mah:[0,16777215], charge_pct:[0,255],
  roll_rad1e4:angle,pitch_rad1e4:angle,yaw_rad1e4:angle,
  roll_us:channel,pitch_us:channel,yaw_us:channel,throttle_us:channel,arm_us:channel,aux2_us:channel,
  rx_loss:[0,1], rssi_raw:[0,1023], stage:/^(?:before|during|after)$/,
  captured:unsigned,failed:unsigned,preambles:unsigned,good:unsigned,crsf:unsigned,
  offset:[-2147483648,2147483647],peak:unsigned,longest:unsigned,data_count:unsigned,
  attempted:unsigned,requests:unsigned,msp_confirm:[0,1],
};
const axes=['roll_us','pitch_us','yaw_us','throttle_us','arm_us','aux2_us'];
const fields={
  BL:['replies','rssi1_dbm','rssi2_dbm','quality_pct','snr_db','model_match'],
  BR:['replies'],BF:['mode'],BS:['disable_count','disable_mask'],
  BV:['cells','voltage_cv','current_ca','consumed_mah'],
  BB:['voltage_cv','current_ca','consumed_mah','charge_pct'],
  BI:['roll_rad1e4','pitch_rad1e4','yaw_rad1e4'],
  BD:['captured','failed','preambles','good','crsf','offset','peak','longest','data_count'],
  BM:['attempted','requests','msp_confirm'],
  RC:axes, OSD:['stage','rx_loss','mode',...axes,'rssi_raw'],
};
const names=Object.keys(types);
const index=Object.fromEntries(Object.entries(fields).map(([event,list])=>[event,list.map(k=>names.indexOf(k)+2)]));
const limits={BL:1660,BR:350,BF:1600,BS:1600,BV:2400,BB:2400,BI:800,BD:3000,BM:3000,RC:350,OSD:350};
const header=['time_ms','event',...names].join(',');
const old='time_ms,phase,rx_loss,mode,roll_us,pitch_us,yaw_us,throttle_us,arm_us,aux2_us,rssi';
export const maxBytes=24*1024*1024;
const maxRows=220000, maxDuration=3600000;
const invalid=()=>{throw Error('Invalid telemetry CSV');};
function validate(field,value) {
  const type=types[field];
  if (type instanceof RegExp) return typeof value==='string' && type.test(value);
  return Number.isSafeInteger(value) && value>=type[0] && value<=type[1];
}
function upper(points,ms) {
  let start=0,end=points.length;
  while (start<end) {
    const mid=(start+end)>>>1;
    if (points[mid].ms<=ms) start=mid+1;
    else end=mid;
  }
  return start;
}
function number(text) {
  if (!/^-?\d{1,12}$/.test(text)) invalid();
  return Number(text);
}

export class Telemetry {
  constructor() {
    this.rows=[];
    this.series=Object.create(null);
    this.duration=0;
    this.limited=false;
  }
  add(ms,event,values) {
    const keys=Object.hasOwn(fields,event) ? fields[event] : null;
    if (!keys || !Number.isSafeInteger(ms) || ms<this.duration || ms>maxDuration ||
        !Array.isArray(values) || keys.length!==values.length ||
        !keys.every((k,i)=>validate(k,values[i]))) return false;
    if (this.rows.length>=maxRows) {this.limited=true;return false;}
    this.duration=ms;
    const row={ms,event,values:[...values]};
    this.rows.push(row);
    for (let i=0;i<keys.length;i++) {
      const key=keys[i];
      let value=values[i];
      if (value===0 && (key==='rssi1_dbm'||key==='rssi2_dbm') ||
          key==='charge_pct' && value>100 ||
          event==='OSD' && values[1] && (key==='rssi_raw'||axes.includes(key))) value=null;
      (this.series[key]??=[]).push({ms,value,until:ms+limits[event]});
    }
    // A no-cell report invalidates an older battery percentage immediately.
    if (event==='BV' && !values[0] && this.series.charge_pct)
      this.series.charge_pct.push({ms,value:null,until:ms});
    return true;
  }
  // Call with a validated measurement, never the entire serial stream.
  accept(ms,line) {
    if (typeof line!=='string'||line.length>128) return false;
    const [event,...raw]=line.split(' ');
    if (!/^B[LRFSVBIDM]$/.test(event)) return false;
    if (event==='BF') return this.add(ms,event,raw);
    if (!raw.every(t=>/^-?\d{1,10}$/.test(t))) return false;
    const v=raw.map(Number);
    if (event==='BL') {
      if (v.length!==6 || v[1]<0 || v[2]<0) return false;
      v[1]=v[1] ? -v[1] : 0;
      v[2]=v[2] ? -v[2] : 0;
    } else if (event==='BB') {
      v[0]*=10;v[1]*=10;
    }
    return this.add(ms,event,v);
  }
  value(key,ms) {
    const list=this.series[key];
    if (!list || !Number.isFinite(ms) || ms<0) return null;
    const point=list[upper(list,ms)-1];
    return point && ms<point.until ? point.value : null;
  }
  // A one-minute chart reads just the visible slice, including the previous
  // point if it is still valid. Keep one run per gap, even on a small canvas.
  lines(key,start,end) {
    const list=this.series[key], lines=[];
    if (!list || !Number.isFinite(start) || !Number.isFinite(end) || start>end) return lines;
    const stop=upper(list,end);
    let line=null;
    for(let i=Math.max(0,upper(list,start)-1);i<stop;i++) {
      const p=list[i];
      if (p.value===null || p.until<=start) {line=null;continue;}
      const x=Math.max(start,p.ms);
      if (!line || list[i-1].until<=p.ms) {line=[];lines.push(line);}
      line.push([x,p.value]);
      const next=list[i+1];
      if (!next || next.ms>end || next.ms>=p.until || next.value===null) {
        line.push([Math.min(end,p.until,next?.ms??Infinity),p.value]);
        line=null;
      }
    }
    return lines;
  }
  csv() {
    const result=[header];
    for(const {ms,event,values} of this.rows) {
      const cells=Array(names.length+2).fill('');
      cells[0]=ms;cells[1]=event;
      index[event].forEach((col,i)=>{cells[col]=values[i];});
      result.push(cells.join(','));
    }
    return result.join('\r\n')+'\r\n';
  }
}

export function parseTelemetry(text) {
  if (typeof text!=='string'||text.length>maxBytes) invalid();
  // Bound allocation for a large input of mostly empty lines.
  const lines=text.replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/,maxRows+2);
  const legacy=lines[0]===old;
  if ((!legacy && lines[0]!==header) || lines.length<2 || lines.length>maxRows+1) invalid();
  const series=new Telemetry();
  let origin=0;
  for(let j=1;j<lines.length;j++) {
    if (lines[j].length>400) invalid();
    const cells=lines[j].split(',');
    const time=number(cells[0]);
    const event=legacy?'OSD':cells[1];
    if (!Object.hasOwn(index,event)) invalid();
    if (legacy && j===1) origin=time;
    const ms=time-origin;
    const keys=fields[event];
    if (legacy) {
      if (cells.length!==11 || j>1 && ms<=series.duration) invalid();
    } else if (cells.length!==names.length+2 || cells.filter(Boolean).length!==keys.length+2) invalid();
    const values=keys.map((key,i)=>{
      const cell=cells[legacy?i+1:index[event][i]];
      return types[key] instanceof RegExp?cell:number(cell);
    });
    if (!series.add(ms,event,values)) invalid();
  }
  return series;
}

// Last five control session ends. Rebuild the schema on both read and write.
// No USB handle, hardware identifier, text from the serial port or input values.
const stopKey='esp-fpv.ends.v1';
const causes=new Set(['paused','blur','hidden','video','removed','lost','timeout','notFound',
  'padLost','mismatch','invalid','refused','unsafe','wrong','stopped','ended','idle','other']);
const sources=new Set(['picture','connected','camera','idle','lost']);
const bounded=value=>Number.isFinite(value) && value>=0 ? Math.round(Math.min(value,86400000)) : null;
export function stopRecord(row) {
  return {
    at:Number.isSafeInteger(row.at) && row.at>0 && row.at<8640000000000000?row.at:0,
    reason:causes.has(row.reason)?row.reason:'other',
    durationMs:bounded(row.durationMs),
    maxGapMs:bounded(row.maxGapMs),
    lastAck:Number.isInteger(row.lastAck) && row.lastAck>0 && row.lastAck<=99999?row.lastAck:null,
    ackAgeMs:bounded(row.ackAgeMs),
    mode:typeof row.mode==='string' && types.mode.test(row.mode)?row.mode:null,
    telemetryAgeMs:bounded(row.telemetryAgeMs),
    video:sources.has(row.video)?row.video:'idle'
  };
}
export function lastStops(getStore=()=>localStorage) {
  let rows=[];
  try {
    const old=JSON.parse(getStore().getItem(stopKey)||'[]');
    if(Array.isArray(old)) rows=old.slice(0,5).filter(x=>x?.at).map(stopRecord).filter(x=>x.at);
  } catch {}
  return {
    record(data) {
      const row=stopRecord(data);
      rows=[row,...rows.slice(0,4)];
      try { getStore().setItem(stopKey,JSON.stringify(rows)); } catch {}
      return row;
    },
    text:()=>JSON.stringify(rows,null,2),
    get latest(){return rows[0];}
  };
}
