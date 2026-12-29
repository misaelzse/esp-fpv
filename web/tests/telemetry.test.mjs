import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Telemetry,parseTelemetry} from '../radio/telemetry.mjs';

const old='time_ms,phase,rx_loss,mode,roll_us,pitch_us,yaw_us,throttle_us,arm_us,aux2_us,rssi\n';
const first='-120,before,1,lost,1500,1500,1500,885,1000,1000,600\n';
const next='50,during,0,ANGL,1401,1500,1500,988,1000,1000,641\n';

test('original telemetry log keeps its time offsets and native RSSI units',()=>{
  const t=parseTelemetry('\uFEFF'+old+first+next);
  assert.equal(t.duration,170);
  assert.equal(t.value('mode',0),'lost');
  assert.equal(t.value('roll_us',0),null);
  assert.equal(t.value('rssi_raw',0),null);
  assert.equal(t.value('rssi_raw',170),641);
  assert.equal(t.value('rssi1_dbm',170),null);
  assert.equal(t.value('arm_us',170),1000);
  assert.equal(t.value('voltage_cv',170),null);
  assert.equal(t.value('throttle_us',520),null);
  assert.deepEqual(parseTelemetry(t.csv()).rows,t.rows);
});

test('USB measurements round-trip with their native units; no secrets or commands can reach the CSV',()=>{
  const t=new Telemetry();
  const events=['BL 1 43 0 93 -8 1','BR 2','BI 1423 -7901 240','BV 1 371 -2 35',
    'BF ANGL!','BS 30 128','BD 3 0 2 2 1 -19 2 9 1','BM 3 2 1','BB 38 2 44 62'];
  events.forEach((line,i)=>assert.ok(t.accept(i*130,line),line));
  assert.ok(t.add(1200,'RC',[1500,1590,1450,1000,1000,1500]));
  assert.equal(t.value('rssi1_dbm',0),-43);
  assert.equal(t.value('rssi2_dbm',0),null);
  assert.equal(t.value('snr_db',0),-8);
  assert.equal(t.value('voltage_cv',430),371);
  assert.equal(t.value('current_ca',430),-2);
  assert.equal(t.value('voltage_cv',1200),380);
  assert.equal(t.value('current_ca',1200),20);
  assert.equal(t.value('consumed_mah',1200),44);
  assert.equal(t.value('cells',1200),1);
  assert.equal(t.value('charge_pct',1200),62);
  assert.equal(t.value('rssi1_dbm',1660),null);
  assert.equal(t.value('cells',2800),null);
  assert.equal(t.value('roll_rad1e4',1060),null);
  assert.equal(t.value('quality_pct',2550),null);
  assert.equal(t.value('mode',2120),null);
  for (const word of ['ELRSPHRASE never','ELRSUID SET','BF =2+2','B2 00001 1500 1500 1500 1000 0 0',
    'BF ANGL*,=1','BL 2 -43 0 98 1 1','BM 1 2 2','__proto__','constructor','BI 1 3 32768','BD 1 1 1'])
    assert.equal(t.accept(1300,word),false,word);
  const csv=t.csv();
  assert.doesNotMatch(csv,/never|ELRS|BA2|B2 |WATCH/);
  assert.deepEqual(parseTelemetry(csv).rows,t.rows);
  assert.equal(t.accept(1400,'BV 0 0 0 0'),true);
  assert.equal(t.value('charge_pct',1400),null);
});

test('graph cuts stale samples, null readings and old runs instead of drawing through them',()=>{
  const t=new Telemetry();
  for(const [i,when] of [0,20,2000,2100,2230,62010].entries())
    t.accept(when,'BL '+(i+1)+' 65 '+(i===3?'0':'49')+' 92 3 1');
  const gaps=t.lines('rssi2_dbm',-60000,2500);
  assert.deepEqual(gaps,[[[0,-49],[20,-49],[1680,-49]],[[2000,-49],[2100,-49]],[[2230,-49],[2500,-49]]]);
  assert.deepEqual(t.lines('rssi2_dbm',2150,2200),[]);
  assert.deepEqual(t.lines('rssi2_dbm',2300,2500),[[[2300,-49],[2500,-49]]]);
  assert.deepEqual(t.lines('rssi2_dbm',30000,63000),[[[62010,-49],[63000,-49]]]);
  assert.equal(t.value('rssi2_dbm',2120),null);
  assert.equal(t.value('rssi1_dbm',2120),-65);
});

test('bad rows do not partially load, even with a valid header',()=>{
  const valid=old+first+next;
  const native=parseTelemetry(valid).csv();
  for (const text of ['','time_ms,event\n',old,old+next+first,old+first+first,
    valid.replace('641','1024'),valid.replace('ANGL','=cmd'),valid.replace(',1401,',',740,'),
    valid.replace('1401','1e3'),valid.replace('ANGL','<svg onload=x>'),valid.replace('50,during','3600001,during'),
    native.replace('OSD','RC'),native.replace('OSD','__proto__'),native.replace('ANGL','+9'),
    native.replace('lost','"lost"'),native.replace(',,,',',73,,')]) assert.throws(()=>parseTelemetry(text));
});

test('same-millisecond radio packets preserve their order and expire independently',()=>{
  const t=new Telemetry();
  t.accept(0,'BL 1 64 22 90 -4 1');t.accept(0,'BL 2 0 35 77 -3 1');t.accept(0,'BI 0 0 0');
  t.accept(40,'BR 3');
  assert.equal(t.value('rssi1_dbm',0),null);
  assert.equal(t.value('rssi2_dbm',0),-35);
  assert.equal(t.value('replies',40),3);
  assert.equal(t.value('replies',390),null);
  assert.equal(t.value('rssi2_dbm',390),-35);
  assert.deepEqual(parseTelemetry(t.csv()).rows,t.rows);
});
