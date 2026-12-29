// Static trusted markup. Board messages are always written with textContent.
// Stick and switch positions share the drawing's coordinate system at any panel size.
export function radioDrawing() {
  const stick=(id,x)=>`
    <g transform="translate(${x} 155)">
      <circle r="78" fill="#9aa6b0"/>
      <circle r="74" fill="#293547" stroke="#fff" stroke-width="2"/>
      <circle r="68" fill="#101b29" stroke="#708094" stroke-width="4" stroke-dasharray="1.5 7.4"/>
      <rect x="-57" y="-57" width="114" height="114" rx="18" fill="url(#rcCup)" stroke="#526174" stroke-width="2"/>
      <path d="M-50 0H50M0-50V50" stroke="#65788a" stroke-width="1.5"/>
      <path d="M-36 -4v8M-18 -4v8M18 -4v8M36 -4v8M-4 -36h8M-4 -18h8M-4 18h8M-4 36h8" stroke="#91a3b6" stroke-width="2"/>
      <g id="${id}" visibility="hidden">
        <circle r="21" fill="#ffb138" fill-opacity=".2"/>
        <circle r="15" fill="#091623" stroke="#ffb33d" stroke-width="3"/>
        <circle r="9" fill="#ffc45a" stroke="#fff" stroke-width="2"/>
      </g>
    </g>`;
  const toggle=(name,x)=>`
    <g transform="translate(${x} 50)">
      <text y="-27" text-anchor="middle" font-size="22" font-weight="700" fill="#dee7f2">${name}</text>
      <rect x="-16" y="-21" width="32" height="44" rx="13" fill="#a5b5c2"/>
      <rect x="-10" y="-18" width="20" height="38" rx="10" fill="#162332"/>
      <rect data-toggle="${name}" x="-12" y="-5" width="24" height="12" rx="5"
        fill="#ffc45a" stroke="#553619" stroke-width="1.5" visibility="hidden"/>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 300" fill="none"
    stroke-linejoin="round" stroke-linecap="round" font-family="sans-serif" aria-hidden="true">
    <defs>
      <linearGradient id="rcBody" x2="0" y2="1">
        <stop stop-color="#f6f9fd"/><stop offset=".6" stop-color="#dce4eb"/><stop offset="1" stop-color="#aebbc7"/>
      </linearGradient>
      <radialGradient id="rcCup">
        <stop stop-color="#293a4d"/><stop offset="1" stop-color="#101925"/>
      </radialGradient>
    </defs>
    <path fill="#3d4b5b" d="M48 140Q12 166 13 249Q12 291 47 296H80L116 231H404L440 296H473Q508 291 507 249Q508 166 472 140Z"/>
    <path fill="url(#rcBody)" stroke="#d8e1eb" stroke-width="2"
      d="M87 58H184L215 70H305L336 58H433Q473 58 485 119L503 237Q508 290 462 290Q437 290 415 265L390 239H130L105 265Q83 290 58 290Q12 290 17 237L35 119Q47 58 87 58Z"/>
    <path d="M251 69V24Q260 16 269 24V69" fill="#98a7b4"/>
    <path d="M219 90H301L291 111H229Z" fill="#9aa9b8"/>
    <circle cx="260" cy="152" r="24" fill="#101b29" stroke="#9aa9b8" stroke-width="3"/>
    <path d="M260 139v12m-8-8a12 12 0 1 0 16 0" stroke="#becbd8" stroke-width="4"/>
    <path d="M242 201h36m-32 8h28m-23 8h18" stroke="#8594a2" stroke-width="4"/>
    ${stick('rcLeft',130)}${stick('rcRight',390)}
    ${toggle('SA',90)}${toggle('SB',181)}${toggle('SC',339)}${toggle('SD',430)}
  </svg>`;
}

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
    <button id="flightWithVideo" type="button" hidden data-alt="Open Controls with video">Abrir Controles con video</button>
    <div id="flightRoles" role="group">
      <button data-board="c3"><small data-alt="Control · TX">Mando · TX</small>ESP32-C3</button>
      <button data-board="c6"><small data-alt="Listen · RX">Escuchar · RX</small>ESP32-C6</button>
      <button data-board="esp8266"><small data-alt="Control · TX">Mando · TX</small>ESP8266</button>
    </div>
    <div id="flightFeedback">
      <p id="flightState" role="status"></p>
      <p id="flightHelp"></p>
    </div>
    <div id="flightData">
      <div id="flightReceiver">
        <div id="flightSwitches"></div>
        <div id="flightPhoto">${radioDrawing()}</div>
        <div id="flightChannels"></div>
      </div>
      <div id="flightReadings">
        <div id="flightMeters">
          <div><small data-alt="Quality">Calidad</small><b id="flightQuality">—</b><span id="flightRatio"></span></div>
          <div><small data-alt="Last mode">Últ. modo</small><b id="flightMode">—</b><span id="flightModeAge"></span></div>
          <div><small data-alt="Voltage">Voltaje</small><b id="flightPower">—</b><span id="flightBatAge"></span></div>
        </div>
        <div id="flightActivity">
          <div><span>Radio</span><span data-alt="Drone">Dron</span><small>8 s</small></div>
          <canvas width="700" height="82" id="flightHistory" aria-hidden="true"></canvas>
        </div>
        <p id="flightCount"></p>
      </div>
    </div>
    <p id="flightHeat"><span data-alt="Point a fan at the drone. Keep the video antenna attached.">Apuntá un ventilador al dron. Dejá la antena de video conectada.</span> <span data-alt="Stop if the drone gets hot.">Detené la prueba si se calienta.</span></p>
    <div id="flightPair" hidden>
      <label for="flightSecret" data-alt="ELRS binding phrase">Frase de enlace ELRS</label>
      <input type="password" id="flightSecret" autocomplete="off" aria-describedby="flightHelp" enterkeyhint="done" minlength="1" autocorrect="off" spellcheck="false" autocapitalize="off">
      <button id="flightSave" data-alt="Link">Enlazar</button>
    </div>
    <label id="flightSafety" hidden><input type="checkbox" id="flightSafe" aria-describedby="flightHeat"><span data-alt="Bench only. Propellers off, drone secured, its own remote control turned off.">Solo banco. Hélices retiradas, dron sujeto y su control remoto apagado.</span></label>
    <div id="flightActions">
      <button class="action primary" id="flightConnect"></button>
      <button class="action" id="flightChoose" hidden data-alt="Choose another board">Elegir otra placa</button>
      <button class="action primary" id="flightStart" hidden disabled data-alt="Start disarmed">Iniciar desarmado</button>
      <button class="action" id="flightStop" hidden></button>
    </div>`;
  screen.append(panel);
  const deck=document.createElement('section');
  deck.id='flightDeck';
  deck.hidden=true;
  deck.setAttribute('aria-labelledby','flightState');
  deck.innerHTML=`
    <header id="flightStrip">
      <div id="flightTelemetry"></div>
      <div id="flightSignal" aria-hidden="true"></div>
      <b class="flightLock" data-alt="Disarmed">Desarmado</b>
    </header>
    <svg id="flightAttitude" hidden viewBox="-100 -60 200 120" aria-hidden="true">
      <g id="flightTilt"><path d="M-64 0h40M24 0h40M-24 0v5M24 0v5M-14 -20h28M-14 20h28"/></g>
      <path d="M-12 0h8l4 5 4-5h8"/>
    </svg>
    <div id="flightTools">
      <button type="button" aria-expanded="false" id="flightMore" aria-controls="flightMenu" aria-label="Video">•••</button>
      <div id="flightMenu" hidden></div>
    </div>
    <div id="flightDrive" hidden>
      <div class="flightStick">
        <button id="flightLeft" disabled><i></i>
          <kbd data-key="KeyW">W</kbd><kbd data-key="KeyS">S</kbd>
          <kbd data-key="KeyA">A</kbd><kbd data-key="KeyD">D</kbd>
        </button>
        <span data-alt="Yaw / Throttle">Giro / Gas</span><output id="flightLeftOut"></output>
      </div>
      <div id="flightCenter">
        <output id="flightTiltValue" hidden></output>
        <div id="flightMessage"></div>
        <div id="flightButtons">
          <div class="flightModeChoice" id="flightModes" role="group" aria-keyshortcuts="M">
            <button id="flightAngle" aria-pressed="true" aria-describedby="flightConfirm" hidden disabled>Ángulo</button>
            <button id="flightHorizon" aria-pressed="false" aria-describedby="flightConfirm" aria-keyshortcuts="M" disabled>Ángulo</button>
            <button id="flightAir" aria-pressed="false" aria-describedby="flightConfirm" hidden disabled>Air</button>
            <button id="flightShoulders" hidden aria-disabled="true">L&amp;R</button>
            <small id="flightConfirm" role="status"></small>
          </div>
          <div id="armSlot"></div>
          <button id="flightNeutral" aria-keyshortcuts="Space"><span data-alt="Neutral">Reposo</span><kbd data-alt="Space">Espacio</kbd></button>
        </div>
        <div id="flightMethods" role="group">
          <button data-method="keys" data-alt="Keyboard">Teclado</button>
          <button data-method="pad" data-alt="Radio">Radio</button>
          <button data-method="touch" data-alt="Touch">Táctil</button>
        </div>
      </div>
      <div class="flightStick">
        <button id="flightRight" disabled><i></i>
          <kbd data-key="ArrowUp">↑</kbd><kbd data-key="ArrowDown">↓</kbd>
          <kbd data-key="ArrowLeft">←</kbd><kbd data-key="ArrowRight">→</kbd>
        </button>
        <span data-alt="Roll / Pitch">Alabeo / Cabeceo</span><output id="flightRightOut"></output>
      </div>
    </div>`;
  screen.append(deck);
  const tabs=document.createElement('nav');
  tabs.id='flightTabs';
  tabs.innerHTML='<button id="flightVideo" aria-pressed="true">Video</button><button id="flightTab" aria-pressed="false" data-alt="Controls">Controles</button>';
  open.before(tabs);
  deck.insertAdjacentHTML('afterbegin',`
    <header id="benchHeader">
      <b class="benchBrand"><svg aria-hidden="true"><use href="#fpv-mark"/></svg>esp-fpv</b>
      <div id="benchSwitch"></div>
      <div id="benchLinks">
        <button id="benchVideoLink"><span></span><small></small></button>
        <button id="benchPilot"><span></span><small id="benchSource"></small></button>
        <div id="benchDrone"><span data-alt="Drone">Dron</span><small></small></div>
      </div>
      <div id="benchCapture">
        <button id="benchTune" hidden><svg aria-hidden="true"><use href="#radio"/></svg><span></span><small></small></button>
        <div id="benchSizes" role="group" hidden>
          <button type="button" data-size="fast"><span data-alt="Fast">Rápido</span><b>160</b></button>
          <button type="button" data-size="normal"><span data-alt="Detail">Detalle</span><b>240</b></button>
          <button type="button" data-size="sharp"><span data-alt="Sharp">Nítido</span><b>320</b></button>
          <small id="benchReduced" role="status" hidden></small>
        </div>
        <button id="benchScan" hidden><svg aria-hidden="true"><use href="#scanIcon"/></svg><span data-alt="Scan">Buscar</span></button>
        <button id="benchSnap" hidden><svg aria-hidden="true"><use href="#camera"/></svg></button>
        <button id="benchRecord" hidden><i></i><span></span></button>
        <button id="benchSettings"><svg aria-hidden="true"><use href="#gear"/></svg></button>
        <button id="benchLanguage"></button>
      </div>
      <time id="benchClock">00:00</time>
      <time id="benchTime"></time><div id="benchEnd"></div>
      <div id="benchPortMenu" role="group" hidden>
        <button id="benchPortEnd" data-alt="Disconnect">Desconectar</button>
        <button id="benchPortChoose" data-alt="Choose another">Elegir otra</button>
      </div>
    </header>
    <section id="benchVideo">
      <div id="benchBlank">
        <h2 data-alt="No video signal">Sin señal de video</h2>
        <div id="benchSources">
          <div>
            <button id="benchConnect"><strong>Video</strong><span></span><small></small></button>
            <button id="benchChoose" hidden></button>
          </div>
          <div id="benchRadioCard">
            <button id="benchRadioOff" hidden><strong>Control</strong><span></span><small></small></button>
          </div>
        </div>
        <p id="benchAdvice" role="status"></p>
      </div>
      <section id="benchHistory" hidden></section>
    </section>
    <section id="benchDock">
      <div id="benchSummary">
        <div id="benchSensors">
          <article id="flightStats" aria-labelledby="flightStatsTitle">
            <h3 id="flightStatsTitle"><span data-alt="Flight">Vuelo</span><time id="benchElapsed" hidden></time></h3>
            <div class="statRow flightMode">
              <b id="benchMode">—</b>
              <div id="benchArm"><small id="benchStatus" role="status">—</small></div>
            </div>
            <div class="statRow flightBattery">
              <span data-alt="Battery">Batería</span>
              <b id="benchVoltage">—</b>
              <span id="benchCell"></span>
            </div>
            <div class="statDetail" id="benchBattery">
              <div id="benchBatteryBar" hidden><i></i></div><small id="benchCharge"></small>
            </div>
            <div class="statDetail" id="benchPower">
              <span data-alt="Draw">Consumo</span><b id="benchAmps">—</b><small id="benchWatts"></small>
            </div>
            <div class="statDetail" id="benchAngles">
              <span data-alt="Roll · Pitch · Yaw">Alabeo · Cabeceo · Giro</span><small id="benchAttitude">—</small>
            </div>
            <div class="statDetail" id="benchGas">
              <span data-alt="Throttle">Gas</span><b id="benchThrottle">—</b>
            </div>
            <div id="benchHeat" class="statDetail" hidden>
              <span data-alt="Flight controller">Controladora</span><small id="benchBoardTemp"></small>
            </div>
          </article>
          <article id="dataStats" aria-labelledby="dataStatsTitle">
            <h3 id="dataStatsTitle"><span data-alt="Data">Datos</span><small id="benchAck"></small></h3>
            <div class="statRow" id="controlStrength">
              <span data-alt="Control">Control</span>
              <i class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></i>
              <b id="benchQuality">—</b>
            </div>
            <div class="statDetail" id="benchRadioStats">
              <small id="benchRssi">—</small><small id="benchSnr"></small><small id="benchAerial"></small>
            </div>
            <div class="statDetail"><span data-alt="Drone replies">Respuestas del dron</span><small id="benchReplies">—</small></div>
            <div class="statRow" id="pictureStrength">
              <span>Video</span>
              <i class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></i>
              <strong id="benchVideoLevel">—</strong>
            </div>
            <div class="statDetail" id="benchChannelRow">
              <small id="benchChannel">—</small><small id="benchOffset"></small>
            </div>
            <div class="statDetail" id="benchVideoRates">
              <small id="benchResolution">—</small><small id="benchFps"></small><small id="benchSpeed"></small>
            </div>
            <div class="statDetail" id="benchReports">
              <small id="benchDrops"></small><small id="benchC5Temp" hidden></small>
            </div>
          </article>
        </div>
        <div id="benchFooter">
          <button type="button" id="benchDetails" aria-controls="benchSensors" aria-expanded="false"></button>
          <small id="benchWindow"></small>
          <button id="benchLog" aria-controls="benchHistory" aria-expanded="false">
            <svg aria-hidden="true"><use href="#pulse"/></svg><span data-alt="Telemetry">Telemetría</span>
          </button>
        </div>
      </div>
      <div id="benchOffline"><span id="benchEvent"></span><span id="benchGuard"></span><span id="benchInstructions"><strong></strong><span></span><span></span></span><span id="benchAux"></span></div>
      <div id="benchReadout"><section id="benchBoard">
        <section id="benchRecovery" hidden>
          <strong id="benchWhy" role="status"></strong>
          <div id="benchRetry"></div>
          <button id="benchCopy"></button>
          <p id="benchNext"></p>
        </section>
      </section></div>
    </section>`);
  const drive=deck.querySelector('#flightDrive'), center=deck.querySelector('#flightCenter');
  deck.querySelector('#benchReadout').prepend(drive);
  drive.insertAdjacentHTML('beforeend',dialMarkup());
  const buttons=deck.querySelector('#flightButtons');
  buttons.before(deck.querySelector('#armSlot'));
  buttons.before(deck.querySelector('#flightMethods'));
  center.prepend(deck.querySelector('#benchBoard'));
  center.insertAdjacentHTML('beforeend','<p id="benchHint" role="status" hidden></p>');
  const keys=[['yaw','Giro','Yaw'],['throttle','Gas','Throttle'],['roll','Alabeo','Roll'],['pitch','Cabeceo','Pitch']];
  for (const [i,pad] of [...drive.querySelectorAll('.flightStick')].entries()) {
    const axes=document.createElement('div');
    axes.className='benchAxes';
    for (const [key,es,en] of keys.slice(i*2,i*2+2)) {
      const meter=document.createElement('div');
      meter.innerHTML='<span data-alt="'+en+'">'+es+'</span><output id="bench-'+key+'"></output><small>µs</small><div class="meter"><b></b></div>';
      axes.append(meter);
    }
    const button=pad.querySelector('button');
    const ticks=Array.from({length:9},(_,i)=>{
      const p=12+i*9.5,d=i%2?1.25:2.4;
      return 'M'+p+' '+(50-d)+'v'+d*2+'M'+(50-d)+' '+p+'h'+d*2;
    }).join('');
    button.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 100 100" aria-hidden="true">
      <path d="M12 19V12H19M81 12H88V19M88 81V88H81M19 88H12V81"/>
      <path d="M12 50h76M50 12v76"/><path d="`+ticks+`"/>
    </svg>`);
    pad.append(axes);
  }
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
  const labels=Array.from(screen.querySelectorAll('#flightPanel [data-alt],#flightDeck [data-alt],#flightTabs [data-alt]'), el => [el,el.textContent,el.dataset.alt]);
  const translate=tr => {
    for (const [el,es,en] of labels) el.textContent=tr(es,en);
    panel.querySelector('#flightClose').ariaLabel=tr('Cerrar radio','Close radio');
    panel.querySelector('#flightRoles').ariaLabel=tr('Función de la placa','Board role');
    deck.querySelector('#flightMethods').ariaLabel=tr('Entrada de mando','Control input');
    deck.querySelector('#flightMore').ariaLabel=tr('Opciones de video','Video options');
    deck.querySelector('#flightLeft').ariaLabel=tr('Giro y gas. Usá A, D, W y S.','Yaw and throttle. Use A, D, W and S.');
    deck.querySelector('#flightRight').ariaLabel=tr('Alabeo y cabeceo. Usá las flechas.','Roll and pitch. Use arrow keys.');
  };
  return {open,badge,panel,deck,tabs,translate};
}

