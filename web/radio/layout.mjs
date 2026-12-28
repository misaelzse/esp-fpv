// Static trusted markup. Board messages are always written with textContent.
export function layout() {
  const icon = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m8 6-2-3m10 3 2-3M7 6h10q3 0 4 4l1 8q0 4-3 3l-4-4H9l-4 4q-3 1-3-3l1-8q1-4 4-4Z"/><circle cx="8" cy="12" r="1.8"/><circle cx="16" cy="12" r="1.8"/></svg>';
  function trigger(id, target) {
    const btn=document.createElement('button');
    btn.id=id;
    btn.setAttribute('aria-haspopup','dialog');
    btn.setAttribute('aria-controls','flightPanel');
    btn.innerHTML=icon+'<span>Radio</span>';
    target.append(btn);
    return btn;
  }
  const screen=document.getElementById('screen');
  const open=trigger('flightOpen', document.querySelector('.identity'));
  document.getElementById('preferences').before(open);
  const badge=trigger('flightBadge',screen);
  const panel=document.createElement('dialog');
  panel.id='flightPanel';
  panel.setAttribute('aria-labelledby','flightTitle');
  panel.innerHTML = `
    <div class="flightTop">
      <h2 id="flightTitle">Radio</h2>
      <span>ELRS · 250 Hz</span>
      <button class="icon" id="flightClose" autofocus><svg aria-hidden="true"><use href="#close"/></svg></button>
    </div>
    <div id="flightRoles" role="group">
      <button data-board="c6"><small data-alt="Listen · RX">Escuchar · RX</small>ESP32-C6</button>
      <button data-board="c3"><small data-alt="Control · TX">Mando · TX</small>ESP32-C3</button>
      <button data-board="esp8266"><small data-alt="Control · TX">Mando · TX</small>ESP8266</button>
    </div>
    <div id="flightFeedback">
      <p id="flightState" role="status"></p>
      <p id="flightHelp"></p>
    </div>
    <div id="flightData">
      <div id="flightReceiver">
        <div id="flightSwitches"></div>
        <div id="flightPhoto"><img alt="BETAFPV LiteRadio 3" draggable="false"><i id="rcLeft" hidden></i><i id="rcRight" hidden></i></div>
        <div id="flightChannels"></div>
      </div>
      <div id="flightReadings">
        <div id="flightMeters">
          <div><small data-alt="Quality">Calidad</small><b id="flightQuality">—</b><span id="flightRatio"></span></div>
          <div><small data-alt="Last mode">Últ. modo</small><b id="flightMode">—</b><span id="flightModeAge"></span></div>
          <div><small data-alt="Voltage">Voltaje</small><b id="flightPower">—</b><span id="flightBatAge"></span></div>
        </div>
        <div id="flightActivity">
          <div><span>LiteRadio</span><span>AIR65</span><small>8 s</small></div>
          <canvas width="700" height="82" id="flightHistory" aria-hidden="true"></canvas>
        </div>
        <p id="flightCount"></p>
      </div>
    </div>
    <div id="flightDrive" hidden>
      <div class="flightStick">
        <button id="flightLeft" disabled><i></i></button>
        <span data-alt="Yaw / Throttle">Giro / Gas</span><output id="flightLeftOut"></output>
      </div>
      <button id="flightHorizon" aria-pressed="false" disabled>Ángulo</button>
      <div class="flightStick">
        <button id="flightRight" disabled><i></i></button>
        <span data-alt="Roll / Pitch">Alabeo / Cabeceo</span><output id="flightRightOut"></output>
      </div>
    </div>
    <div id="flightPair" hidden>
      <label for="flightSecret" data-alt="ELRS binding phrase">Frase de enlace ELRS</label>
      <input type="password" id="flightSecret" autocomplete="off" aria-describedby="flightHelp" enterkeyhint="done" minlength="1" autocorrect="off" spellcheck="false" autocapitalize="off">
      <button id="flightSave" data-alt="Link">Enlazar</button>
    </div>
    <label id="flightSafety" hidden><input type="checkbox" id="flightSafe"><span data-alt="Bench only. Propellers removed, LiteRadio off, my AIR65 is secured.">Solo banco. Hélices retiradas, LiteRadio apagada y mi AIR65 sujeto.</span></label>
    <div id="flightActions">
      <button class="action primary" id="flightConnect"></button>
      <button class="action primary" id="flightStart" hidden disabled data-alt="Start disarmed">Iniciar desarmado</button>
      <button class="action" id="flightStop" hidden></button>
    </div>`;
  screen.append(panel);
  const image=panel.querySelector('img');
  const packed=document.getElementById('packedRadio');
  image.src=packed ? 'data:image/jpeg;base64,'+packed.content.textContent : 'radio/literadio-3.jpg';
  const switches=panel.querySelector('#flightSwitches');
  for (const name of ['SA','SB','SC','SD']) {
    const block=document.createElement('div');
    block.innerHTML='<b>'+name+'</b> <i>—</i><small>—</small>';
    switches.append(block);
  }
  const channels=panel.querySelector('#flightChannels');
  for (const [es,en] of [['Alabeo','Roll'],['Cabeceo','Pitch'],['Gas','Throttle'],['Giro','Yaw']]) {
    const block=document.createElement('div');
    block.innerHTML='<span data-alt="'+en+'">'+es+'</span><output>—</output><i><b></b></i>';
    channels.append(block);
  }
  const labels=Array.from(panel.querySelectorAll('[data-alt]'), el => [el,el.textContent,el.dataset.alt]);
  const translate=tr => {
    for (const [el,es,en] of labels) el.textContent=tr(es,en);
    panel.querySelector('#flightClose').ariaLabel=tr('Cerrar radio','Close radio');
    panel.querySelector('#flightRoles').ariaLabel=tr('Función de la placa','Board role');
    panel.querySelector('#flightLeft').ariaLabel=tr('Giro y gas. Usá las flechas.','Yaw and throttle. Use arrow keys.');
    panel.querySelector('#flightRight').ariaLabel=tr('Alabeo y cabeceo. Usá las flechas.','Roll and pitch. Use arrow keys.');
  };
  return {open,badge,panel,translate};
}

