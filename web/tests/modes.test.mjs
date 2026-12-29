import {test} from 'node:test';
import assert from 'node:assert/strict';
import {neutral,modeMatches,controlLine} from '../radio/bench.mjs';
import {Drive,driveLine,driveSession} from '../radio/drive.mjs';

function board(modes=3) {
  const page=new Drive(0,1200,modes);
  let now=0,seq=0;
  function poll(bf,answer='1 0 0 ready') {
    now+=40;
    const line=page.step(now);
    assert.ok(line, String(page.reason));
    page.line('BL '+(++seq)+' 47 0 96 4 1',now);
    if(bf) page.line('BF '+bf,now);
    page.line('BA2 '+seq+' '+answer+' 0',now);
    return line.trim().split(' ').slice(2).join(' ');
  }
  poll('ANGL*','0 0 0 link');
  poll('ANGL*');
  poll('ANGL*');
  return {page,poll,view:()=>page.view(now),press:()=>page.flick(now)};
}

test('only a capable DRIVE65 session can use a third mode',()=>{
  assert.equal(driveSession().open(0).modes,2);
  assert.equal(driveSession().open(0,3).modes,3);
  assert.equal(driveSession().open(0,4).modes,2);
  const air={...neutral,air:true};
  assert.throws(()=>controlLine(2,air));
  assert.throws(()=>driveLine(2,air,1200,false));
  assert.throws(()=>driveLine(2,{...air,horizon:true},1200,false,3));
  assert.throws(()=>driveLine(2,{...air,air:1},1200,false,3));
  assert.equal(driveLine(2,air,1200,false,3),'B2 00002 1500 1500 1500 1000 2 0\n');
  assert.ok(!modeMatches(3,'AIR*'));
  const {page,poll,press,view}=board(2);
  for (const bad of [-1,1.5,2,3,'1',null]) assert.equal(page.setMode(bad),false);
  assert.ok(page.setMode(1));
  assert.equal(poll('HOR*'),'1500 1500 1500 1000 1 0');
  assert.equal(view().objection,'mode');
  press();
  assert.equal(page.refusal,'mode');
  assert.match(poll('HOR*'),/ 1 0$/);
  assert.ok(page.setMode(0));
  assert.match(poll('ANGL*'),/ 0 0$/);
  assert.equal(page.switchUp,false);
});

for (const [mode,name] of [[0,'ANGL'],[1,'HOR'],[2,'AIR'],[2,'ACRO']]) {
  test(name+' requires a fresh report and explicit press, changes keep armed throttle',()=>{
    const {page,poll,view,press}=board();
    if(mode!==0) {
      page.demand.throttle=1140;page.demand.roll=1550;
      assert.ok(page.setMode(mode));
      assert.equal(view().confirmation,'requested');
      assert.equal(poll('ANGL*'),'1500 1500 1500 1000 '+mode+' 0');
      press();
      assert.equal(page.refusal,'mode');
    }
    assert.match(poll(name+'*'),/ 0$/);
    assert.equal(view().confirmation,'confirmed');
    assert.equal(page.switchUp,false);
    press();
    assert.equal(page.arm,'asking');
    assert.equal(page.setMode((mode+1)%3),false);
    assert.equal(poll(name+'*'),'1500 1500 1500 1000 '+mode+' 0');
    assert.equal(poll(name,'1 1 1 armed'),'1500 1500 1500 1000 '+mode+' 1');
    assert.equal(page.arm,'armed');
    page.demand.throttle=1131;
    const next=(mode+1)%3;
    assert.ok(page.setMode(next));
    assert.equal(poll(name,'1 1 1 armed'),'1500 1500 1500 1131 '+next+' 1');
    assert.equal(view().confirmation,'requested');
    press();
    assert.equal(poll('ANGL*'),'1500 1500 1500 1000 '+next+' 0');
    assert.match(page.lastLine(),/ 1500 1500 1500 1000 0 0\n$/);
  });
}
test('missing, stale, blocked and wrong mode reports cannot be converted to ready by an ACK',()=>{
  for (const bf of [null,'HOR*','AIR!','AIR?','ACRO!','ACRO?']) {
    const {page,poll,press}=board();
    assert.ok(page.setMode(2));
    poll(bf);
    press();
    assert.equal(page.refusal,'mode');
    assert.match(poll('AIR*'),/ 2 0$/);
    assert.equal(page.switchUp,false);
  }
  const {page,poll,press}=board();
  page.setMode(2);
  poll('AIR*');
  for(let j=0;j<40;j++) poll(null);
  press();
  assert.equal(page.refusal,'mode');
  assert.match(poll('AIR*'),/ 2 0$/);
});
test('a mode contradiction before a switch request reaches the wire cancels the request',()=>{
  const {page,poll,press}=board();
  page.setMode(1);poll('HOR*');press();
  assert.match(poll('ANGL*'),/ 1 0$/);
  assert.equal(page.refusal,'mode');
  assert.match(poll('HOR*'),/ 1 0$/);
  assert.equal(page.switchUp,false);
});
