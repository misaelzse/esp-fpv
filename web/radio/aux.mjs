// Only the labels and the number of positions survive a USB session.
// A switch is a request. BX does not report what the aircraft did with it.
const key='esp-fpv.aux-labels.v1';
const $=id=>document.getElementById(id);
const title=i=>'AUX'+(i+3);
const serialise=items=>Array.from({length:6},(_,i)=>({
  name:typeof items?.[i]?.name==='string' ? items[i].name.trim().slice(0,16) : '',
  steps:items?.[i]?.steps===2 ? 2 : 3
}));
function saved() {
  try {return serialise(JSON.parse(localStorage.getItem(key)));}
  catch {return serialise();}
}

export function switchBank(deck,tx,tr) {
  const bank=document.createElement('section'),buttons=document.createElement('div');
  const toggle=document.createElement('button'),dialog=document.createElement('dialog');
  let labels=saved(),lastKey,lastPositions,open=false,lastSession;
  bank.id='auxBank';
  bank.hidden=true;
  bank.innerHTML='<header><b>AUX 3–8</b><small></small><button type="button" id="auxSetup"></button></header>';
  bank.append(buttons);
  buttons.className='auxGrid';
  const setup=bank.querySelector('button'),note=bank.querySelector('small');
  toggle.id='auxToggle';
  toggle.type='button';
  toggle.hidden=true;
  toggle.textContent='AUX';
  toggle.setAttribute('aria-controls',bank.id);
  $('benchFooter').insertBefore(toggle,$('benchLog'));
  $('benchSummary').prepend(bank);
  toggle.onclick=()=>{
    if(!open && deck.hasAttribute('data-more-stats')) $('benchDetails').click();
    open=!open;lastKey='';paint();
  };
  $('benchDetails').addEventListener('click',()=>{open=false;lastKey='';paint();});
  const position=i=>[tr('Baja','Low'),tr('Media','Middle'),tr('Alta','High')][i];

  // Assign names only while the radio is idle. No guessed mapping to beeper,
  // flip, or motor functions. The flight controller decides what each AUX does.
  dialog.id='auxNames';
  dialog.setAttribute('aria-labelledby','auxTitle');
  dialog.innerHTML='<form><h2 id="auxTitle"></h2><p></p><div></div><footer><button type="button"></button><button type="submit"></button></footer></form>';
  document.body.append(dialog);
  const form=dialog.firstElementChild,rows=form.querySelector('div');
  const cancel=form.querySelector('[type=button]'),save=form.querySelector('[type=submit]');
  cancel.onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    if(tx.active || tx.session!==lastSession || !tx.hasAux || tx.session.phase!=='ready') return dialog.close();
    labels=serialise(Array.from(rows.children,row=>({name:row.querySelector('input').value,steps:Number(row.querySelector('select').value)})));
    let stored=true;
    try {localStorage.setItem(key,JSON.stringify(labels));} catch {stored=false;}
    dialog.close();
    lastKey='';paint();
    if(!stored) note.textContent=tr('Solo en esta pestaña','This tab only');
  };
  setup.onclick=()=>{
    if(!tx.hasAux || lastSession!==tx.session) return;
    if(tx.active) {
      // A single change of the whole bank avoids six queued writes.
      tx.lowerAux();
      paint();
      return;
    }
    if(tx.session.phase!=='ready' || dialog.open) return;
    $('auxTitle').textContent=tr('Interruptores auxiliares','Auxiliary switches');
    form.querySelector('p').textContent=tr(
      'Los nombres quedan en este navegador. Revisá en Betaflight qué hace cada canal. Todos empiezan en baja.',
      'Names are saved in this browser. Check each assignment in Betaflight. Each switch starts low.');
    rows.replaceChildren();
    labels.forEach(({name,steps},i)=>{
      const row=document.createElement('div');
      row.innerHTML='<label></label><input type="text" maxlength="16" autocomplete="off" spellcheck="false"><select></select>';
      const [label,input,select]=row.children;
      label.textContent=title(i);
      input.id=label.htmlFor='auxName'+i;
      input.placeholder=tr('Nombre opcional','Optional name');
      input.value=name;
      select.ariaLabel=title(i)+' · '+tr('Posiciones','Positions');
      for(const n of [2,3])select.add(new Option(n+tr(' posiciones',' positions'),String(n)));
      select.value=String(steps);
      rows.append(row);
    });
    cancel.textContent=tr('Cancelar','Cancel');
    save.textContent=tr('Guardar','Save');
    dialog.showModal();
  };
  function build(live,editable) {
    const heading=tr('Interruptores auxiliares','Auxiliary switches');
    bank.ariaLabel=heading;
    setup.textContent=editable ? tr('Editar','Edit') : tr('Todo bajo','All low');
    setup.disabled=!editable && !live;
    note.textContent=editable ? tr('Sin transmitir','Radio off') : tr('Posición pedida','Requested');
    buttons.replaceChildren();
    labels.forEach(({name,steps},i)=>{
      const box=document.createElement('div'),caption=document.createElement('span');
      const label=name?title(i)+' · '+name:title(i);
      box.setAttribute('role','group');box.ariaLabel=label;
      caption.title=label;
      caption.textContent=name?(i+3)+' · '+name:title(i);
      box.append(caption);
      for(const n of steps===2?[0,2]:[0,1,2]){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.level=n;
        button.textContent=position(n).slice(0,1);
        button.ariaLabel=button.title=label+' · '+position(n);
        button.disabled=!live;
        const session=lastSession;
        button.onclick=()=>{
          if(!live || session!==tx.session) return;
          if(tx.setAux(i,n)) paint();
        };
        box.append(button);
      }
      buttons.append(box);
    });
    lastPositions=null;
  }

  function paint() {
    const s=tx.session,visible=tx.hasAux && deck.hasAttribute('data-console');
    if(!visible) open=false;
    if(lastSession!==s) {open=false;lastSession=s;lastKey='';}
    const live=visible && tx.active && s.phase==='live';
    const editable=visible && !tx.active && s.phase==='ready';
    const wide=document.body.hasAttribute('data-side') && !document.body.hasAttribute('data-history');
    const user=tr('es','en');
    const next=[visible,live,editable,wide,open,user].join('-');
    if(lastKey!==next){
      lastKey=next;
      if(!editable && dialog.open) dialog.close();
      toggle.hidden=!visible || wide;
      toggle.setAttribute('aria-expanded',String(visible && !wide && open));
      bank.hidden=!visible || !(wide || open);
      deck.toggleAttribute('data-switches',visible);
      deck.toggleAttribute('data-switch-panel',visible && open && !wide);
      if(!visible || wide || !open) bank.querySelector('header').append(setup);
      if(!visible) {buttons.replaceChildren();return;}
      if(wide) $('benchDials').before(bank);
      else {
        $('benchSummary').prepend(bank);
        if(open) toggle.before(setup);
      }
      build(live,editable);
    }
    if(!visible) return;
    const positions=s.switches.join('');
    if(positions===lastPositions) return;
    lastPositions=positions;
    const raised=s.switches.filter(Boolean).length;
    toggle.toggleAttribute('data-raised',raised>0);
    toggle.ariaLabel=bank.ariaLabel+(raised?tr(' · Fuera de baja, ',' · Above low, ')+raised:'');
    Array.from(buttons.children).forEach((box,i)=>{
      for(const button of box.querySelectorAll('button'))
        button.setAttribute('aria-pressed',String(+button.dataset.level===s.switches[i]));
    });
  }
  return paint;
}
