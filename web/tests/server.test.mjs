import {test, before, after} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {request} from 'node:http';
import assert from 'node:assert/strict';
import {server,radioRedirect} from '../server.mjs';

const app = server();
let port;
before(async () => {
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  port = app.address().port;
});
after(() => app.close());

function read(path, method='GET', headers={},listenPort=port) {
  return new Promise((resolve, reject) => {
    const req = request({hostname:'127.0.0.1',port:listenPort,method,headers,path}, resp => {
      const chunks = [];
      resp.on('data', data => chunks.push(data));
      resp.on('end', () => resolve({status:resp.statusCode, headers:resp.headers, bytes:Buffer.concat(chunks)}));
    });
    req.on('error',reject);
    req.end();
  });
}
test('the application uses only its static public files', async () => {
  const index = await read('/?lang=es');
  assert.equal(index.status,200);
  assert.match(index.headers['permissions-policy'],/camera=\(\), microphone=\(\)/);
  assert.match(index.bytes.toString(),/script-src 'self'/);
  for (const module of ['app','stream','usb','signal-line','signal-picture','signal-worker','signal-mode','signal-view','signal-packet','signal-ui','capture','monitor','camera','tuner','channel-ui','look','objects','radio/panel','radio/telemetry','radio/telemetry-view','radio/layout','radio/sticks','radio/bench','radio/transmitter','radio/link','radio/protocol','radio/station','radio/drive','radio/arm-switch','radio/arm-texts']) {
    const response = await read('/'+module+'.mjs');
    assert.equal(response.status,200);
    assert.match(response.headers['content-type'],/^text\/javascript/);
  }
  const uvc = await read('/capturadora.html');
  assert.equal(uvc.status,200);
  assert.equal(uvc.headers['permissions-policy'], 'serial=(self), usb=(), camera=(self), microphone=()');
  const file = await read('/sample.stream','HEAD');
  assert.equal(file.status,200);
  assert(+file.headers['content-length']>0);
  assert.equal(file.bytes.length,0);
});
test('keep files, ports, devices and recordings private', async () => {
  for (const path of ['/tests/browser.cjs','/server.mjs','/object-worker.js','/build-model.mjs','/node_modules/','/package-lock.json','/../README.md','/%2e%2e/readme','/dev','/files','//index.html']) {
    assert.equal((await read(path)).status,404);
  }
  assert.equal((await read('/','POST')).status,405);
  assert.equal((await read('/','GET',{Host:'other.example'})).status,403);
  assert.equal((await read('/','GET',{Host:'localhost:'+port})).status,200);
});
test('old monitor bookmarks redirect to the shared radio panel on loopback', async () => {
  const legacy=radioRedirect(port);
  try {
    legacy.listen(0,'127.0.0.1');
    await once(legacy,'listening');
    const p=legacy.address().port;
    const response=await read('/index.html?lang=en&other=ignore','GET',{},p);
    assert.equal(response.status,302);
    assert.equal(response.headers.location,'http://127.0.0.1:'+port+'/?radio=c6&lang=en');
    assert.equal((await read('/','GET',{Host:'other.example'},p)).status,403);
    assert.equal((await read('/app.mjs','GET',{},p)).status,404);
    assert.equal((await read('/','POST',{},p)).status,405);
  } finally { legacy.close(); }
});

test('a link to the server reaches the command-line entry point', {skip:process.platform==='win32'}, () => {
  const temp=mkdtempSync(join(tmpdir(),'esp-fpv-'));
  try {
    const linked=join(temp,'Launch viewer.mjs');
    symlinkSync(fileURLToPath(new URL('../server.mjs',import.meta.url)), linked);
    // A bad port exercises CLI validation without binding a second server.
    const result=spawnSync(process.execPath,[linked], {
      env:{...process.env, ESP_FPV_PORT:'0'}, encoding:'utf8',timeout:5000
    });
    assert.ifError(result.error);
    assert.equal(result.status,1);
    assert.match(result.stderr,/Invalid ESP_FPV_PORT/);
  } finally {
    rmSync(temp,{force:true,recursive:true});
  }
});
