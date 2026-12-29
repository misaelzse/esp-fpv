// A previous tab stopped its stream. The physical C5 leaves a counter line
// in front of the reply to our fresh probe. Reconnect without another reload.
const {chromium,webkit}=require('playwright');
const {once}=require('node:events');
const {readFile}=require('node:fs/promises');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const {fakeDevices}=require('./video-device.cjs');

async function exercise(b,base,tail) {
  const p=await b.newPage({viewport:{width:1440,height:790}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  await p.addInitScript(fakeDevices,{tail});
  for(let pass=0;pass<4;pass++) {
    if(pass===0) await p.goto(base+'/?mode=controls&lang=en');
    else await p.reload();
    await p.evaluate(remember=>{
      const serial=navigator.serial;
      const request=serial.requestPort;
      const prepare=async opts=>{
        const device=await request(opts);
        const port={getInfo:device.getInfo};
        port.open=async settings=>{
          await device.open(settings);
          port.readable=device.readable;
          const str=new TextEncoder().encode('USBVIDEO off frames=568 packets=136320 kB=24750\r\n');
          testPort.feed(str.slice(0,17));testPort.feed(str.slice(17));
          const w=device.writable.getWriter();
          port.writable=new WritableStream({
            write(bytes) {
              if(new TextDecoder().decode(bytes)==='\nT\n'){
                testPort.commands.push('probe');
                testPort.report('USBVIDEO off depth=4bit size=sharp test=0');
              } else return w.write(bytes);
            }
          });
          port.close=async()=>{
            w.releaseLock();await device.close();
            port.readable=null;port.writable=null;
          };
        };
        return port;
      };
      serial.getPorts=async()=>remember?[await prepare({filters:[]})]:[];
      serial.requestPort=prepare;
    },!!(pass%2));
    await p.locator('#benchConnect').click();
    await p.waitForFunction(()=>document.body.hasAttribute('data-picture')||testPort.closed>0);
    const got=await p.evaluate(()=>({picture:document.body.hasAttribute('data-picture'),opened:testPort.opened,
      closed:testPort.closed,commands:testPort.commands}));
    console.log(pass,JSON.stringify(got));
    assert.ok(got.picture);
    assert.equal(got.opened,1);
    assert.equal(got.closed,0);
    assert.equal(got.commands.filter(c=>c==='probe').length,1);
    assert.ok(got.commands.includes('V'));
    await p.locator('#benchVideoLink').click();
    await p.locator('#benchPortEnd').click();
    await p.waitForFunction(()=>testPort.closed===1);
  }
  assert.deepEqual(errors,[]);
  await p.close();
}
(async()=>{
  const app=(await import('../server.mjs')).server().listen(0,'127.0.0.1');
  await once(app,'listening');
  let b;
  try{
    const s=new (await import('../stream.mjs')).Stream(()=>{});
    s.push(await readFile(join(__dirname,'../sample.stream')));
    b=await (process.argv[2]==='webkit'?webkit:chromium).launch();
    await exercise(b,'http://127.0.0.1:'+app.address().port,s.length);
  }finally{await b?.close();app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
