// SPDX-License-Identifier: GPL-3.0-only
import {DisplayLink,canPrepare,settingsCommand} from './display-link.mjs';
import {bands,channels} from './tuner.mjs';

export function setupDisplay(locale,videoInUse){
  const {tr}=locale;
  const get=name=>document.getElementById('display'+name);
  const dialog=get('Panel'), open=get('Open'), grid=get('Grid');
  const say=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  const line=(name,value)=>say(get(name),value);
  const config=[get('Color'),get('Meter'),get('Auto')];
  const aspect=[...dialog.querySelectorAll('button[data-wide]')];
  const cells=[], lamps=[];
  let link=null, state=null, map=null, busy='', toast='', clip=null, dirty=false, challenge=null, expire;
  const file=n=>'FPV'+String(n).padStart(5,'0')+'.AVI';
  const duration=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  const capacity=s=>(s.sd/1024).toFixed(1).replace('.',tr(',','.'))+' GiB';
  const phrase=()=>tr('BORRAR','ERASE');

  function invalidate(){
    clearTimeout(expire);
    challenge=null;
    get('Phrase').value='';
    get('Confirmation').hidden=true;
  }

  function message(code){
    const words={
      wrong:['No llegó la identificación de la pantalla. Elegí la C5 con LCD.','Display not identified. Select the C5 with LCD.'],
      busy:['Ese puerto está ocupado. Cerrá el monitor serie y volvé a conectar.','Port in use. Close the serial monitor and reconnect.'],
      lost:['Se cortó el USB. Comprobá el estado en la pantalla antes de apagarla.','USB disconnected. Check the display before powering down.'],
      timeout:['La placa no confirmó la orden. Revisá la pantalla.','No confirmation from the board. Check its display.'],
      BUSY:['La C5 está ocupada. Esperá a que termine.','The C5 is busy. Wait for it to finish.'],
      WRITE:['Error de escritura. Revisá la microSD con la placa apagada.','Write error. Check the microSD with the board off.'],
      NO_FS:['Hace falta una microSD montada.','A mounted microSD is required.'],
      NO_VIDEO:['Esperá a tener video estable para grabar.','Wait for stable video before recording.'],
      DENIED:['Confirmación vencida o inválida. Revisá la tarjeta de nuevo.','Confirmation invalid or expired. Review the card again.'],
      IDLE:['La operación ya terminó.','The operation has ended.'],
      PENDING:['Verificá en la C5 si terminó la operación.','Check the C5 to see whether the operation finished.'],
      FORMAT:['La tarjeta no se pudo formatear.','Unable to format this card.'],
      INVALID:['La placa no admite esa orden. Revisá el firmware.','Command unsupported. Check the firmware.'],
      failed:['No se pudo abrir el puerto de la pantalla.','Could not open the display port.'],
      saved:['Ajustes guardados en la microSD.','Settings saved to the microSD.'],
      held:['Canal fijo. Se pausó la búsqueda automática.','Channel held. Automatic scan is paused.'],
      formatted:['Tarjeta preparada en FAT32.','Card formatted as FAT32.'],
      wrongVideo:['Desconectá primero el receptor de video USB.','Disconnect the USB video receiver first.'],
    };
    return tr(...(words[code]||words.failed));
  }

  function paintGrid(){
    let count=0;
    for(const ch of channels){
      const b=cells[ch.index], row=ch.index>>3, bit=1<<(ch.index%8);
      const seen=!!(map?.seen[row]&bit), hit=!!(map?.hits[row]&bit);
      count+=Number(seen);
      const status=hit?'hit':seen?'seen':'empty';
      const active=state?.ch.id===ch.id;
      if(b.dataset.status!==status)b.dataset.status=status;
      if(b.getAttribute('aria-pressed')!==String(active))b.setAttribute('aria-pressed',String(active));
      const name=ch.id+' · '+ch.mhz+' MHz'+(hit?tr(' · Posible video',' · Possible video'):seen?tr(' · Revisado',' · Checked'):'');
      if(b.title!==name)b.title=b.ariaLabel=name;
    }
    return count;
  }

  function render(){
    const s=state, supported=!!navigator.serial?.requestPort;
    const closing=busy==='ERASE'||s?.busy;
    const locked=!s||!!busy||s.busy||s.rec||s.scan||s.test||!!challenge||s.page===4;
    const connected=!!s && !!link;
    const working=!!link&&!s;
    const recording=!!s?.rec;
    dialog.dataset.connected=String(connected);
    get('Connect').disabled=!!busy||!supported||!!closing;
    line('Connect',connected?tr('Desconectar','Disconnect'):working?tr('Cancelar','Cancel'):tr('Conectar por USB','Connect USB'));
    get('Close').ariaLabel=tr('Cerrar pantalla C5','Close C5 display');
    get('Close').disabled=!!closing;
    get('Message').dataset.kind=toast&& !['held','saved','formatted'].includes(toast)?'error':'normal';
    const text=!supported?tr('Usá Chrome de escritorio con Web Serial y un cable de datos.','Use desktop Chrome with Web Serial and a data cable.'):
      busy==='ERASE'?tr('Formateando. Dejá la placa conectada.','Formatting. Leave the board connected.'):
      toast&&!s?.busy&&!s?.rec&&!s?.scan&&!(toast==='held'&&s?.page)?message(toast):
      working?tr('Elegí la C5. Espero que se identifique la pantalla…','Select the C5. Waiting for the display to identify itself…'):
      !s?tr('Conectá la placa con pantalla. El video se ve en la C5.','Connect the display board. Video stays on its LCD.'):
      s.busy?tr('Guardando. No desconectes la placa.','Saving. Do not unplug the board.'):
      s.rec?tr('Grabando en 4:3. Esperá a que cierre el archivo antes de apagar.','Recording in 4:3. Let the file close before powering down.'):
      s.scan?tr('Tocá una casilla o Frenar para fijar el canal.','Tap a cell or Stop to hold the channel.'):
      s.page===2?tr('Sintonía manual. Mantené BOOT para fijar y salir.','Manual tuning. Hold BOOT to tune and exit.'):
      s.test?tr('Carta de prueba en la pantalla.','Test pattern on the display.'):
      dirty?tr('Cambios en vivo. Guardalos para el próximo encendido.','Live changes. Save them to use at next startup.'):
      tr('Los cambios se aplican en la C5 al instante.','Changes take effect immediately on the C5.');
    line('Message',text);
    const scanning=!!s?.scan;
    get('Grid').hidden=get('Legend').hidden=!scanning;
    get('Tuning').hidden=scanning;
    get('Pick').value=s?s.ch.id:'';
    get('Prev').ariaLabel=get('Prev').title=tr('Canal anterior','Previous channel');
    get('Next').ariaLabel=get('Next').title=tr('Canal siguiente','Next channel');
    get('Pick').ariaLabel=tr('Elegir canal','Select channel');
    for(const el of [get('Prev'),get('Next'),get('Pick')])el.disabled=locked;
    const count=scanning?paintGrid():0;
    line('Channel',s?.ch.id||'—');
    line('MHz',s?String(s.ch.mhz):'—');
    line('Status',!s?tr('Sin conectar','Disconnected'):s.scan?tr('Buscando','Scanning'):s.test?tr('Prueba','Test pattern'):
      s.sync?tr('Con video','Video locked'):tr('Sin señal','No signal'));
    line('Detail',s?.scan?count+' / 48':s?.sync&&!s.test?locale.fps(s.fps):!s?'5.8 GHz':s.auto?tr('Auto','Auto'):tr('Canal fijo','Fixed channel'));
    get('Grid').ariaLabel=tr('Canales de video','Video channels');
    for(const b of cells)b.disabled=locked&&!(s?.scan&&!s.busy&&!busy&&!s.rec&&!challenge);
    const value=s?.sync&&!s.test&&!s.scan?s.signal:-1;
    const meter=get('Strength'), lit=value<0?0:Math.ceil(value/10);
    meter.dataset.level=lit<4?'low':lit<7?'mid':'high';
    meter.ariaLabel=tr('Intensidad relativa del video','Relative video strength');
    if(value>=0)meter.setAttribute('aria-valuenow',String(value));
    else meter.removeAttribute('aria-valuenow');
    meter.setAttribute('aria-valuetext',value<0?tr('Sin medición','Unavailable'):value+tr(' de 100',' out of 100'));
    for(const [i,b] of lamps.entries())b.classList.toggle('lit',i<lit);
    line('Value',value<0?'—':String(value));
    get('Scan').disabled=!s||!!busy||s.busy||s.rec||s.test||!!challenge||s.page===4;
    get('Scan').dataset.scan=String(!!s?.scan);
    say(get('Scan').querySelector('span'),s?.scan?tr('Frenar en ','Hold ')+s.ch.id:tr('Buscar en 48 canales','Scan 48 channels'));
    for(const b of aspect){
      b.disabled=locked;
      b.setAttribute('aria-pressed',String(!!s&&Number(b.dataset.wide)===Number(s.wide&&!s.rec)));
    }
    for(const [i,el] of config.entries()){
      el.checked=!!s&&[!s.gray,s.meter,s.auto][i];
      el.disabled=locked;
    }
    get('Save').disabled=locked||!s.fs;
    line('Card',!s?'—':!s.sd?tr('Sin tarjeta','No card'):capacity(s)+' · '+(['', 'FAT12','FAT16','FAT32','exFAT'][s.fs]||tr('Sin montar','Not mounted')));
    get('Record').disabled=!s||!!busy||s.busy||!!challenge||(!recording&&(locked||!s.fs||!s.sync||s.page!==0));
    get('Record').setAttribute('aria-pressed',String(recording));
    say(get('Record').querySelector('span'),recording?tr('Parar','Stop')+' · '+duration(s.sec):tr('Grabar en la C5','Record on C5'));
    line('Clip',recording?file(s.file)+' · '+s.frames+tr(' cuadros',' frames'):
      clip?.verified?file(clip.file)+' · '+clip.frames+tr(' cuadros',' frames')+(clip.test?tr(' · Prueba',' · Test'):''):
      clip?tr('No se verificó el archivo.','File verification failed.'):
      tr('AVI · 224 × 168 sin indicadores','AVI · 224 × 168 without overlays'));
    get('FormatBox').hidden=!connected;
    get('Prepare').hidden=!!challenge;
    get('Prepare').disabled=!canPrepare(s)||!!busy;
    line('FormatInfo',!s?.canfmt?tr('Se requiere una tarjeta compatible de 1 a 32 GiB.','A compatible 1 to 32 GiB card is required.'):
      !canPrepare(s)?tr('Frená la búsqueda, cerrá el menú y apagá la fuente de video.','Stop scanning, close the menu and turn off the video source.'):
      tr('Se borrarán todos los archivos de la tarjeta. El formato será FAT32.','All files on the card will be erased. It will be formatted as FAT32.'));
    get('Erase').disabled=!challenge||!!busy||!canPrepare(s)||get('Phrase').value!==phrase();
  }

  function handle(e){
    if(e.kind==='state'){
      if(state&&(state.page!==e.s.page||state.ch.id!==e.s.ch.id||state.rec!==e.s.rec||
          state.scan!==e.s.scan||state.auto!==e.s.auto)&&['held','saved','formatted'].includes(toast))
        toast='';
      state=e.s;
      if(challenge&&(!canPrepare(state)||state.sd!==challenge.size))invalidate();
    }else if(e.kind==='map')map=e;
    else if(state&&e.kind==='step'){
      if(challenge)invalidate();
      toast='';
      state={...state,ch:e.ch,scan:true,sync:false,signal:-1};
    }
    else if(state&&e.kind==='end')state={...state,ch:e.ch,scan:false};
    else if(e.kind==='clip')clip=e;
    else return;
    render();
  }

  function reset(){
    state=link=map=clip=null;busy=toast='';dirty=false;
    invalidate();
    get('FormatBox').open=false;
  }
  async function disconnect(){
    const old=link;
    reset();
    if(old){
      busy='closing';render();
      await old.close();
      if(!link)busy='';
    }
    render();
  }
  async function connect(){
    if(link)return disconnect();
    if(videoInUse()){toast='wrongVideo';render();return;}
    const owner=new DisplayLink(e=>{if(link===owner)handle(e);},reason=>{
      if(link!==owner)return;
      reset();toast=reason;render();
    });
    link=owner;toast='';render();
    try{await owner.choose(navigator.serial);}
    catch(e){
      if(link!==owner)return;
      reset();
      if(e.name!=='NotFoundError'&&e.name!=='AbortError')toast=e.message==='busy'||e.name==='NetworkError'?'busy':'failed';
      render();
    }
  }

  async function run(body){
    if(!link||busy||!state)return;
    const owner=link, op=body.split(' ')[0];
    busy=op;toast='';render();
    try{
      const reply=await owner.send(body);
      if(link!==owner)return;
      if(op==='PREPARE'){
        if(!canPrepare(state)||reply.size!==state.sd)throw Error('DENIED');
        challenge=reply;
        get('Confirmation').hidden=false;
        line('Prompt',tr('Para borrar los ','To erase ')+capacity(state)+tr(', escribí BORRAR en 20 segundos.',', type ERASE within 20 seconds.'));
        expire=setTimeout(()=>{invalidate();toast='DENIED';render();},Math.max(0,reply.expires-performance.now()));
        get('Phrase').focus();
      }else if(op==='SAVE'){dirty=false;toast='saved';}
      else if(op==='SET')dirty=true;
      else if(op==='CANCEL'){dirty=true;toast='held';}
      else if(op==='ERASE'){clip=null;dirty=true;toast='formatted';}
      else if(op==='START')clip=null;
      else if(op==='SCAN')map=null;
    }catch(e){if(owner===link)toast=e.message;}
    finally{if(owner===link){busy='';render();}}
  }

  const change=patch=>state&&run(settingsCommand({...state,...patch}));
  for(let i=0;i<10;i++)lamps.push(get('Scale').appendChild(document.createElement('i')));
  // A manual choice should stay put even when there is no signal.
  const tune=ch=>change({ch,auto:false});
  const step=n=>state&&tune(channels[(state.ch.index+n+channels.length)%channels.length]);
  get('Prev').onclick=()=>step(-1);
  get('Next').onclick=()=>step(1);
  get('Pick').onchange=ev=>tune(channels[ev.target.selectedIndex]);
  for(const ch of channels){
    get('Pick').add(new Option(ch.id+' · '+ch.mhz+' MHz',ch.id));
    if(ch.index%8===0){
      const band=grid.appendChild(document.createElement('b'));
      band.textContent=bands[ch.index>>3];
      band.setAttribute('aria-hidden','true');
    }
    const b=document.createElement('button');
    b.type='button';
    b.textContent=String(ch.index%8+1);
    b.onclick=()=>state?.scan?run('CANCEL '+ch.id):tune(ch);
    b.dataset.channel=ch.id;
    cells.push(grid.appendChild(b));
  }
  for(const el of aspect)el.onclick=()=>change({wide:el.dataset.wide==='1'});
  get('Color').onchange=ev=>change({gray:!ev.target.checked});
  get('Meter').onchange=ev=>change({meter:ev.target.checked});
  get('Auto').onchange=ev=>change({auto:ev.target.checked});
  get('Save').onclick=()=>state&&run(settingsCommand(state,true));
  get('Record').onclick=()=>run(state?.rec?'STOP':'START');
  get('Scan').onclick=()=>run(state?.scan?'CANCEL '+state.ch.id:'SCAN');
  get('Prepare').onclick=()=>run('PREPARE');
  get('Phrase').oninput=render;
  get('Erase').onclick=()=>{
    if(!challenge||busy||!canPrepare(state)||get('Phrase').value!==phrase())return;
    const {token,expires,size}=challenge;
    invalidate();
    if(expires<=performance.now()||size!==state.sd){toast='DENIED';render();return;}
    run('ERASE '+token);
  };
  get('FormatBox').ontoggle=()=>{
    if(!get('FormatBox').open){invalidate();render();}
  };
  get('Connect').onclick=connect;
  get('Close').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy==='ERASE'||state?.busy)e.preventDefault();};
  dialog.onclose=()=>{disconnect();};
  window.addEventListener('pagehide',disconnect);
  function label(){open.ariaLabel=open.title=tr('Pantalla C5','C5 display');}
  label();
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  open.onclick=()=>{render();dialog.showModal();};
  if(new URL(location.href).searchParams.get('display')==='c5')open.click();
}
