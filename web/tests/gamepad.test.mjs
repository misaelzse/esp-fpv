import test from 'node:test';
import assert from 'node:assert/strict';
import {GamepadInput} from '../radio/sticks.mjs';

const idle = {state:'idle',name:''};
const neutral = {yaw:0,throttle:0,roll:0,pitch:0};
const center = name => ({state:'center',name});
const active = (name,axes=neutral) => ({state:'active',name,axes});
const radio = (index=0) => ({
  id:'BETAFPV Joystick (Vendor: 0483 Product: 572b)',mapping:'',index,connected:true,
  axes:[0,0,-1,0,1,-1,0],buttons:Array(16).fill({pressed:true,value:1}),
});
const xbox = (index=0) => ({
  id:'Xbox controller (synthetic)',mapping:'standard',index,connected:true,
  axes:[0,0,0,0],buttons:[],
});
const move = (pad,index,value) => {pad.axes[index]=value;return pad};
const slots = pad => Array(pad.index).fill(null).concat(pad);
function start(pad) {
  const input=new GamepadInput(), name=pad.mapping?'Gamepad':'LiteRadio';
  const sample=()=>input.sample(slots(pad));
  assert.deepEqual(sample(),idle);
  move(pad,0,.75);
  assert.deepEqual(sample(),idle);
  assert.deepEqual(sample(),center(name));
  move(pad,0,0);
  assert.deepEqual(sample(),center(name));
  assert.deepEqual(sample(),active(name));
  return input;
}
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);

test('A connected pad at rest, hand tremor, one bad sample and an initial held stick cannot acquire',()=>{
  const input=new GamepadInput(), pad=radio(2);
  for(const pads of [[],[null,null],null,undefined])assert.deepEqual(input.sample(pads),idle);
  for(const x of [1,1,1,.8,.4,0,.01,-.02,.08,.2,.32,.7,.08,0]){
    move(pad,0,x);
    assert.deepEqual(input.sample(slots(pad)),idle);
  }
  move(pad,0,.63);assert.deepEqual(input.sample(slots(pad)),idle);
  move(pad,0,-.9);assert.deepEqual(input.sample(slots(pad)),idle);
  assert.deepEqual(input.sample(slots(pad)),center('LiteRadio'));
});

test('Selection after gradual motion requires two consecutive centered readings and minimum throttle',()=>{
  const input=new GamepadInput(), pad=radio();
  const at=(idx,v)=>input.sample([move(pad,idx,v)]);
  for(const x of [0,.05,.14,.22,.37,.5]) assert.deepEqual(at(3,x),idle);
  assert.deepEqual(at(3,.7),center('LiteRadio'));
  at(2,1);
  for(const v of [1,.4,.15,0,0,0]) assert.deepEqual(at(3,v),center('LiteRadio'));
  for(const v of [-.5,-.88,-.91,-.91,-1]) assert.deepEqual(at(2,v),center('LiteRadio'));
  assert.deepEqual(at(1,.07),center('LiteRadio'));
  assert.deepEqual(at(1,.06),center('LiteRadio'));
  assert.deepEqual(at(2,-.92),active('LiteRadio'));
});

test('LiteRadio 7 and 8 axis layouts use right-positive roll and yaw, up-positive pitch and full throttle',()=>{
  for(const pad of [radio(3),{...radio(),id:'BETAFPV JoyStick',axes:[0,0,-1,0,-1,0,0,1]}]){
    const input=start(pad);
    pad.axes.splice(0,4,1,1,1,1);
    assert.deepEqual(input.sample(slots(pad)),active('LiteRadio',{yaw:1,throttle:1,roll:1,pitch:1}));
    pad.axes.splice(0,4,-1,-1,-1,-1);
    assert.deepEqual(input.sample(slots(pad)),active('LiteRadio',{yaw:-1,throttle:0,roll:-1,pitch:-1}));
    pad.axes.splice(0,4,.53,-.53,0,.06);
    const a=input.sample(slots(pad)).axes;
    near(a.roll,.5);near(a.pitch,-.5);near(a.throttle,.5);near(a.yaw,0);
    pad.axes.splice(0,4,-.06,.06,-.95,.04);
    assert.deepEqual(input.sample(slots(pad)),active('LiteRadio'));
  }
});

test('An Xbox-style standard layout uses only the upper half of left Y. Releasing always zeros throttle',()=>{
  const pad=xbox(),input=start(pad);
  pad.axes=[1,-1,1,-1];
  assert.deepEqual(input.sample([pad]),active('Gamepad',{yaw:1,throttle:1,roll:1,pitch:1}));
  pad.axes=[-1,1,-1,1];
  assert.deepEqual(input.sample([pad]),active('Gamepad',{yaw:-1,throttle:0,roll:-1,pitch:-1}));
  pad.axes=[-.12,-.12,.12,.12];
  assert.deepEqual(input.sample([pad]),active('Gamepad'));
  pad.axes=new Float32Array([.56,-.56,-.56,-.56]);
  const v=input.sample([pad]).axes;
  near(v.yaw,.5);near(v.throttle,.5);near(v.roll,-.5);near(v.pitch,.5);
  pad.axes=[0,0,0,0];
  assert.deepEqual(input.sample([pad]),active('Gamepad'));
});

