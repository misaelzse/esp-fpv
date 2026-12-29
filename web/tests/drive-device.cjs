// A board with DRIVE65 and its drone, for the serial fixture in radio-device.cjs. Follows drive_protocol.h closely enough
// for the page. radio/tests/drive_page.mjs checks the same page code against the firmware itself.
function fakeDrive() {
  const restMs=300, confirmMs=120, rest='1500 1500 1500 1000 0';
  const rig=window.fixture;
  const state={linked:true, objection:'', arms:true, tellsMode:true, armed:false, asking:false, commands:[]};
  let askedAt=0, restAt=null, refused='', count=0, last=0, open=false;
  const disarm=() => { state.armed=state.asking=false; };

  function refusal(now) {
    if (!state.linked) return 'link';
    if (refused || state.objection) return refused || state.objection;
    return restAt===null || now-restAt<restMs ? 'center' : '';
  }
  const extended=()=>rig.modesAnswer==='MODES 3';
  function report(horizon) {
    rig.send('BL '+(++count)+' 48 0 92 2 1');
    const flight=extended() ? ['ANGL','HOR',state.airName||'AIR'][horizon] : horizon==='1' && !state.asking ? 'HOR' : 'ANGL';
    if (state.tellsMode) rig.send('BF '+(state.modeOverride || flight)+(state.armed ? '' : '*'));
    rig.send('BV 1 381 '+(state.armed ? 240 : 6)+' 12');
    if (state.armed) rig.send('BI 300 -200 9000');
  }
  function raise(now) {
    if (state.armed) return 'armed';
    const reason=refusal(now);
    if (!state.asking && reason) return refused=reason;
    if (!state.asking) askedAt=now;
    state.asking=true;
    if (state.arms && now-askedAt>restMs+confirmMs) state.armed=true;
    return state.armed ? 'armed' : 'ready';
  }
  function lower(now) {
    disarm();
    refused='';
    return refusal(now) || 'ready';
  }
  function command(line) {
    const now=performance.now(), [,number,...values]=line.trim().split(' ');
    const sticks=values.slice(0,5).join(' '), arm=values[5]==='1';
    if (values.length!==6 || !(extended()?/^[012]$/:/^[01]$/).test(values[4])) throw Error('bad mode '+line);
    const centered=extended() ? values.slice(0,4).join(' ')==='1500 1500 1500 1000' : sticks===rest;
    if (Number(number)!==last+1 || arm && !state.armed && !refused && !centered) throw Error('unsafe frame '+line);
    last++;
    state.commands.push({sticks,arm});
    restAt=centered ? restAt ?? now : null;
    const reason=arm ? raise(now) : lower(now);
    if (state.linked) report(values[4]);
    const held=Number(state.asking), high=Number(state.asking && now-askedAt>restMs);
    rig.send(['BA2',last,Number(state.linked && count>1),held,high,reason,held ? Math.round(now-askedAt) : 0].join(' '));
  }

  state.write=text => {
    if (text==='\nDRIVE65 1200\n') {
      last=count=0;
      restAt=null;
      open=true;
      rig.send('DRIVE65 READY 1');
      return true;
    }
    if (!open || !/^B2 |^STOP|^BX /.test(text)) return false;
    for (const line of text.trim().split('\n')) {
      if (line.startsWith('BX ')) {
        if (rig.auxAnswer!=='AUXES 6' || !/^BX(?: [012]){6}$/.test(line)) throw Error('invalid BX');
        (state.switches??=[]).push(line);
        continue;
      }
      if (line!=='STOP') { command(line); continue; }
      open=false;
      disarm();
      rig.send('BEND 8 1 0 1 1');
    }
    return true;
  };
  state.drop=() => { disarm(); refused='disarm'; };
  rig.drive=state;
}

module.exports = {fakeDrive};
