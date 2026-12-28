import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Profile} from '../radio/profile.mjs';

function rig(allowSetup=true) {
  const log=[];
  const profile=new Profile(async line=>log.push(line),state=>log.push(state),
    saved=>log.push(saved?'saved':'existing'),error=>log.push(error),allowSetup);
  return {log,profile};
}
const query='ELRSUID?\n';
test('link is opt-in and can never replace a saved profile',async()=>{
  const {profile,log}=rig();
  await profile.check();
  assert.equal(profile.save('any'),false);
  await profile.line('ELRSUID SET');
  assert.equal(profile.save('any'),false);
  assert.deepEqual(log,[query,'existing']);
  const empty=rig(false);
  await empty.profile.line('ELRSUID NONE');
  assert.equal(empty.profile.save('any'),false);
  assert.deepEqual(empty.log,['unpaired']);
});
test('no stored profile is overwritten if another operator set it while the prompt was open',async()=>{
  const {profile,log}=rig();
  await profile.line('ELRSUID NONE');
  assert.ok(profile.save('wired only'));
  assert.equal(profile.save('twice'),false);
  await profile.line('ELRSUID SET');
  assert.deepEqual(log,['setup','saving',query,'existing']);
});
test('reject invalid input locally, keep valid spelling and verify storage before success',async()=>{
  const {profile,log}=rig();
  await profile.line('ELRSUID NONE');
  for(const word of [null,undefined,'','    ','\n','a\nb','a\r','\t','☀','x'.repeat(97)]) {
    assert.equal(profile.save(word),false);
  }
  const example=' '+('z'.repeat(94))+' ';
  assert.ok(profile.save(example));
  assert.ok(!JSON.stringify(profile).includes(example));
  await profile.line('ELRSUID NONE');
  await profile.line('OK');
  assert.deepEqual(log,['setup','saving',query,'ELRSPHRASE '+example+'\n',query]);
  await profile.line('ELRSUID NONE');
  assert.equal(log.at(-1),'retrySetup');
  assert.ok(profile.save('y'));
  await profile.line('ELRSUID NONE');
  await profile.line('OK');
  await profile.line('ELRSUID SET');
  assert.equal(log.at(-1),'saved');
  assert.ok(!profile.save('again'));
});
test('close cancels a pending confirmation without sending a phrase',async()=>{
  const {profile,log}=rig();
  await profile.line('ELRSUID NONE');
  assert.ok(profile.save('x'));
  profile.close();
  await profile.line('ELRSUID NONE');
  assert.deepEqual(log,['setup','saving',query]);
});
test('a failed write is rechecked before the link prompt reappears',async()=>{
  const {profile,log}=rig();
  await profile.line('ELRSUID NONE');
  profile.save('x');
  await profile.line('ELRSUID NONE');
  await profile.line('ERR save');
  assert.equal(log.at(-1),query);
  assert.equal(profile.waiting,false);
  await profile.line('ELRSUID NONE');
  assert.ok(profile.waiting);
});
