import { Telemetry, parseTelemetry, maxBytes } from './telemetry.mjs';

const colors=['#ffd078','#75c4fc'];
const fmtTime=(ms,tenths=false)=>{
  const value=Math.max(0,ms),sec=Math.floor(value/1000);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+(tenths?'.'+Math.floor(value/100)%10:'');
};
function set(el,s) {if(el.textContent!==s) el.textContent=s;}
function labels(root,tr) {
  for (const el of root.querySelectorAll('[data-es]')) set(el,tr(el.dataset.es,el.dataset.en));
}
const voltage=v=>v/100, whole=v=>v;
const groups=[
  ['RSSI','dBm',['rssi1_dbm','rssi2_dbm'],[-108,-32],whole],
  ['SNR','dB',['snr_db'],[-10,12],whole],
  ['LQ','%',['quality_pct'],[0,100],whole],
  ['V','V',['voltage_cv'],[3,4.5],voltage],
  ['A','A',['current_ca'],[0,.5],voltage],
  ['RAW','/ 1023',['rssi_raw'],[0,1023],whole],
  ['RC','µs',['throttle_us','aux2_us'],[900,2100],whole],
];
function chart(container,definition,tr) {
  const [tag,unit,keys,range,scale]=definition;
  const fig=document.createElement('figure');
  fig.className='telGraph';
  fig.dataset.metric=tag;
  fig.innerHTML=`<figcaption><strong></strong><output></output></figcaption>
    <canvas width="440" height="110" tabindex="0"></canvas>
    <div class="telLegend"><span></span><span></span><time></time></div>`;
  container.append(fig);
  const canvas=fig.querySelector('canvas'), output=fig.querySelector('output');
  const legend=fig.querySelectorAll('span'), title=fig.querySelector('strong'), stamp=fig.querySelector('time');
  const ctx=canvas.getContext('2d');
  const text=(key)=>({
    rssi1_dbm:tr('Antena 1','Antenna 1'),rssi2_dbm:tr('Antena 2','Antenna 2'),snr_db:'SNR',
    quality_pct:tr('Calidad','Quality'),voltage_cv:tr('Voltaje','Voltage'),current_ca:tr('Corriente','Current'),
    rssi_raw:tr('RSSI del registro','Logged RSSI'),throttle_us:tr('Gas','Throttle'),aux2_us:'AUX2',
  })[key];
  const label=v=>scale(v).toFixed(scale===whole?0:2).replace('.',tr(',','.'));
  let cursor=null,last;
  function render(book,end,span=60000,playhead=null) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    last={book,end,span,playhead};
    const dpr=Math.min(devicePixelRatio||1,2);
    if (canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    const left=48,right=w-5,start=end-span;
    const data=keys.map(key=>book.lines(key,start,end));
    let [lo,hi]=range;
    for (const runs of data) for(const points of runs) for (const [,v] of points) {
      lo=Math.min(lo,scale(v));hi=Math.max(hi,scale(v));
    }
    const y=v=>9+(hi-v)/(hi-lo)*(h-18);
    const x=t=>left+(t-start)/span*(right-left);
    ctx.lineWidth=1;ctx.strokeStyle='#354557';ctx.fillStyle='#c6d5e4';
    ctx.font='12px system-ui, sans-serif';ctx.textBaseline='middle';ctx.textAlign='right';
    ctx.setLineDash([]);
    for (let i=0;i<=2;i++) {
      const value=lo+(hi-lo)*i/2;
      const axis=value.toFixed(scale===whole?0:2).replace('.',tr(',','.'));
      ctx.fillText(axis,left-7,y(value),left-8);
      ctx.beginPath();ctx.moveTo(left,y(value));ctx.lineTo(right,y(value));ctx.stroke();
    }
    for (let i=0;i<=4;i++) {
      const column=x(start+span*i/4);
      ctx.beginPath();ctx.moveTo(column,8);ctx.lineTo(column,h-8);ctx.stroke();
    }
    data.forEach((runs,j)=>{
      ctx.strokeStyle=ctx.fillStyle=colors[j];
      ctx.lineWidth=2;ctx.setLineDash(j===0?[]:[6,4]);
      ctx.beginPath();
      for (const points of runs) {
        const [t,v]=points[0];
        ctx.moveTo(x(t),y(scale(v)));
        for (let k=1;k<points.length;k++) ctx.lineTo(x(points[k][0]),y(scale(points[k][1])));
        if (x(points.at(-1)[0])-x(t)<1) ctx.fillRect(x(t)-1,y(scale(v))-1,2,2);
      }
      ctx.stroke();
    });
    const at=cursor===null ? (playhead??end):Math.max(0,start,Math.min(end,cursor));
    if (cursor!==null || playhead!==null) {
      ctx.setLineDash([]);ctx.strokeStyle='#f4f7fb';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(x(at),5);ctx.lineTo(x(at),h-5);ctx.stroke();
    }
    const names=keys.map(text);
    set(title,tag==='RC' ? (book.series.stage ? tr('Canales del registro','Logged channels') :
      tr('Mandos enviados','Sent controls')) : tag==='RSSI' ? tag : names[0]);
    const values=keys.map(key=>book.value(key,at)).map(v=>v==null?'—':label(v));
    set(output,values.join(' / ')+' '+unit);
    for(let i=0;i<2;i++) {
      legend[i].hidden=!names[i];
      if (names[i]) set(legend[i],names[i]);
    }
    set(stamp,fmtTime(at,true));
    const desc=names.map((name,i)=>name+' '+values[i]).join(', ')+' '+unit+', '+fmtTime(at);
    if (canvas.getAttribute('aria-label')!==desc) canvas.setAttribute('aria-label',desc);
  }
  function show(at) {
    if (!last) return;
    cursor=at;
    render(last.book,last.end,last.span,last.playhead);
  }
  canvas.onpointermove=e=>{
    if (!last) return;
    const x=e.clientX-canvas.getBoundingClientRect().left;
    show(last.end-last.span+last.span*(x-48)/(canvas.clientWidth-53));
  };
  canvas.onpointerleave=canvas.onblur=()=>show(null);
  canvas.onkeydown=e=>{
    if (!last) return;
    if (e.key==='Home') show(Math.max(0,last.end-last.span));
    else if (e.key==='End') show(null);
    else if (e.key==='ArrowLeft'||e.key==='ArrowRight')
      show(Math.max(0,last.end-last.span,Math.min(last.end,(cursor??last.playhead??last.end)+(e.key==='ArrowLeft'?-1:1)*250)));
    else return;
    e.preventDefault();
  };
  return {
    fig,keys,render,
    reset(){cursor=null;last=null;},
  };
}

