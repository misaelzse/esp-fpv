import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SignalPicture} from '../signal-picture.mjs';

// Four bits for phase zero and 463 single-bit zero deltas.
const blank={payload:new Uint8Array(59), first:196, edge:0, sync:-.2, blank:0,
  lower:false, pal:false, fine:false, coded:true, field:10, y:0};

test('NTSC and PAL transitions keep the two decoder slots and reset previous pixels',()=>{
  const seen=[];
  const p=new SignalPicture(y=>seen.push(y));
  for(let i=0;i<32;i++){
    const pal=!!(i&1);
    for(const y of [0,1,2]) {
      assert.equal(p.put({...blank,pal,y},i*20+y),true);
      assert.equal(p.spare.length,1);
      assert.equal(p.height,pal?576:480);
      assert.deepEqual([...p.rgba.subarray(-4)],[0,0,0,255]);
    }
  }
  p.flush();p.flush();
  assert.equal(p.spare.length,2);
  assert.equal(p.damaged,0);
  assert.equal(p.lines,96);
  assert.deepEqual(seen.slice(-3),[0,2,4]);
});

test('a damaged line between two interlaced halves neither steals a slot nor creates a pair',()=>{
  const p=new SignalPicture();
  const calls=[];
  p.decoder.paint=(_,other)=>calls.push(!!other);
  assert.equal(p.put(blank,0),true);
  assert.equal(p.put({...blank,payload:new Uint8Array(4)},1),false);
  p.put({...blank,y:1,lower:true},2);
  p.put({...blank,y:2,lower:true},40);
  p.put({...blank,y:3,lower:true},41);
  p.flush();
  assert.equal(p.damaged,1);
  assert.deepEqual(calls,[false,false,true,true]);
  assert.equal(p.spare.length,2);
});

test('one valid packet at end of file updates exactly one real display row',()=>{
  const time=[];
  const p=new SignalPicture((row,at)=>time.push([row,at]));
  p.put({...blank,y:239,lower:true},15);
  p.flush();p.flush();
  assert.deepEqual(time,[[479,15]]);
  assert.equal(p.at[479],15);
  assert.equal(p.at[478],-Infinity);
});
