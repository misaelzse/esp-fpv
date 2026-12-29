import assert from 'node:assert/strict';
import test from 'node:test';
import {LineQueue} from '../signal-view.mjs';

function rig(t,raises=false) {
  const posted=[],seen=[];
  let closed=0,errors=0;
  const worker={
    postMessage(data,transfer) {
      if(raises) throw Error('message rejected');
      posted.push(structuredClone(data,{transfer}));
    },
    terminate() {closed++;}
  };
  const queue=new LineQueue(f=>seen.push(f.count),()=>errors++,()=>worker);
  t.after(()=>queue.close());
  const answer=(count,damaged=0)=>{
    const {batch}=posted.at(-1);
    worker.onmessage({data:{batch,output:new ArrayBuffer(32),count,damaged}});
  };
  return {queue,worker,posted,answer,seen,n:()=>({closed,errors})};
}
const packet=new Uint8Array(2738).fill(128);

test('busy decoder keeps a bounded waiting batch and accounts for time and size', t=>{
  const {queue:q,posted,answer,seen}=rig(t);
  q.push(packet,0);
  q.dispatch(false);
  for(let i=0;i<36;i++)q.push(packet,1+i);
  assert.equal(posted.length,1);
  assert.equal(q.dropped,35);
  q.push(packet,105);
  q.push(packet,117);
  assert.equal(q.dropped,37);
  assert.equal(q.queued,1);
  answer(1);
  q.dispatch(false);
  assert.equal(posted.length,2);
  const last=posted[1];
  assert.equal(new DataView(last.batch).getFloat64(0,true),117);
  assert.equal(last.used,8+packet.length);
  answer(0,1);
  assert.equal(q.damaged,1);
  assert.deepEqual(seen,[1]);
});

test('finish submits the pending last line and completes exactly once',t=>{
  const {queue:q,posted,answer,seen,n}=rig(t);
  let done=0;
  q.push(packet,20); q.dispatch(false); q.push(packet,26);
  q.finish(()=>{done++;q.close();});
  answer(0);
  assert.equal(posted.length,2);
  assert.ok(posted[1].flush);
  assert.ok(posted[1].used>0);
  assert.equal(done,0);
  answer(2);
  assert.deepEqual(seen,[2]);
  assert.equal(done,1);
  assert.deepEqual(n(),{closed:1,errors:0});
  assert.equal(q.worker,null);
  assert.equal(q.output,null);
});

test('terminal errors drop references, late results and scheduled work',t=>{
  for(const raises of [false,true]) {
    const {queue:q,worker,n,seen}=rig(t,raises);
    const late=worker.onmessage,fail=worker.onerror;
    q.push(packet,0);q.dispatch(false);
    fail();q.close();fail();
    late({data:{count:1}});
    q.push(packet,10);
    q.finish(()=>assert.fail('completion fired on a failed queue'));
    assert.equal(q.done,null);
    assert.equal(q.batch,null);
    assert.equal(q.worker,null);
    assert.equal(q.bytes,null);
    assert.equal(q.spare,null);
    assert.deepEqual(seen,[]);
    assert.deepEqual(n(),{closed:1,errors:1});
  }
});

test('new data shortens an idle flush without delaying existing batches',t=>{
  const {queue:q}=rig(t);
  q.delay(2000);
  const idle=q.timer;
  q.push(packet,performance.now());
  assert.notEqual(q.timer,idle);
  const work=q.timer;
  q.push(packet,performance.now());
  assert.equal(q.timer,work);
});
