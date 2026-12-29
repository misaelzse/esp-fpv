// The arm switch of the Controls mode in a browser, with a simulated board and drone. No USB or RF access.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');
const {fakeSerial}=require('./radio-device.cjs');
const {fakeDrive}=require('./drive-device.cjs');
const output=path.resolve(__dirname,'../../build/web-tests');

async function openControls(browser,base,lang,size={width:1300,height:900}) {
  const page=await browser.newPage({viewport:size});
  page.errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>page.errors.push(error.message));
  await page.addInitScript(fakeSerial);
  await page.addInitScript(fakeDrive);
  await page.goto(base+'?mode=controls&lang='+lang);
  await page.evaluate(()=>{fixture.kind='c3';});
  return page;
}
async function start(page) {
  await page.locator('#flightConnect').click();
  await page.locator('#flightSafe').check();
  await page.locator('#flightStart').click();
  await becomes(page,'disarmed');
  await page.waitForFunction(()=>!document.querySelector('#armLever').disabled &&
    /Ready|Listo/.test(document.querySelector('#armNote').textContent));
}
const becomes=(page,state)=>page.waitForFunction(state=>document.querySelector('#armSlot').dataset.arm===state,state);
const refusedFor=(page,words)=>page.waitForFunction(words=>document.querySelector('#armSlot').dataset.arm==='refused' &&
  document.querySelector('#armNote').textContent.includes(words),words);
const throttle=page=>page.evaluate(()=>Number(document.querySelector('#bench-throttle').textContent));
const last=page=>page.evaluate(()=>fixture.drive.commands.at(-1));
const shot=(page,name)=>page.screenshot({path:path.join(output,'arm-'+name+'.png')});
const text=(page,id)=>page.locator('#'+id).textContent();
async function arm(page) {
  await page.keyboard.press('r');
  await becomes(page,'armed');
}
async function hold(page,key,ms) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(80); // the page paints every 29 ms
}