const norm = value => Math.min(1,Math.max(0,(value-988)/1024));
export function receiverView(panel) {
  const switches=Array.from(panel.querySelectorAll('#flightSwitches div'),el =>
    ({flag:el.querySelector('i'),value:el.querySelector('small')}));
  const channels=Array.from(panel.querySelectorAll('#flightChannels div'),el =>
    ({bar:el.querySelector('b'),value:el.querySelector('output')}));
  const toggles=panel.querySelectorAll('[data-toggle]');
  const sticks=[[panel.querySelector('#rcLeft'),3,2],[panel.querySelector('#rcRight'),0,1]];
  const plot=panel.querySelector('#flightHistory'), ctx=plot.getContext('2d');
  let last;
  return function paint(values, history, now) {
    if (last !== values) {
      last=values;
      switches.forEach(({flag,value},i) => {
        const v=values?.[4+i];
        value.textContent=v ? v+' µs' : '—';
        const position=v < 1244 ? 1 : v > 1756 ? -1 : 0;
        flag.textContent=!v ? '—' : position===1 ? '↓' : position===-1 ? '↑' : '●';
        toggles[i].setAttribute('visibility',v ? 'visible' : 'hidden');
        if (v) toggles[i].setAttribute('transform','translate(0 '+position*11+')');
      });
      channels.forEach(({bar,value},i) => {
        const v=values?.[i];
        value.textContent=v ? v+' µs' : '—';
        bar.style.width=(v ? norm(v)*100 : 0)+'%';
      });
      for (const [dot,x,y] of sticks) {
        const hasAxes=values?.[x] && values[y];
        dot.setAttribute('visibility',hasAxes ? 'visible' : 'hidden');
        if (!hasAxes) continue;
        const dx=(norm(values[x])-.5)*80, dy=(.5-norm(values[y]))*80;
        dot.setAttribute('transform','translate('+dx+' '+dy+')');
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

// Each scale is static. Only transforms and text nodes change with telemetry.
function dialMarkup() {
  const ticks=(n,arc,step,first=0)=>Array.from({length:n+1},(_,i)=>
    '<path transform="rotate('+(first+arc*i/n)+')" d="M0 -41v'+(i%step?3:7)+'"/>').join('');
  const horizon=`<g class="reference">${ticks(12,180,2,-90)}</g>
    <circle r="34" class="rim"/>
    <g clip-path="url(#levelWindow)">
      <g class="moving">
        <path d="M-36 0H36" class="needle"/>
        <path d="M-11 -24H11M-7 -12H7M-7 12H7M-11 24H11" class="reference"/>
      </g>
    </g>
    <path class="sight" d="M-23 0H-9L-6 4L0 0L6 4L9 0H23"/>
    <path class="moving" d="M-3 -32L0 -37L3 -32Z" fill="currentColor"/>`;
  const heading=`<g class="moving card"><g class="reference">${ticks(36,360,3)}</g>
    <text y="-23">0</text><text x="26" y="3">90</text><text y="29">180</text><text x="-26" y="3">270</text></g>
    <path class="pointer" d="M-4 -41H4L0 -34Z"/>`;
  return '<div id="benchDials" role="group">'+['Level','Bearing'].map(id=>
    '<figure class="instrument" id="dial'+id+'">'+
    '<svg viewBox="-46 -46 92 92" aria-hidden="true">'+
      (id==='Level'?'<defs><clipPath id="levelWindow"><circle r="33.5"/></clipPath></defs>':'')+
      '<circle r="44" class="case"/>'+(id==='Level'?horizon:heading)+
    '</svg><output aria-live="off"></output><small></small><figcaption></figcaption></figure>').join('')+'</div>';
}
