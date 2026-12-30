// Presentation only. No device access or persistent format preference.
const $=id=>document.getElementById(id);
const set=(element,text)=>{ if (element.textContent!==text) element.textContent=text; };
const locked=()=>['start','starting','search','live','closing'].includes($('flightDeck')?.dataset.phase);
export const signalName=(mode,tr)=>mode==='samples'?'I/Q':tr('Fase ','Phase ')+(mode==='fine'?'32':'16');
export const signalHz=s=>s.rates.input==null?null:Math.round(s.rates.input*s.pic.height);
export const signalLoss=s=>(s.queue?.dropped || 0)+(s.queue?.damaged || 0);

export function setupSignals(tr,state,render,mobile) {
  const menu=$('lineMode');
  menu.onchange=()=>{
    const {s,recording}=state();
    if(!mobile && !locked() && !recording && !menu.disabled && !s?.file)
      s?.rx?.lines.choose(menu.value,performance.now());
    render();
  };
  return (s,visible,recording)=>{
    const lines=s?.rx?.lines;
    const file=!!s?.file;
    const signal=s?.pic.signal;
    const mode=file?signal:lines?.mode;
    const whole=!!signal && visible;
    const pending=lines?.pending;
    const on=!!(file && signal || !mobile && lines?.supported && (visible || lines.busy || lines.failed));
    $('lineChoices').hidden=!on;
    $('imageDrawer').toggleAttribute('data-lines',!!signal);
    for (const id of ['signalLabel','signalRate','dropLabel','signalDrops','lineNote']) $(id).hidden=!whole;
    for (const id of ['freshNote','completeLabel','completeRate','usbLabel','usbRate'])
      $(id).hidden=whole || !s?.rx || !visible;
    set($('resolutionLabel'),signal?tr('Cuadrícula','Display grid'):tr('Resolución','Resolution'));
    if (whole) {
      const hz=signalHz(s);
      const rate=hz===null?'—':String(hz);
      const dropped=String(signalLoss(s));
      set($('signalRate'),hz===null?'—':rate+' L/s');
      set($('signalDrops'),dropped);
      set($('lineHealth'),signalName(signal,tr)+' · '+rate+tr(' líneas/s',' lines/s')+
          ' · '+dropped+tr(' omitidas',' skipped'));
    }
    if (!on) return;
    $('lineHealth').hidden=!whole;
    $('lineSelect').hidden=file;
    const choice=pending?.goal || mode;
    if(menu.value!==choice) menu.value=choice;
    const busy=locked();
    menu.disabled=!!(file || recording || busy || !lines?.available);
    for(const option of menu.options)
      option.disabled=option.value!=='rows' && (!visible || !!s.rx?.profiles.failed);
    const hint=lines?.unsure ? tr('Falta confirmar el formato. Volvé a conectar la C5.',
      'Format unconfirmed. Reconnect the C5.') :
      pending ? tr('Esperando confirmación de la C5…','Waiting for the C5 to confirm…') :
      lines?.failed && mode==='rows' ? tr('La prueba no dio imagen. Seguís en filas.','No test picture. Using rows.') :
      busy ? tr('Detené el mando para cambiar el formato.','Stop controls to change format.') :
      recording ? tr('Terminá de grabar para cambiar el formato.','Stop recording to change format.') :
      mode==='rows' ? tr('La C5 entrega la imagen. Elegí Fase para reconstruirla en este equipo.',
        'The C5 sends the picture. Choose phase to reconstruct it on this computer.') :
      mode==='samples' ? tr('I/Q entrega las muestras de la señal para medir. Las líneas son de distintos momentos: dejá la escena quieta.',
        'I/Q delivers the signal samples for measurements. The lines come from different moments: keep the scene still.') :
      (mode==='coded' ? tr('16 niveles para seguir el movimiento. ','16 steps for motion. '):
        tr('32 niveles para distinguir mejor los grises. ','32 steps for finer gray levels. '))+
      tr('El visor combina campos. El color requiere NTSC.','The viewer combines fields. Color requires NTSC.');
    set($('lineHint'),hint);
  };
}
