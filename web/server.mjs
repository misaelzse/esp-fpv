// Serve only the static viewer on IPv4 loopback. Nothing here opens USB.
import {createServer} from 'node:http';
import {existsSync,realpathSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const types = {html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8', js: 'text/javascript; charset=utf-8', stream: 'application/octet-stream'};
const files = new Set(['index.html', 'viewer.css', 'display.css', 'display.mjs', 'display-link.mjs', 'display-media.mjs', 'app.mjs', 'stream.mjs', 'signal-packet.mjs', 'signal-mode.mjs', 'signal-view.mjs', 'signal-worker.mjs', 'signal-ui.mjs', 'signal-line.mjs', 'signal-picture.mjs', 'color.mjs', 'deinterlace.mjs', 'enlarge.mjs', 'usb.mjs', 'port-reader.mjs', 'capture.mjs', 'sample.stream', 'capturadora.html', 'camera.mjs', 'monitor.mjs', 'tuner.mjs', 'channel-ui.mjs', 'look.mjs', 'objects.mjs', 'objects.stream', 'coco.worker.js',
  'radio/telemetry.mjs','radio/telemetry-view.mjs','radio/telemetry.css',
  'radio/panel.mjs','radio/layout.mjs','radio/sticks.mjs','radio/link.mjs','radio/protocol.mjs','radio/profile.mjs',
  'radio/aux.mjs','radio/transmitter.mjs','radio/bench.mjs','radio/flight.css',
  'radio/station.mjs','radio/drive.mjs','radio/arm-switch.mjs','radio/arm-texts.mjs','radio/station.css']);

export function server() {
  return createServer(async (req, res) => {
    const port = req.socket.localPort;
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'serial=(self), usb=(self), camera=(), microphone=()',
    };
    function error(code) {
      res.writeHead(code, headers);
      res.end();
    }
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)) return error(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return error(405);
    const path = req.url.split('?')[0];
    const name = path === '/' ? 'index.html' : path.slice(1);
    if (!path.startsWith('/') || !files.has(name)) return error(404);
    if (name === 'capturadora.html') {
      headers['Permissions-Policy'] = 'serial=(self), usb=(), camera=(self), microphone=()';
    }
    let file = name;
    if (name === 'coco.worker.js') {
      file = '../build/visor-model/coco.worker.js';
      headers['Content-Security-Policy'] = "default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'none'";
      headers['Permissions-Policy'] = 'serial=(), usb=(), camera=(), microphone=()';
    }
    try {
      const bytes = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, {...headers, 'Content-Type': types[name.split('.').pop()], 'Content-Length': bytes.length});
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (e) {
      error(e.code === 'ENOENT' ? 404 : 500);
    }
  });
}

// Old C6 bookmarks go to the radio panel on the very same origin as video.
// No second UI, serial listener, or forwarded parameters other than language.
export function radioRedirect(port=8785) {
  return createServer((req,res) => {
    const local=req.socket.localPort;
    const deny=code => { res.writeHead(code,{'Cache-Control':'no-store'}); res.end(); };
    if (!['127.0.0.1:'+local,'localhost:'+local].includes(req.headers.host)) return deny(403);
    if (!['GET','HEAD'].includes(req.method)) return deny(405);
    if (!['/','/index.html'].includes(req.url.split('?')[0])) return deny(404);
    const lang=new URL(req.url,'http://localhost').searchParams.get('lang');
    const to='http://127.0.0.1:'+port+'/?radio=c6'+(['en','es'].includes(lang)?'&lang='+lang:'');
    res.writeHead(302,{'Location':to,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    res.end();
  });
}

const entry=process.argv[1];
if (entry && (import.meta.url===pathToFileURL(entry).href ||
              (existsSync(entry) && import.meta.url===pathToFileURL(realpathSync(entry)).href))) {
  const port = Number(process.env.ESP_FPV_PORT || process.env.ESP_DROID_PORT || 8785);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid ESP_FPV_PORT');
  const app = server();
  app.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Puerto ocupado / Port busy · ' + port : error.message);
    process.exitCode = 1;
  });
  app.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + port + '/' + (process.argv.includes('--radio')?'?radio=c6':'');
    if (port===8785) {
      const legacy=radioRedirect(port);
      legacy.on('error',() => console.warn('8786 ocupado / busy · '+url+' · Radio'));
      legacy.listen(8786,'127.0.0.1');
      app.once('close',()=>legacy.close());
    }
    console.log('esp-fpv · ' + url + ' · Ctrl+C');
    if (process.argv.includes('--open') && process.platform === 'darwin') {
      import('node:child_process').then(({execFile}) => execFile('/usr/bin/open', ['-a', 'Google Chrome', url]));
    }
  });
}