test('Switches, ARM, mode guesses and buttons are excluded before and after takeover',()=>{
  const input=new GamepadInput(), pad=radio();
  Object.defineProperty(pad,'buttons',{get(){throw Error('Button access forbidden')}});
  for(let i=0;i<10;i++){
    pad.axes[4]=pad.axes[5]=pad.axes[6]=i%2?1:-1;
    assert.deepEqual(input.sample([pad]),idle);
  }
  const locked=start(pad);
  for(let i=0;i<3;i++){
    pad.axes[4]=pad.axes[6]=i-1;
    assert.deepEqual(locked.sample([pad]),active('LiteRadio'));
  }
});

test('Unknown raw devices, partial IDs, wrong product, HID, XR and malformed axes have no authority',()=>{
  for(const changes of [
    {id:'Gamepad'},{id:'BETAFPV Joystick extra'},{id:'BETAFPV Joystick (Vendor: 0483 Product: 5720)'},
    {id:'Xbox controller'},{mapping:'hid'},{mapping:'xr-standard'},{mapping:'standard'},
    {mapping:undefined},{id:''},{connected:false},{connected:undefined},{index:-1},{index:1.5},
    {axes:[0,0,0]},{axes:[0,NaN,-1,0]},{axes:[0,-4,-1,0]},{timestamp:-1},
  ]){
    const input=new GamepadInput(), pad={...radio(),...changes};
    for(const x of [0,.7,.9,0,0])assert.deepEqual(input.sample([move(pad,0,x)]),idle);
  }
});

test('Two pads moving together stay unselected. Only an intentional new gesture on one acquires',()=>{
  const radioPad=radio(),pad=xbox(1),input=new GamepadInput();
  const step=()=>input.sample([radioPad,pad]);
  for(const v of [0,.72,.72,.72,0,0]){
    radioPad.axes[0]=pad.axes[2]=v;
    assert.deepEqual(step(),idle);
  }
  pad.axes[2]=-.8;assert.deepEqual(step(),idle);assert.deepEqual(step(),center('Gamepad'));
  pad.axes[2]=0;step();assert.deepEqual(step(),active('Gamepad'));
  radioPad.axes[0]=radioPad.axes[2]=1;
  assert.deepEqual(step(),active('Gamepad'));
  assert.deepEqual(input.sample([radioPad]),{state:'lost',name:'Gamepad'});
  assert.deepEqual(input.sample([radioPad]),{state:'lost',name:'Gamepad'});
});

test('Invalid primary input, malformed arrays and changes of identity immediately drop all axes',()=>{
  const broken={...radio()};
  Object.defineProperty(broken,'axes',{get(){throw Error('Disconnected')}});
  const invalid=[[],null,[null],[broken],[radio(),radio()],[{...radio(),connected:false}],
    [{...radio(),id:'BETAFPV Joystick'}],[{...radio(),index:1}],[xbox()],[{...radio(),axes:[0,0,-1,0]}],
    [{...radio(),axes:null}],[{...radio(),timestamp:NaN}]];
  for(const value of [NaN,Infinity,-Infinity,1.01,-1.01,'0',null,undefined]){
    for(let i=0;i<4;i++)invalid.push([move(radio(),i,value)]);
  }
  for(const pads of invalid){
    const pad=radio(),input=start(pad);
    input.sample([move(pad,2,1)]);
    assert.deepEqual(input.sample(pads),{state:'lost',name:'LiteRadio'});
    assert(!input.sample([pad]).axes);
  }
});

test('A disappearing pad during centering cannot activate with stale or replacement input',()=>{
  const pad=radio(),input=new GamepadInput();
  input.sample([pad]);input.sample([move(pad,1,.8)]);input.sample([pad]);
  assert.deepEqual(input.sample([move(pad,1,0)]),center('LiteRadio'));
  assert.deepEqual(input.sample([]),{state:'lost',name:'LiteRadio'});
  for(let i=0;i<4;i++)assert(!input.sample([pad]).axes);
  move(pad,0,.8);input.sample([pad]);assert.deepEqual(input.sample([pad]),center('LiteRadio'));
  move(pad,0,0);input.sample([pad]);assert.deepEqual(input.sample([pad]),active('LiteRadio'));
});

test('Backward timestamps and changed values with a repeated positive timestamp invalidate the source',()=>{
  for(const replacement of [99,100,0]){
    const pad=xbox(),input=start(pad);
    pad.timestamp=100;
    assert.deepEqual(input.sample([pad]),active('Gamepad'));
    assert.deepEqual(input.sample([pad]),active('Gamepad'));
    pad.timestamp=replacement;move(pad,0,1);
    assert.deepEqual(input.sample([pad]),{state:'lost',name:'Gamepad'});
  }
});

test('Returned axes do not alias the input, remain bounded and vary monotonically',()=>{
  for(const pad of [radio(),xbox()]){
    const input=start(pad);
    let last=-1;
    for(let i=-100;i<=100;i++){
      const v=i/100;
      pad.axes.splice(0,4,v,pad.mapping?-v:v,v,pad.mapping?-v:v);
      const snapshot=input.sample([pad]);
      assert.equal(snapshot.state,'active');
      for(const n of Object.values(snapshot.axes))assert(Number.isFinite(n)&&Math.abs(n)<=1);
      assert(snapshot.axes.throttle>=last&&snapshot.axes.throttle>=0);
      last=snapshot.axes.throttle;
      snapshot.axes.roll=99;
      assert(input.sample([pad]).axes.roll<=1);
    }
  }
});

test('Frozen Gamepad-style arrays are reusable without any writes',()=>{
  const input=new GamepadInput();
  const make=x=>Object.freeze([Object.freeze({...xbox(),axes:Object.freeze([x,0,0,0])})]);
  for(const v of [0,.8,.8,0])input.sample(make(v));
  assert.deepEqual(input.sample(make(0)),active('Gamepad'));
});