const norm = value => Math.min(1,Math.max(0,(value-988)/1024));
export function receiverView(panel) {
  const switches=Array.from(panel.querySelectorAll('#flightSwitches div'),el =>
    ({flag:el.querySelector('i'),value:el.querySelector('small')}));
  const channels=Array.from(panel.querySelectorAll('#flightChannels div'),el =>
    ({bar:el.querySelector('b'),value:el.querySelector('output')}));
  const marks=[panel.querySelector('#rcLeft'),panel.querySelector('#rcRight')];
  const plot=panel.querySelector('#flightHistory'), ctx=plot.getContext('2d');
  let last;
  return function paint(values, history, now) {
    if (last !== values) {
      last=values;
      switches.forEach(({flag,value},i) => {
        const v=values?.[4+i];
        value.textContent=v ? v+' µs' : '—';
        flag.textContent=!v ? '—' : v < 1244 ? '↓' : v > 1756 ? '↑' : '●';
      });
      channels.forEach(({bar,value},i) => {
        const v=values?.[i];
        value.textContent=v ? v+' µs' : '—';
        bar.style.width=(v ? norm(v)*100 : 0)+'%';
      });
      for (const [dot,cx,x,y] of [[marks[0],27.1,3,2],[marks[1],72.75,0,1]]) {
        dot.hidden=!values;
        if (!values) continue;
        dot.style.left=cx+(norm(values[x])-.5)*14+'%';
        dot.style.top=38-(norm(values[y])-.5)*23.5+'%';
      }
    }
    const {width:w,height:h}=plot;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#ffffff1c';
    for (let i=0;i<=8;i++) ctx.fillRect(Math.round(w*i/8),0,1,h);
    for (const {at,rc} of history) {
      if (now-at>=8000) continue;
      ctx.fillStyle=rc?'#ffc45a':'#91cafe';
      ctx.fillRect(Math.floor(w*(1-(now-at)/8000)),rc?6:46,rc?2:5,30);
    }
  };
}