async function switchAndSticks(page) {
  await start(page);
  assert.equal(await text(page,'armWarning'),'Bench only, propellers off. Motors may turn.');
  assert.match(await text(page,'armLimit'),/Max throttle 20 %/);
  // Check the same paint, before a second animation frame can mask a stale 150 ms label.
  await page.evaluate(()=>{
    const arm=document.getElementById('armSlot');
    const monitor=new MutationObserver(()=>{
      const state=arm.dataset.arm;
      if(state==='armed' || state==='silent')
        (fixture.armPaints??=[]).push([state,document.getElementById('benchStatus').textContent]);
    });
    monitor.observe(arm,{attributes:true,attributeFilter:['data-arm']});
  });
  await shot(page,'disarmed');
  await hold(page,'w',250);
  assert.equal(await throttle(page),1000,'disarmed throttle returns to rest');
  await page.waitForTimeout(400);
  await page.locator('#armLever').click();
  await becomes(page,'asking');
  await shot(page,'asking');
  await becomes(page,'armed');
  assert.deepEqual(await page.evaluate(()=>fixture.armPaints[0]),['armed','Armed']);
  assert.equal(await text(page,'armState'),'ARMED');
  assert.match(await text(page,'benchStatus'),/Armed/);
  assert.match(await text(page,'benchGuard'),/ARMED/);
  assert.doesNotMatch(await page.locator('body').innerText(),/disarmed/i,'nothing on the screen contradicts the switch');

  await hold(page,'w',400);
  const raised=await throttle(page);
  assert.ok(raised>1020 && raised<=1200,String(raised));
  await page.waitForTimeout(300);
  assert.equal(await throttle(page),raised,'armed throttle stays');
  assert.ok((await last(page)).sticks.includes(' '+raised+' '));
  await shot(page,'armed');
  await hold(page,'s',120);
  const lowered=await throttle(page);
  assert.ok(lowered<raised && lowered>1000,String(lowered));
  await hold(page,'ArrowRight',300);
  await page.waitForTimeout(100);
  assert.match((await last(page)).sticks,/^1500 1500 1500 /,'roll returns to the middle');
  await hold(page,'w',2500);
  assert.equal(await throttle(page),1200);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>fixture.drive.commands.at(-1).sticks==='1500 1500 1500 1000 0');
  assert.equal((await last(page)).arm,true,'Space stays armed, also with the focus on the switch');
  assert.match(await page.locator('#flightNeutral').getAttribute('aria-label'),/stays armed/);
  assert.match(await text(page,'armNote'),/stays armed/);
  assert.ok(await page.locator('#benchInstructions').isVisible());
  assert.match(await page.locator('#benchInstructions').innerText(),/stays armed/);
}
async function reportStaysAway(page) {
  await page.evaluate(()=>{fixture.drive.tellsMode=false;});
  await becomes(page,'silent');
  assert.deepEqual(await page.evaluate(()=>fixture.armPaints.at(-1)),['silent','No report']);
  assert.equal(await text(page,'armState'),'No report');
  assert.match(await text(page,'benchGuard'),/No report/);
  assert.equal((await last(page)).arm,true);
  await page.evaluate(()=>{fixture.drive.tellsMode=true;});
  await becomes(page,'armed');
}
// macOS sends no keyup for a key that is released while Command is down.
async function commandLetsGo(page) {
  await page.keyboard.down('w');
  await page.waitForTimeout(80);
  await page.keyboard.down('Meta');
  await page.waitForTimeout(80);
  const height=await throttle(page);
  await page.waitForTimeout(250);
  assert.equal(await throttle(page),height);
  await page.keyboard.up('Meta');
  await page.keyboard.up('w');
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>fixture.drive.commands.at(-1).sticks==='1500 1500 1500 1000 0');
}
async function padKeepsThrottle(page) {
  const pad=await page.locator('#flightLeft').boundingBox();
  const x=pad.x+pad.width/2, y=pad.y+pad.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+30,y-40);
  await page.waitForFunction(()=>Number(document.querySelector('#bench-yaw').textContent)>1520);
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('#bench-yaw').textContent==='1500');
  assert.ok(await throttle(page)>1040,'the pad keeps the height');
  // Disarmed with a finger still on the pad.
  await page.mouse.down();
  await page.mouse.move(x,y-60);
  await page.keyboard.press('r');
  await becomes(page,'disarmed');
  await page.mouse.move(x,y-70);
  await page.waitForTimeout(80);
  assert.equal(await throttle(page),1000,'the pad lets go');
  await page.mouse.up();
  await page.waitForTimeout(400);
}
async function heldKeyFlicksOnce(page) {
  const before=await page.evaluate(()=>fixture.drive.commands.length);
  await page.keyboard.down('r');
  await becomes(page,'armed');
  for (let i=0;i<5;i++) {
    await page.keyboard.down('r'); // a repeated keydown
    await page.waitForTimeout(60); // time for a command
  }
  await page.keyboard.up('r');
  const flicks=await page.evaluate(before=>fixture.drive.commands.slice(before-1)
    .filter((command,i,all)=>i && command.arm!==all[i-1].arm).length,before);
  assert.equal(flicks,1);
}
async function newSessionIsDisarmed(page) {
  await arm(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await page.locator('#flightConnect').waitFor();
  const before=await page.evaluate(()=>fixture.drive.commands.length);
  await start(page);
  await page.waitForTimeout(400);
  const armed=await page.evaluate(before=>fixture.drive.commands.slice(before).filter(command=>command.arm).length,before);
  assert.equal(armed,0,'arm is off after a new connection');
}
async function lineBreakKeepsTheSession(page) {
  const before=await page.evaluate(()=>{fixture.lineBreak();return fixture.drive.commands.length;});
  await page.waitForFunction(before=>fixture.drive.commands.length>before+20,before);
  assert.equal((await last(page)).arm,true);
  assert.equal(await text(page,'armState'),'ARMED');
}
async function everyWayDown(page) {
  await page.keyboard.press('r');
  await page.waitForFunction(()=>!fixture.drive.commands.at(-1).arm);
  assert.equal((await last(page)).sticks,'1500 1500 1500 1000 0');
  await becomes(page,'disarmed');
  assert.equal(await throttle(page),1000);
  await page.waitForTimeout(400);
  await arm(page);
  await hold(page,'w',300);
  await page.evaluate(()=>fixture.drive.drop());
  await refusedFor(page,'by itself');
  assert.equal(await throttle(page),1000);
  await page.waitForTimeout(400);
}
async function refusals(page) {
  await page.evaluate(()=>{fixture.drive.objection='power';});
  await page.keyboard.press('r');
  await refusedFor(page,'battery');
  await shot(page,'refused');
  await page.evaluate(()=>{fixture.drive.objection='';});
  await page.keyboard.down('d');
  await page.keyboard.press('r');
  await refusedFor(page,'Center the sticks');
  await page.keyboard.up('d');
  await page.waitForTimeout(400);
}
const ends={
  escape:page=>page.keyboard.press('Escape'),
  'escape with Command':page=>page.keyboard.press('Meta+Escape'),
  blur:page=>page.evaluate(()=>window.dispatchEvent(new Event('blur'))),
  hidden:page=>page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  }),
  leave:page=>page.evaluate(()=>window.dispatchEvent(new Event('pagehide'))),
  tab:page=>page.locator('#flightVideo').click(),
  stop:page=>page.locator('#flightStop').click(),
  gamepad:async page=>{
    const pad=(axes,timestamp)=>({connected:true,id:'BETAFPV Joystick',index:0,mapping:'',axes,timestamp,buttons:[]});
    const show=async axes=>{
      await page.evaluate(pads=>{fixture.pads=pads;},[pad(axes,Date.now()%1e6)]);
      await page.waitForTimeout(80);
    };
    await page.locator('[data-method="pad"]').click();
    await show([0,0,-1,0]);
    await show([.6,0,-1,0]);
    await show([.6,0,-1,0]);
    await show([0,0,-1,0]);
    await page.waitForFunction(()=>document.querySelector('#flightDeck').dataset.pad==='active');
    await show([0,0,.5,0]);
    await page.waitForFunction(()=>Number(document.querySelector('#bench-throttle').textContent)>1100);
    await page.evaluate(()=>{fixture.pads=[];});
  },
};
async function endsTakeArmBack(browser,base) {
  for (const [name,end] of Object.entries(ends)) {
    const page=await openControls(browser,base,'en');
    await start(page);
    assert.equal((await last(page)).arm,false,'arm is off at every start');
    await arm(page);
    await hold(page,'w',200);
    await end(page);
    await page.waitForFunction(()=>fixture.writes.at(-1).endsWith('STOP\n'));
    if (name!=='tab') {
      await page.waitForFunction(()=>document.querySelector('#armState').textContent==='No session');
      assert.match(await text(page,'armNote'),/Wait until the motors stop/,name);
    }
    const farewell=await page.evaluate(()=>fixture.writes.at(-1));
    assert.match(farewell,/^B2 \d{5} 1500 1500 1500 1000 0 0\nSTOP\n$/,name);
    assert.deepEqual(page.errors,[],name);
    assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('arm')),false);
    await page.close();
  }
}
async function noSwitchOnEsp8266(browser,base) {
  const page=await openControls(browser,base,'en');
  await page.evaluate(()=>{fixture.kind='esp8266';});
  await page.locator('[data-board="esp8266"]').click();
  await page.locator('#flightConnect').click();
  await page.locator('#flightSafe').check();
  await page.locator('#flightStart').click();
  await page.waitForFunction(()=>fixture.seq>2);
  assert.equal(await page.locator('#armSlot').isVisible(),false);
  await page.keyboard.press('r');
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(()=>fixture.writes.every(line=>!/DRIVE65|^B2.* 1\n/.test(line))));
  assert.deepEqual(page.errors,[]);
  await page.close();
}
async function fits(browser,base) {
  for (const [width,height] of [[1456,900],[1280,720],[1024,768],[812,375],[390,844],[320,568]]) {
    const page=await openControls(browser,base,'es',{width,height});
    await start(page);
    await arm(page);
    await page.waitForTimeout(100);
    const shape=await page.evaluate(()=>{
      const deck=document.querySelector('#flightDeck'), slot=document.querySelector('#armSlot').getBoundingClientRect();
      const lever=document.querySelector('#armLever');
      lever.scrollIntoView({block:'center'});
      const {x,y,width,height}=lever.getBoundingClientRect();
      const covered=!lever.contains(document.elementFromPoint(x+width/2,y+height/2));
      deck.scrollTop=0;
      return {overflow:deck.scrollWidth-deck.clientWidth, left:slot.left, right:innerWidth-slot.right, height, covered};
    });
    await shot(page,'es-'+width);
    assert.ok(shape.overflow<2 && shape.left>=0 && shape.right>=0 && shape.height>=44 && !shape.covered,JSON.stringify({width,...shape}));
    await page.close();
  }
}

(async()=>{
  await fs.mkdir(output,{recursive:true});
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port+'/';
  const browser=await chromium.launch();
  try {
    const page=await openControls(browser,base,'en');
    await switchAndSticks(page);
    await reportStaysAway(page);
    await commandLetsGo(page);
    await padKeepsThrottle(page);
    await heldKeyFlicksOnce(page);
    await lineBreakKeepsTheSession(page);
    await everyWayDown(page);
    await refusals(page);
    await newSessionIsDisarmed(page);
    assert.deepEqual(page.errors,[]);
    await page.close();
    await endsTakeArmBack(browser,base);
    await noSwitchOnEsp8266(browser,base);
    await fits(browser,base);
    console.log('OK arm switch: every state, sticks while armed, '+Object.keys(ends).length+' ways out, six sizes');
  } finally {
    await browser.close();
    app.closeAllConnections();
    app.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