function charts(parent,tr) {
  const graphs=groups.map(def=>chart(parent,def,tr));
  return {
    paint(book,time,span=60000,playhead=null) {
      for(const g of graphs) {
        const visible=g.keys.some(k=>book.series[k]?.length);
        g.fig.hidden=!visible;
        if (visible) g.render(book,time,span,playhead);
      }
    },
    clear(){for (const g of graphs) {g.fig.hidden=true;g.reset();}},
  };
}

const digits=(n,d,tr)=>n==null?'—':n.toFixed(d).replace('.',tr(',','.'));
const fileName=()=> 'esp-fpv-'+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')+'.csv';
function save(book) {
  const url=URL.createObjectURL(new Blob([book.csv()],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download=fileName();
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function reviewWindow(tr) {
  const dialog=document.createElement('dialog');
  dialog.id='telemetryReplay';
  dialog.setAttribute('aria-labelledby','telemetryReplayTitle');
  dialog.innerHTML=`<header><div><span data-es="Solo lectura · Sin USB" data-en="Read only · No USB"></span>
      <h2 id="telemetryReplayTitle" data-es="Reproducción local" data-en="Local replay"></h2></div>
      <button type="button" data-close data-es="Cerrar" data-en="Close" autofocus></button></header>
    <div class="telSeek"><button data-play></button><input type="range" min="0" step="1" value="0"><output></output></div>
    <div class="telSummary"></div><div class="telCharts"></div>`;
  document.body.append(dialog);
  const get=q=>dialog.querySelector(q);
  const play=get('[data-play]'),seek=get('input'),clock=get('output');
  const view=charts(get('.telCharts'),tr);
  const metrics=[
    ['mode','Modo','Mode'],['quality_pct','Calidad','Quality',' %'],['rssi_raw','RSSI del registro','Logged RSSI',' / 1023'],
    ['voltage_cv','Voltaje','Voltage',' V',.01],['current_ca','Corriente','Current',' A',.01],
    ['consumed_mah','Consumo','Used',' mAh'],['charge_pct','Carga','Charge',' %'],
    ['roll_rad1e4','Alabeo','Roll','°',180/(1e4*Math.PI)],['pitch_rad1e4','Cabeceo','Pitch','°',180/(1e4*Math.PI)],
    ['yaw_rad1e4','Giro','Yaw','°',180/(1e4*Math.PI)],
    ['roll_us','Alabeo RC','RC roll',' µs'],['pitch_us','Cabeceo RC','RC pitch',' µs'],['yaw_us','Giro RC','RC yaw',' µs'],
    ['throttle_us','Gas','Throttle',' µs'],['arm_us','AUX1','AUX1',' µs'],['aux2_us','AUX2','AUX2',' µs'],
  ].map(([key,es,en,unit,factor])=>{
    const box=document.createElement('div');
    box.innerHTML='<small></small><b></b>';
    get('.telSummary').append(box);
    return (book,t)=>{
      box.hidden=!book.series[key];
      if (box.hidden) return;
      const value=book.value(key,t);
      set(box.firstChild,tr(es,en));
      const label=key==='mode' ? (value==='lost'?tr('Sin señal','No signal'):value) :
        value!=null ? digits(value*(factor??1),factor===.01?2:0,tr)+unit : '';
      set(box.lastChild,label||'—');
    };
  });
  let book,playing=false,mark=0,frame=0,drawn=-Infinity;
  function paint(ms) {
    if (!book) return;
    seek.value=String(ms);
    set(clock,fmtTime(ms,true)+' / '+fmtTime(book.duration,true));
    for(const metric of metrics) metric(book,ms);
    set(play,playing?tr('Pausa','Pause'):ms>=book.duration?tr('Repetir','Replay'):tr('Reproducir','Play'));
    const span=Math.max(1,Math.min(60000,book.duration));
    // Show the entire short clip from the outset. For long sessions the
    // playhead moves through a minute of context around the selected time.
    view.paint(book,Math.max(span,Math.min(book.duration,ms+span/2)),span,ms);
  }
  function tick(now) {
    if (!book || !playing) return;
    const ms=Math.min(Math.max(0,now-mark),book.duration);
    if (ms>=book.duration) playing=false;
    if (now-drawn>=80 || !playing) {paint(ms);drawn=now;}
    if (playing) frame=requestAnimationFrame(tick);
  }
  function pause() {
    cancelAnimationFrame(frame);
    playing=false;
  }
  play.onclick=()=>{
    if (playing) {pause();paint(+seek.value);return;}
    if (+seek.value>=book.duration) seek.value='0';
    playing=true;
    mark=performance.now()-Number(seek.value);
    frame=requestAnimationFrame(tick);
  };
  seek.oninput=()=>{pause();paint(+seek.value);};
  get('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{pause();book=null;view.clear();});
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  return {
    get open(){return dialog.open;},
    translate(){
      labels(dialog,tr);
      seek.setAttribute('aria-label',tr('Tiempo del registro','Recording time'));
      if (dialog.open && book) paint(+seek.value);
    },
    show(data) {
      if (dialog.open) return;
      book=data;this.translate();
      seek.max=String(book.duration);
      view.clear();
      dialog.showModal();paint(0);
      dialog.scrollTop=0;
    },
  };
}

export function telemetryView(deck,{tr,offline,center}) {
  const block=document.createElement('section');
  block.id='telemetryLog';
  block.innerHTML=`<div class="telRow">
      <div><h3 data-es="Telemetría" data-en="Telemetry"></h3><p role="status"></p></div>
      <div class="telButtons">
        <button data-review hidden data-es="Revisar" data-en="Review"></button>
        <button data-save hidden data-es="Guardar CSV" data-en="Save CSV"></button>
        <button data-load data-es="Abrir CSV" data-en="Open CSV"></button>
        <input type="file" accept=".csv,text/csv" hidden>
      </div></div>
    <div class="telCharts"></div>
    <details hidden><summary data-es="Diagnóstico de la placa" data-en="Board diagnostics"></summary><dl></dl></details>`;
  deck.append(block);
  const get=selector=>block.querySelector(selector);
  const graphs=charts(get('.telCharts'),tr),review=reviewWindow(tr);
  const load=get('[data-load]'),file=get('input'),open=get('[data-review]'),store=get('[data-save]');
  const debug=get('details'),diagnostics={
    captured:'Captured',failed:'Failed',preambles:'Preambles',good:'Valid',crsf:'CRSF',offset:'Offset',
    peak:'Peak',longest:'Longest',data_count:'Data',attempted:'Attempts',requests:'Requests',msp_confirm:'MSP',
  };
  const es=['Capturas','Fallos','Preámbulos','Válidas','CRSF','Desfase','Pico','Más larga','Datos','Intentos','Consultas','MSP'];
  let book=null,origin=0,running=false,last=-Infinity,error=false,source='';
  function refresh(now=performance.now(),force=false) {
    if (!force && now-last<200) return;
    last=now;
    if (force) {labels(block,tr);review.translate();}
    const disabled=running || !offline();
    load.disabled=open.disabled=store.disabled=disabled;
    store.hidden=open.hidden=!book?.rows.length;
    const status=error ? tr('No se pudo leer el CSV. Elegí un registro de telemetría compatible.','Could not read this CSV. Choose a compatible telemetry log.') :
      book?.limited ? (disabled ? tr('Registro lleno. Detené la sesión para guardar.','Log full. Stop the session to save.') :
        tr('Registro lleno. Guardá el CSV.','Log full. Save the CSV.')) :
      book ? source+' · '+(running?tr('En vivo','Live'):tr('Última sesión','Last session'))+
        ' · '+book.rows.length+tr(' lecturas',' readings')+' · '+fmtTime(running?now-origin:book.duration) :
        tr('Los datos quedan en este navegador hasta guardar el CSV.','Data stays in this browser until you save a CSV.');
    set(get('p'),status);
    if (!book || block.hidden || !deck.hasAttribute('data-console')) return;
    const t=running ? Math.max(0,now-origin) : book.duration;
    if (block.getBoundingClientRect().top<innerHeight+60) graphs.paint(book,t);
    debug.hidden=!(book.series.captured || book.series.attempted);
    if (!debug.hidden && debug.open) {
      const dl=get('dl');
      for (const [i,[key,en]] of Object.entries(diagnostics).entries()) {
        if (!dl.children[2*i]) dl.append(document.createElement('dt'),document.createElement('dd'));
        set(dl.children[2*i],tr(es[i],en));set(dl.children[2*i+1],String(book.value(key,t)??'—'));
      }
    }
  }
  load.onclick=()=>{if (offline()&&!running) {center();file.click();}};
  file.onchange=async()=>{
    const f=file.files[0];file.value='';
    if (!f || !offline() || running) return;
    try {
      if (f.size>maxBytes) throw Error('size');
      const recording=parseTelemetry(await f.text());
      if (!offline() || running) return;
      center();review.show(recording);error=false;
    } catch { error=true; }
    refresh(performance.now(),true);
  };
  open.onclick=()=>{if (book && !running && offline()) {center();review.show(book);}};
  store.onclick=()=>{if (book?.rows.length && !running && offline()) save(book);};
  return {
    get reviewing(){return review.open;},
    throttle(now){return running ? book.value('throttle_us',Math.max(0,now-origin)) : null;},
    refresh,
    start(now,board) {
      origin=now;source=board;error=false;running=true;
      graphs.clear();book=new Telemetry();
    },
    record(now,line) {
      if (running) book.accept(Math.max(0,Math.floor(now-origin)),line);
    },
    channels(now,values) {
      if (running) book.add(Math.max(0,Math.floor(now-origin)),'RC',values);
    },
    stop() {
      running=false;
      refresh(performance.now(),true);
    },
  };
}
