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
          <div><span>LiteRadio</span><span>AIR65</span><small>8 s</small></div>
          <canvas width="700" height="82" id="flightHistory" aria-hidden="true"></canvas>
        </div>
        <p id="flightCount"></p>
      </div>
    </div>
    <p id="flightHeat" data-alt="Use a fan on the bench. Disconnect the battery if the drone gets hot.">Usá un ventilador en el banco. Si el dron se calienta, desconectá la batería.</p>
    <div id="flightPair" hidden>
      <label for="flightSecret" data-alt="ELRS binding phrase">Frase de enlace ELRS</label>
      <input type="password" id="flightSecret" autocomplete="off" aria-describedby="flightHelp" enterkeyhint="done" minlength="1" autocorrect="off" spellcheck="false" autocapitalize="off">
      <button id="flightSave" data-alt="Link">Enlazar</button>
    </div>
    <label id="flightSafety" hidden><input type="checkbox" id="flightSafe"><span data-alt="Bench only. Propellers removed, LiteRadio off, my AIR65 is secured.">Solo banco. Hélices retiradas, LiteRadio apagada y mi AIR65 sujeto.</span></label>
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
          <div class="flightModeChoice">
            <button id="flightHorizon" aria-pressed="false" aria-describedby="flightConfirm" aria-keyshortcuts="M" disabled>Ángulo</button>
            <small id="flightConfirm" role="status"></small>
          </div>
          <div id="armSlot"></div>
          <button id="flightNeutral" aria-keyshortcuts="Space"><span data-alt="Neutral">Reposo</span><kbd data-alt="Space">Espacio</kbd></button>
        </div>
        <div id="flightMethods" role="group">
          <button data-method="keys" data-alt="Keyboard">Teclado</button>
          <button data-method="pad" data-alt="LiteRadio via USB">LiteRadio por USB</button>
          <button data-method="touch" data-alt="Mouse or touch">Mouse o dedos</button>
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
      <b class="benchBrand">esp-fpv</b>
      <div id="benchSwitch"></div>
      <div id="benchEnd"><button id="benchRadio" data-alt="Board ↓">Placa ↓</button></div>
    </header>
    <div id="benchHeading">
      <div><span id="benchSource"></span><h2 data-alt="Control bench">Prueba de mandos</h2></div>
      <span id="benchGuard" data-alt="Disarmed · Bench only">Desarmado · Solo banco</span>
    </div>
    <div id="benchSensors" hidden>
      <section><h3 data-alt="Battery">Batería</h3><b id="benchPower"></b><small id="benchCharge"></small></section>
      <section><h3 data-alt="Radio link">Enlace de radio</h3><b id="benchQuality"></b><small id="benchRssi"></small></section>
      <section><h3 data-alt="Flight controller">Controladora</h3><b id="benchMode"></b><small id="benchStatus" role="status"></small></section>
      <section><h3 data-alt="Aircraft attitude">Postura del dron</h3><b id="benchAttitude"></b><small data-alt="Roll · pitch · yaw">Alabeo · cabeceo · giro</small></section>
    </div>
    <div id="benchReadout">
      <section id="benchChannels">
        <h3 data-alt="RC channels">Canales RC</h3>
        <div id="benchValues"></div>
        <p id="benchAux"></p>
      </section>
      <section id="benchBoard"></section>
    </div>`);
  deck.querySelector('#flightDrive').after(deck.querySelector('#benchSensors'),deck.querySelector('#benchReadout'));
  deck.querySelector('#flightDrive').insertAdjacentHTML('afterbegin',`
    <figure id="benchFigure">
      <b id="benchTarget"></b><canvas id="benchModel" aria-hidden="true"></canvas>
      <figcaption id="benchPose"></figcaption>
    </figure>`);
  for(const [key,es,en] of [['roll','Alabeo','Roll'],['pitch','Cabeceo','Pitch'],['yaw','Giro','Yaw'],['throttle','Gas','Throttle']]) {
    const row=document.createElement('div');
    row.innerHTML='<span data-alt="'+en+'">'+es+'</span><i><b></b></i><output id="bench-'+key+'"></output>';
    deck.querySelector('#benchValues').append(row);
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

// Project the four-duct model from the original bench-screen/render.js (GPL-3.0).
// The caller distinguishes fresh aircraft angles from a preview of the sticks.
const TAU = 2 * Math.PI
const rad = Math.PI / 180
const ring = Array.from({length: 52}, (_, i) => [Math.cos(TAU*i/52), Math.sin(TAU*i/52)])
const hubs = [[-38, 38], [38, 38], [-38, -38], [38, -38]]

function transform({roll, pitch, yaw}) {
  const cr = Math.cos(roll*rad), sr = Math.sin(roll*rad)
  const cp = Math.cos(pitch*rad), sp = Math.sin(pitch*rad)
  const cy = Math.cos(yaw*rad), sy = Math.sin(yaw*rad)
  return (x, y, z) => {
    const a = x*cr + z*sr, b = z*cr - x*sr
    const c = y*cp + b*sp, h = b*cp - y*sp
    const right = a*cy + c*sy, far = c*cy - a*sy
    const depth = h*.8 - far*.6
    const scale = 460 / (460 - depth)
    return [right*scale, -(h*.6 + far*.8)*scale, depth]
  }
}

export function drawModel(canvas, state) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5)
  const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio)
  if (!w || !h) return
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx.resetTransform()
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, w, h)
  const size = Math.min(w/230, h/174)
  ctx.setTransform(size, 0, 0, size, w/2, h/2+size*2)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const point = transform(state)
  const circle = (x, y, z, r) => ring.map(([a,b]) => point(x+r*a,y+r*b,z))
  function path(vertices, loop = true) {
    ctx.moveTo(vertices[0][0], vertices[0][1])
    for (let i = 1; i < vertices.length; i++) ctx.lineTo(vertices[i][0], vertices[i][1])
    if (loop) ctx.closePath()
  }
  function paint(shape, fill, stroke, width = 1, cutout) {
    ctx.beginPath()
    path(shape, !!fill)
    if (cutout) path(cutout)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill('evenodd')
    }
    if (stroke) {
      ctx.lineWidth = width
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
  }
  const line = (start, finish, color, width) => paint([start,finish], null, color, width)
  function sheen(center, radius, colors) {
    const [x,y] = center
    const g = ctx.createLinearGradient(x-radius, y-radius, x+radius, y+radius)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length-1), color))
    return g
  }

  // A fixed reference arc makes left/right bank legible even at low stick input.
  ctx.strokeStyle = '#3f5964'
  ctx.lineWidth = .75
  for (const side of [-1,1]) {
    for (let i = -5; i <= 5; i++) {
      const angle = i*rad*7.5
      const x = side*Math.cos(angle), y = Math.sin(angle)
      const len = i === 0 ? 9 : Math.abs(i) === 5 ? 6 : 3
      line([x*98,y*98],[x*(98+len),y*(98+len)], i === 0 ? '#7f98a8' : '#42616f', .85)
    }
    const angle = state.roll*rad
    const x = side*Math.cos(angle), y = side*Math.sin(angle)
    line([x*89,y*89],[x*97,y*97], '#ffbd54', 2)
  }

  const shadow = ctx.createRadialGradient(0,26,2,0,26,87)
  shadow.addColorStop(0,'#030a11ba')
  shadow.addColorStop(1,'#030a1100')
  ctx.fillStyle = shadow
  ctx.fillRect(-90,-75,180,160)

  const pod = () => {
    const shell = [[0,31,5],[14,18,8],[20,-9,5],[12,-24,3],[-12,-24,3],[-20,-9,5],[-14,18,8]]
    const top = shell.map(([x,y,z]) => point(x,y,z))
    const bottom = shell.map(([x,y,z]) => point(x,y,z-12))
    paint(bottom,'#141e29','#0c1420',2)
    for (let i=0; i<top.length; i++) {
      const next = (i+1)%top.length
      paint([top[i],top[next],bottom[next],bottom[i]],i%2?'#354658':'#26384b','#0d1824',1.1)
    }
    const center = point(0,0,22)
    paint(top,sheen(center,23,['#93a4b2','#516477','#1d2c3b']),'#98abbf',.85)
    const ridge = [[0,24,13],[10,13,20],[11,-11,18],[6,-19,14],[-6,-19,14],[-11,-11,18],[-10,13,20]]
    const vertices = ridge.map(([x,y,z]) => point(x,y,z))
    for (let i=0; i<top.length; i++) {
      const next = (i+1)%top.length
      paint([top[i],top[next],vertices[next],vertices[i]], i<3 ? '#263342':'#435769','#14202b',.8)
    }
    paint(vertices,sheen(center,18,['#50667a','#223241','#121b24']),'#869daf',.8)
    paint([[0,15],[7,1],[0,5],[-7,1]].map(([x,y])=>point(x,y,21)),'#ffbb45')
    for (let i=0;i<3;i++) {
      const y = -4-i*3
      line(point(-5,y,19),point(5,y,19),'#0b1520',1.3)
    }
    for (const s of [-1,1]) {
      paint(circle(s*14,-13,8,1.7),'#bdcbd4','#0d1824',.6)
      line(point(s*19,-21,1),point(s*27,-32,4),'#162331',2.5)
      line(point(s*27,-32,4),point(s*32,-36,6),'#ffac79',2.5)
    }
  }

  function duct(x,y) {
    const front = y > 0
    const center = point(x,y,0)
    const rim = front ? ['#fff3dd','#ffbd50','#91521a','#ffd37b'] : ['#e6edf3','#9eafbd','#607588','#bed0dc']
    const side = front ? ['#614526','#392c22','#805628','#a97433'] : ['#4f6276','#202d3e','#324354','#657c8f']
    const base = circle(x,y,-6,36.5), edge = circle(x,y,7,36.5), inside = circle(x,y,7,33)
    paint(base,'#0b1720','#071018',1.8)
    paint(edge,sheen(center,33,side),null,1,circle(x,y,-5,32.5))
    for (let i=0;i<4;i++) {
      const a = i*TAU/4 + Math.PI/4
      const end = point(x+33*Math.cos(a),y+33*Math.sin(a),-4)
      line(center,end,'#283b49',3.6)
      line(center,end,'#495f6e',.7)
    }
    // Pitched, stationary blades. The amber arc below represents the gas channel.
    const angle = Math.sign(x*y)*.26 + x/25
    for (let i=0;i<3;i++) {
      const a = angle + i*TAU/3
      const blade = [[3,-2,0],[14,-6,1],[24,-5,2],[31,-1,3],[31,2,4],[25,5,4],[16,6,3],[8,4,1],[3,2,0]]
      const bladePoint = ([u,v,z]) => {
        v *= Math.sign(x*y)
        return point(x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a),z)
      }
      const verts = blade.map(bladePoint)
      paint(verts,sheen(center,24,['#566f80','#8197a4','#344957']),'#9ab3c177',.6)
      line(verts[1],verts[2],'#acc3d5',.85)
      line(verts[3],verts[4],front?'#ffbb45':'#ffb477',1.9)
    }
    paint(circle(x,y,0,9),'#111c27','#263948',1)
    paint(circle(x,y,5,8),sheen(center,8,['#f7bf8d','#965a30','#ffa761']),'#1b2028',1.1)
    paint(circle(x,y,6,6.2),'#1b2b35')
    paint(circle(x,y,7,3.3),'#e0e8ea','#304250',1)
    paint(circle(x,y,7,1.5),'#304552')
    const outside = sheen(center,35,side)
    for (let i=0;i<edge.length;i++) {
      const j = (i+1)%edge.length
      const [ax,ay] = edge[i], [bx,by] = edge[j], [cx,cy] = base[j]
      if ((bx-ax)*(cy-ay) < (by-ay)*(cx-ax)) continue
      paint([edge[i],edge[j],base[j],base[i]],outside,outside,.6)
    }
    paint(edge,sheen(center,34,rim),front?'#ffe2a3':'#d1dfe9',.55,inside)
    if (state.throttle > 0) {
      const start = Math.ceil(ring.length*.25)
      const arc = [...edge,...edge].slice(start, start+Math.round(state.throttle*ring.length)+1)
      paint(arc, null, '#ffbf77', 2.3)
    }
  }

  for (const [x,y] of hubs) {
    line(point(0,0,-4),point(x,y,-4),'#101b25',11)
    line(point(0,0,-3),point(x,y,-3),'#47596a',7)
  }
  const parts = hubs.map(([x,y]) => ({z:point(x,y,0)[2],paint:()=>duct(x,y)}))
  parts.push({z:point(0,0,22)[2],paint:pod})
  parts.sort((a,b)=>a.z-b.z).forEach(part=>part.paint())
}
