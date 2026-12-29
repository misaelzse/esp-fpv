import test from 'node:test';
import assert from 'node:assert/strict';
import {driveSession} from '../radio/drive.mjs';
import {Transmitter} from '../radio/transmitter.mjs';

const settled=()=>new Promise(resolve=>setImmediate(resolve));
function rig() {
  const tx=new Transmitter(()=>{}),sent=[];
  const s=tx.session={kind:'c3',phase:'aux',send:async line=>sent.push(line)};
  const live=()=>{
    Object.assign(s,{phase:'live',asked:true,plan:driveSession(),bench:{
      moving:true,sentAt:456,sequence:17,waiting:true,replyAt:435,
      stop(){this.reason='stopped';},lastLine:()=>'neutral\n'
    },ackAt:430});
  };
  return {tx,s,sent,live};
}

test('C3 extensions require the exact reply and their own phase',async()=>{
  const {tx,s,sent,live}=rig();
  await tx.handle(s,'AUXES 6');
  assert.equal(tx.hasAux,true);
  assert.equal(tx.setAux(0,2),false);
  live();
  for (const [i,n] of [[-1,0],[6,1],[0,null],[1,NaN],[4,2.5],[5,3],[3,-1],['0',2]]) assert.equal(tx.setAux(i,n),false);
  for (const change of [{kind:'esp8266'},{kind:'c6'},{closing:true},{older:true},{plan:{ready:'BENCH65 READY 2'}},{phase:'search'}]) {
    const prev={...s};
    Object.assign(s,change);
    assert.equal(tx.setAux(1,2),false);
    for(const key of Object.keys(change))s[key]=prev[key];
  }
  assert.deepEqual(sent,[]);
  const b=rig();
  b.s.phase='ready';b.s.lateQuery='aux';
  await b.tx.handle(b.s,'AUXES 6');
  assert.equal(b.tx.hasAux,false);
  for(const reply of ['ERR command','AUXES 0','AUXES 06','AUXES 6 ','AUXES 9']){
    const other=rig();
    await other.tx.handle(other.s,reply);
    assert.equal(other.tx.hasAux,false);
  }
});
test('auxiliary traffic cannot confirm the link or change the stick heartbeat',async()=>{
  const {tx,s,sent,live}=rig();
  await tx.handle(s,'AUXES 6'); live();
  assert.equal(tx.setAux(1,1),true);await settled();
  // Floating-point subtraction at this timestamp makes 500 ms appear
  // shorter than the requested period. Use the exact scheduled deadline.
  const at=s.auxAt=30.002;
  tx.refreshAux(s,at+499);
  assert.deepEqual(sent,['BX 0 1 0 0 0 0\n']);
  tx.refreshAux(s,at+500);
  assert.equal(sent.length,2);
  assert.deepEqual([s.ackAt,s.bench.sentAt,s.bench.sequence,s.bench.waiting,s.bench.replyAt],[430,456,17,true,435]);
  await tx.close('stopped');
  assert.equal(sent.at(-1),'BX 0 0 0 0 0 0\nneutral\nSTOP\n');
  assert.deepEqual(s.switches,[0,0,0,0,0,0]);
  assert.equal(tx.setAux(2,1),false);
  tx.refreshAux(s,at+1000);assert.equal(sent.length,3);
});
test('a slow serial write queues only the latest position and cannot spill into another session',async()=>{
  const {tx,s,sent,live}=rig();
  await tx.handle(s,'AUXES 6');live();
  let resolve;
  s.send=line=>new Promise(done=>{sent.push(line);resolve=done;});
  tx.setAux(5,1);tx.setAux(5,2);tx.setAux(2,2);tx.setAux(2,0);
  assert.deepEqual(sent,['BX 0 0 0 0 0 1\n']);
  resolve();await settled();
  assert.deepEqual(sent,['BX 0 0 0 0 0 1\n','BX 0 0 0 0 0 2\n']);
  tx.setAux(4,2);
  tx.session=rig().s;
  resolve();await settled();
  assert.equal(sent.length,2);
});
test('all low sends one bank and stays silent while inactive',async()=>{
  const {tx,s,sent,live}=rig();
  await tx.handle(s,'AUXES 6');
  assert.equal(tx.lowerAux(),false);
  live();
  tx.setAux(0,2);await settled();
  tx.setAux(4,1);await settled();
  assert.equal(tx.lowerAux(),true);await settled();
  assert.equal(sent.at(-1),'BX 0 0 0 0 0 0\n');
  assert.equal(tx.lowerAux(),true);
  s.bench.reason='timeout';
  assert.equal(tx.lowerAux(),false);
  assert.equal(sent.length,3);
});
