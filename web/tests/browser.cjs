// Run with Playwright on the module path. No physical device or browser grant needed.
const {strict: assert} = require('node:assert');
const fs = require('node:fs/promises');
const path = require('node:path');
const {once} = require('node:events');
const {chromium, webkit} = require('playwright');
const repo = path.resolve(__dirname, '../..');
const out = path.join(repo, 'build/web-tests');
const sample = path.join(repo, 'web/sample.stream');

function fakeDevices({tail,fixture}) {
  let input, reader, writer, timer, port, sample;
  const encode = text => new TextEncoder().encode(text + '\r\n');
  const send = text => input.enqueue(encode(text));
  const state = window.testPort = {
    mode: 'normal', choices: [], commands: [], closed: 0, opened: 0, claims: [],
    freeze() { clearInterval(timer); },
    unplug() { state.freeze(); input.error(Error('removed')); },
    resume() {
      state.freeze();
      const chunk = () => {
        for (let i = 0; i < sample.length; i += 2539) input.enqueue(sample.subarray(i, i+2539));
      };
      chunk();
      timer = setInterval(chunk, 360);
    },
  };
  async function selected(opts, kind) {
    state.choices.push({kind, filters: opts.filters, gesture: navigator.userActivation?.isActive});
    if (state.mode === 'cancel') throw new DOMException('Cancelled', 'NotFoundError');
    sample = fixture ? Uint8Array.from(atob(fixture), c=>c.charCodeAt(0)) : new Uint8Array(await (await fetch('/sample.stream')).arrayBuffer());
    // The simulation stream ends mid-packet. Supply two full frames on each tick.
    sample = sample.slice(0, sample.length - tail);
    const readable = new ReadableStream({
      start(controller) { input = controller; },
      cancel() { state.freeze(); },
    });
    let tuned = 'R5';
    const freq = {R5:5806, A5:5785, A6:5765, R4:5769, R7:5880};
    const announce = () => {
      // Match the periodic gain=70 heartbeat already in sample.stream.
      if (state.mode === 'gain' && tuned === 'A6') return send('FIELD_DIAG t=2 freq=5765 gain=70');
      send('STATUS channel='+tuned+' freq='+freq[tuned]+' afc_locked=1 video=1 signal=73');
    };
    const writable = new WritableStream({
      write(bytes) {
        const c = String.fromCharCode(...bytes);
        state.commands.push(c);
        if (state.mode === 'write-failed') throw Error('failed');
        if (c === 'T') {
          announce();
          if (state.mode === 'already') {
            send('USBVIDEO on 320x288/240 4bit');
            state.resume();
          } else send('USBVIDEO off depth=4bit');
        } else if (c === 'V' && state.commands.at(-2) === 'T') {
          if (state.mode === 'refused') return send('USBVIDEO refused memory need=1234 free=128');
          send('USBVIDEO on 320x288/240 4bit');
          state.resume();
        } else if (c === 'b' || c === 'c') {
          if (state.mode === 'hold') return;
          tuned = c === 'b' ? 'A5' : 'A6';
          send('[CHANNEL] '+tuned+' '+freq[tuned]+' MHz');
          announce();
        } else if (c === 's') {
          send('SCAN candidate R4 5769 MHz video=88 offset_khz=350 quality=81 PAL');
          send('SCAN candidate R7 5880 MHz video=70 offset_khz=-600 quality=46 PAL');
          send('SCAN candidate F8 5880 MHz video=68 offset_khz=-600 quality=42 PAL');
          tuned='R4';
          send('SCAN result=found channel=R4');
          announce();
        }
      },
    });
    const start = () => {
      state.opened++;
      send('ESP-ROM:esp32c3');
      if (state.mode !== 'unknown') send('HB t_s=4 stage=live gain=70 menu=0 startup=0 busy=0');
    };
    if (kind === 'serial') {
      return {
        getInfo() { return {usbVendorId: 0x303a, usbProductId: 0x1001}; },
        async open(settings) { state.settings = settings; start(); },
        readable, writable,
        async close() {
          state.freeze();
          if (readable.locked || writable.locked) throw Error('locked');
          state.closed++;
        },
      };
    }
    reader = readable.getReader();
    writer = writable.getWriter();
    port = {
      vendorId: 0x303a, productId: 0x1001,
      async open() { start(); },
      async selectConfiguration(n) {
        if (n !== 1) throw Error('config');
        const alternate = (interfaceNumber, interfaceClass) => ({interfaceNumber, alternate: {interfaceClass, endpoints: [
          {type:'bulk', direction:'out', endpointNumber:3}, {type:'bulk', direction:'in', endpointNumber:2}
        ]}});
        this.configuration = {interfaces: [alternate(0, 2), alternate(2, 255)]};
        if (state.mode !== 'nocdc') this.configuration.interfaces.push(alternate(1, 10));
      },
      async claimInterface(id) { state.claims.push(id); },
      async transferIn(ep) {
        if (ep !== 2) throw Error('wrong endpoint');
        const {value} = await reader.read();
        if (!value) throw Error('disconnected');
        const data = new Uint8Array(value.length + 9);
        data.set(value, 7);
        return {status: 'ok', data: new DataView(data.buffer, 7, value.length)};
      },
      async transferOut(ep, bytes) {
        if (ep !== 3) throw Error('wrong endpoint');
        await writer.write(bytes);
        return {status:'ok', bytesWritten: bytes.byteLength};
      },
      async close() {
        state.freeze();
        await reader.cancel().catch(() => {});
        state.closed++;
      },
    };
    return port;
  }
  Object.defineProperty(navigator, 'serial', {value: {requestPort: opts => selected(opts, 'serial')}, configurable:true});
  Object.defineProperty(navigator, 'usb', {value: {requestDevice: opts => selected(opts, 'usb')}, configurable:true});
}

async function run(which, url) {
  const browser = await ({chromium, webkit})[which].launch();
  const errors = [], requests = [];
  try {
    const page = await browser.newPage({viewport:{width:1280,height:820},acceptDownloads:true});
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => requests.push(r.url()));
    page.on('console', m => {if (m.type() === 'error') errors.push(m.text());});
    // WebKit's screenshot injector inserts an inline style forbidden by this viewer.
    // Keep the full behavior and geometry suite under CSP on both engines.
    const shot = (name) => which !== 'webkit' && page.screenshot({path: path.join(out, which + '-' + name + '.png'), fullPage:true, caret:'initial', animations:'allow'});
    const phase = name => page.waitForFunction(n => document.body.dataset.state === n, name);
    const field = id => page.locator('#'+id).textContent();
    const click = id => page.locator('#'+id).click();
    const state = key => page.evaluate(k => testPort[k], key);
    const mode = value => page.evaluate(v => {testPort.mode = v;}, value);
    const fit = async (width,height) => {
      await page.setViewportSize({width,height});
      const errors = await page.evaluate(() => {
        const errors = [];
        const rect = q => document.querySelector(q).getBoundingClientRect();
        if (document.documentElement.scrollWidth > innerWidth) errors.push('page overflow');
        const visible = [...document.querySelectorAll('#screen button, #screen a, #warning, .channel, .status, .fps')]
          .filter(el => el.getClientRects().length > 0);
        for (const [index,el] of visible.entries()) {
          const {left,right,top,bottom,width,height} = el.getBoundingClientRect();
          const label = el.id || el.className;
          if (el.matches('button,a') && (width < 43.99 || height < 43.99)) errors.push(label+' smaller than 44px');
          if (left < -1 || top < -1 || right > innerWidth+1 || bottom > innerHeight+1)
            errors.push(label + ' outside viewport ' + [left,top,right,bottom]);
          if (el.matches('button,a') && !el.contains(document.elementFromPoint(left+width/2,top+height/2)))
            errors.push(label + ' unreachable');
          for (const item of visible.slice(index+1)) {
            const r = item.getBoundingClientRect();
            if (left < r.right-1 && r.left < right-1 && top < r.bottom-1 && r.top < bottom-1)
              errors.push(label + ' overlaps ' + (item.id || item.className));
          }
        }
        if (document.body.hasAttribute('data-picture')) {
          if (document.elementFromPoint(innerWidth/2,innerHeight/2)?.id !== 'picture') errors.push('center blocked');
          const record = rect('#record'), photo = rect('#photo'), image = rect('#imageButton');
          const canRecord = !!(window.MediaRecorder && document.querySelector('#picture').captureStream);
          if (canRecord !== !!record.width) errors.push('recording control does not match browser support');
          const order = canRecord ? [photo,record,image] : [photo,image];
          const picture = rect('#picture');
          const below = innerHeight-picture.height >= 304;
          const sides = innerWidth-picture.width >= 136;
          const axis = below ? 'left' : 'top';
          if (order.slice(1).some((r,i) => order[i][axis] >= r[axis])) errors.push('unexpected control order');
          const first = document.body.hasAttribute('data-radio') ? '#channelButton' : '#settings';
          if (rect(first).right >= photo.left && rect(first).bottom >= photo.top)
            errors.push('left controls misplaced');
          for (const key of document.querySelectorAll('#videoControls button')) {
            if (!key.getClientRects().length) continue;
            const icon = key.querySelector('i').getBoundingClientRect();
            const box = key.getBoundingClientRect();
            if (below && box.top < picture.bottom-1) errors.push(key.id+' not below the picture');
            if (sides && box.right > picture.left+1 && box.left < picture.right-1) errors.push(key.id+' crosses side band');
            if (!below && !sides && (icon.left < picture.left-1 || icon.right > picture.right+1 ||
                icon.top < picture.top-1 || icon.bottom > picture.bottom+1)) errors.push(key.id+' outside the picture');
          }
          if (rect('#stopSlot').top >= photo.top || rect('#stopSlot').left > innerWidth/2) errors.push('exit misplaced');
        }
        return errors;
      });
      assert.deepEqual(errors, [], which+' '+width+'x'+height+' '+errors.join(', '));
    };
    const {Stream} = await import('../stream.mjs');
    const decoder = new Stream(() => {});
    decoder.push(await fs.readFile(sample));
    const fixture = url.startsWith('file:') ? (await fs.readFile(sample)).toString('base64') : null;
    await page.addInitScript(fakeDevices, {tail:decoder.length, fixture});
    await page.goto(url);
    await phase('idle');
    const accent = await page.evaluate(() => [
      getComputedStyle(document.querySelector('#connect')).backgroundColor,
      getComputedStyle(document.querySelector('.brand svg')).color,
      getComputedStyle(document.querySelector('#steps li'),'::before').color,
    ]);
    assert.deepEqual(accent, Array(3).fill('rgb(255, 196, 90)'));
    assert(await page.locator('#steps').isVisible());
    assert(await page.locator('#help').isHidden());
    await shot('desktop');
    assert(await page.locator('.dock').isHidden());
    assert(await page.locator('#drawer').isHidden());
    await click('settings');
    assert(await page.locator('#drawer').isVisible());
    assert.equal(await page.locator('#drawer h2').textContent(),'Ajustes del visor');
    await shot('drawer');
    assert.equal(await page.locator('#colors').inputValue(),'cyan');
    await page.selectOption('#colors','green');
    assert.equal(await page.locator('body').getAttribute('data-colors'),'green');
    await page.selectOption('#colors','amber');
    assert.equal(await page.locator('body').getAttribute('data-colors'),'amber');
    if (!fixture) assert.equal(await page.evaluate(() => localStorage.getItem('esp-droid.colors')), 'amber');
    await page.selectOption('#colors','mixed');
    await page.keyboard.press('Escape');
    assert(await page.locator('#drawer').isHidden());
    await fit(667,375);
    assert((await page.locator('.receiverArt').boundingBox()).height > 180);
    await shot('landscape-idle');
    await fit(568,320);
    await fit(480,320);
    await fit(320,568);
    await shot('small');
    await fit(320,650);
    await shot('compact');
    await fit(390,844);
    await shot('phone');
    await click('sample');
    await phase('sample');
    await page.waitForFunction(() => Number(document.getElementById('rows').textContent)>1730);
    assert.equal(await field('damaged'),'0');
    assert.equal(await field('dimensions'),'320 × 288');
    assert.equal(await field('source'),'Simulación');
    const lamp = () => page.locator('.status i').evaluate(el => getComputedStyle(el).backgroundColor);
    assert.equal(await lamp(),'rgb(255, 138, 76)');
    assert.equal(await page.locator('#photo').isEnabled(),true);
    await shot('phone-video');
    assert.equal(await field('tuned'),'R1 · 5658 MHz');
    // The direct display shortcut and the Image menu must stay in sync.
    await page.locator('#quickFit').press('Enter');
    assert.equal(await page.locator('#fitButton').getAttribute('aria-pressed'),'true');
    assert.equal((await page.locator('#picture').boundingBox()).height,844);
    assert.equal(await field('dimensions'),'320 × 288');
    assert.equal(await page.locator('#quickFit').innerText(),'Ver todo');
    await page.locator('#quickFit').press('Space');
    assert.equal(await page.locator('#fitButton').getAttribute('aria-pressed'),'false');
    await click('channelButton');
    await shot('phone-channels');
    await click('saveChannel');
    assert.equal(await page.locator('#favoriteList button').first().getAttribute('data-channel'),'R1');
    assert.equal(await field('tuned'),'R1 · 5658 MHz');
    assert.equal(await page.locator('#bands button').count(),6);
    assert.equal(await page.locator('#channelGrid button').count(),8);
    await page.locator('#bands button').nth(5).click();
    assert.equal(await field('tuned'),'R1 · 5658 MHz');
    assert.equal(await page.locator('#channelGrid button').last().getAttribute('aria-label'),'L8 · 5621 MHz');
    await click('closeRadio');
    await click('imageButton');
    await click('gridButton');
    await click('closeImage');
    assert(await page.locator('#gridLines').isVisible());
    assert(await page.locator('#switcher').isHidden());
    assert(await page.locator('#stopSlot #sample').isVisible());
    await click('picture');
    assert(await page.locator('#settings').isHidden());
    assert(await page.locator('#gridLines').isHidden());
    assert(await page.locator('#photo').isHidden());
    assert(await page.locator('#quickFit').isHidden());
    assert(await page.locator('#warning').isVisible());
    assert(await page.locator('#source').isVisible());
    await page.keyboard.press('Escape');
    assert(await page.locator('#settings').isVisible());
    assert(await page.locator('#gridLines').isVisible());
    await click('imageButton');
    await click('gridButton');
    await click('closeImage');
    await click('settings');
    await shot('phone-drawer');
    await click('closeDrawer');
    for (const [width,height] of [[320,568],[320,600],[390,844],[768,1024],[480,320],[568,320],[667,375],[844,390],[820,600],[1440,900],[1280,820]]) {
      await fit(width,height);
      const rect=await page.locator('#picture').boundingBox();
      assert(Math.abs(rect.width/rect.height - 4/3) < .003);
      assert(Math.abs(rect.width-Math.min(width,height*4/3))<2,JSON.stringify(rect));
      if (width===667) await shot('landscape-video');
    }
    if (which === 'chromium' && await page.locator('#fullscreen').isVisible()) {
      await click('fullscreen');
      await page.waitForFunction(()=>document.fullscreenElement?.id==='screen');
      await click('settings');
      assert(await page.locator('#drawer').isVisible());
      await click('closeDrawer');
      await click('fullscreen');
      await page.waitForFunction(()=>!document.fullscreenElement);
    }
    await fit(320,700);
    await fit(375,780);
    await fit(820,600);
    await fit(885,660);
    await fit(1280,820);
    await shot('desktop-video');
    await click('openChannel');
    await shot('channels');
    await page.locator('#channelGrid button').nth(1).click();
    await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='R2 · 5695 MHz');
    await page.waitForSelector('#picture:visible');
    await click('findButton');
    assert.equal(await field('levelLabel'),'Señal simulada');
    assert((+await field('finderValue'))>0);
    await shot('finder');
    if (which === 'chromium') {
      await click('beep');
      assert(await page.locator('#beep').isChecked());
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#radioDrawer',{state:'hidden'});
    assert(!(await page.locator('#beep').isChecked()));
    await click('scanButton');
    await phase('scanning');
    assert(await page.locator('#picture').isHidden());
    assert(await page.locator('#channelButton').isDisabled());
    await shot('scanning');
    await page.waitForSelector('#resultsView:visible');
    assert.equal(await page.locator('#results button').count(),2);
    assert.equal(await field('tuned'),'R4 · 5769 MHz');
    await shot('results');
    await click('allChannels');
    await click('lastScan');
    await page.locator('#results button').last().click();
    await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='R7 · 5880 MHz');
    await page.waitForSelector('#picture:visible');
    assert.deepEqual(await state('choices'),[]);
    await click('settings');
    await page.click('#language [lang=en]');
    await click('closeDrawer');
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    assert.equal(await field('state'),'Test without a board');
    const [photo] = await Promise.all([page.waitForEvent('download'),click('photo')]);
    const pic = await fs.readFile(await photo.path());
    assert.equal(pic.subarray(1,4).toString(),'PNG');
    assert.equal(pic.readUInt32BE(16),320);
    assert.equal(pic.readUInt32BE(20),288);
    if (which === 'chromium') {
      await click('record');
      await page.waitForSelector('#record[aria-pressed=true]');
      assert(await page.locator('#scanButton').isDisabled());
      await click('channelButton');
      assert(await page.locator('#favoriteList button').first().isDisabled());
      await click('closeRadio');
      await click('picture');
      assert(await page.locator('#record').isVisible());
      assert(await page.locator('#photo').isHidden());
      await click('picture');
      await page.waitForFunction(()=>/0:0[1-9]/.test(document.querySelector('#record').textContent));
      const [clip] = await Promise.all([page.waitForEvent('download'),click('record')]);
      const file = path.join(out, 'test-video' + path.extname(clip.suggestedFilename()));
      await clip.saveAs(file);
      assert((await fs.stat(file)).size>500);
      console.log(which, 'photo and recorded sample', file);
    }
    assert.deepEqual(await state('choices'), []);
    await click('sample');
    await phase('idle');
    assert(await page.locator('#actions #sample').isVisible());
    assert(await page.locator('#cameraLink').isVisible());
    await page.locator('#fileInput').setInputFiles(sample);
    await phase('ended');
    assert.equal(await field('rows'),'845');
    assert.equal(await field('damaged'),'0');
    assert.equal(await field('state'),'End of file');
    assert(await page.locator('#channelButton').isHidden());
    assert(await page.locator('#signalButton').isHidden());
    const pixels = () => page.locator('#picture').evaluate(canvas => canvas.toDataURL());
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
    const original = await pixels();
    await click('gridButton');
    await click('fitButton');
    const filled = await page.locator('#picture').boundingBox();
    assert(filled.width >= 1279 && filled.height >= 819 && Math.abs(filled.width/filled.height - 4/3) < .003);
    await click('imageButton');
    assert(await page.locator('#monochrome').isHidden());
    await page.locator('#contrast').press('ArrowRight');
    assert.equal(await field('contrastValue'),'101%');
    const filter = () => page.locator('#picture').evaluate(el => getComputedStyle(el).filter);
    assert.notEqual(await filter(),'none');
    assert.equal(await pixels(),original);
    await shot('image');
    await page.locator('[data-palette="color"]').click();
    await page.check('#autoContrast');
    await page.check('#denoise');
    assert(await page.locator('#processed').isVisible());
    assert(await page.locator('#colorNote').isVisible());
    await shot('image-color');
    await click('closeImage');
    const [clean] = await Promise.all([page.waitForEvent('download'),click('photo')]);
    const saved = await fs.readFile(await clean.path());
    assert.equal(await pixels(),original);
    const different = await page.evaluate(async url => {
      const image = new Image();
      image.src=url;
      await image.decode();
      const frame = document.createElement('canvas');
      const raw = document.querySelector('#picture');
      frame.width=image.naturalWidth;
      frame.height=image.naturalHeight;
      if (frame.width !== raw.width || frame.height !== raw.height) throw Error('Export changed the dimensions');
      const ctx=frame.getContext('2d');
      ctx.drawImage(image,0,0);
      const data=ctx.getImageData(0,0,frame.width,frame.height).data;
      const input=raw.getContext('2d').getImageData(0,0,frame.width,frame.height).data;
      return data.reduce((count,v,i)=>count+Number(v!==input[i]),0);
    },'data:image/png;base64,'+saved.toString('base64'));
    assert.equal(different,0,'Displayed effects changed the pixel values in the PNG');
    await click('imageButton');
    await page.locator('[data-palette="night"]').click();
    assert(await page.locator('#colorNote').isHidden());
    const rgb = await page.locator('#processed').evaluate(el => {
      const data = el.getContext('2d').getImageData(0,0,el.width,el.height).data;
      return data.some((value,idx)=>idx%4===1 && value>data[idx-1] && value>data[idx+1]);
    });
    assert(rgb);
    await click('resetImage');
    assert(await page.locator('#processed').isHidden());
    assert(!(await page.locator('#autoContrast').isChecked()));
    assert(!(await page.locator('#denoise').isChecked()));
    assert.equal(await filter(),'none');
    await click('closeImage');
    assert.equal(await page.locator('#fitButton').getAttribute('aria-pressed'),'false');
    assert(await page.locator('#gridLines').isHidden());
    await click('openFile');
    await phase('idle');
    await page.locator('#fileInput').setInputFiles({name:'bad.stream',mimeType:'application/octet-stream',buffer:Buffer.from('USBVIDEO off depth=4bit\n')});
    await page.waitForSelector('#notice:not([hidden])');
    assert.match(await field('notice'),/no valid/);
    assert.deepEqual(await state('commands'),[]);
    await click('settings');
    await page.click('#language [lang=es]');
    await click('closeDrawer');
    await mode('cancel'); await click('connect'); await phase('idle');
    assert.equal(await state('opened'),0);
    await mode('unknown'); await click('connect'); await phase('identify');
    assert(await page.locator('.hud .readout').isHidden());
    const originalSize=page.viewportSize();
    for (const [width,height] of [[320,568],[568,320],[390,844]]) await fit(width,height);
    await shot('identify');
    await page.setViewportSize(originalSize);
    assert.equal(await page.locator('#sample').isEnabled(),false);
    await click('connect'); await phase('idle');
    assert.deepEqual(await state('commands'),[]);
    assert.equal(await state('closed'),1);
    await mode('normal'); await click('connect'); await phase('video');
    await page.waitForSelector('#picture:visible');
    assert.deepEqual(await state('commands'),['T','V']);
    assert.equal((await state('settings')).baudRate,115200);
    assert.equal(await field('tuned'),'R5');
    assert.equal(await page.locator('#channelButton span').textContent(),'Más');
    assert(await page.locator('#findButton').isHidden());
    assert.equal(await field('source'),'USB');
    await require('./with-video.cjs')(page,shot,'c3');
    assert.deepEqual(await state('commands'),['T','V']);
    assert.equal(await lamp(),'rgb(74, 222, 128)');
    await click('settings');
    const opens = await state('opened');
    await page.click('#language [lang=en]');
    assert.equal(await field('state'),'Receiving video');
    assert.equal(await field('tuned'),'R5');
    assert.equal(await page.locator('#channelButton span').textContent(),'More');
    assert.equal(await page.locator('#connect').getAttribute('title'),'Disconnect');
    await page.click('#language [lang=es]');
    assert.equal(await field('state'),'Recibiendo video');
    assert.equal(await state('opened'),opens);
    assert.deepEqual(await state('commands'),['T','V']);
    await page.selectOption('#colors','cyan');
    assert.equal(await lamp(),'rgb(102, 221, 250)');
    await page.selectOption('#colors','amber');
    assert.equal(await lamp(),'rgb(255, 196, 90)');
    await click('closeDrawer');
    assert.equal(await page.evaluate(()=>document.querySelector('#picture').getContext('2d').getImageData(0,0,320,288).data.some((v,i)=>i%4===0&&v>100)),true);
    await page.evaluate(()=>testPort.freeze());
    await phase('noSignal');
    assert.equal(await page.locator('#picture').isVisible(),false);
    assert.equal(await lamp(),'rgb(255, 138, 76)');
    assert.equal(await page.locator('#photo').isEnabled(),false);
    await shot('no-signal');
    await page.evaluate(()=>testPort.resume());
    await phase('video');
    await page.waitForSelector('#picture:visible');
    await page.evaluate(()=>testPort.unplug());
    await phase('idle');
    assert.match(await field('notice'),/cortó/);
    await click('settings');
    await page.click('#language [lang=en]');
    assert.match(await field('notice'),/USB disconnected/);
    await page.click('#language [lang=es]');
    await click('closeDrawer');
    assert.deepEqual(await state('commands'),['T','V']);
    await click('connect'); await phase('video');
    await click('connect'); await phase('idle');
    assert.deepEqual(await state('commands'),['T','V','T','V','V']);
    assert.equal(await state('closed'),3);
    await click('settings');
    await page.selectOption('#transport','usb');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#drawer').isVisible(),false);
    await mode('nocdc'); await click('connect'); await phase('idle');
    assert.match(await field('notice'),/interfaz/);
    assert.deepEqual(await state('claims'),[]);
    await mode('already'); await click('connect'); await phase('video');
    assert.equal(await field('standard'),'PAL · 4 bits');
    await click('connect'); await phase('idle');
    assert.deepEqual(await state('commands'),['T','V','T','V','V','T']);
    assert.deepEqual(await state('claims'),[1]);
    await mode('refused'); await click('connect'); await phase('refused');
    await click('connect'); await phase('idle');
    assert.deepEqual((await state('commands')).slice(6),['T','V']);
    await mode('write-failed'); await click('connect'); await phase('idle');
    assert.match(await field('notice'),/cortó/);
    await mode('normal'); await click('connect'); await phase('video');
    await click('connect'); await phase('idle');
    assert.deepEqual((await state('commands')).slice(8),['T','T','V','V']);
    assert.deepEqual(await state('claims'),[1,1,1,1]);
    for (const transport of ['serial','usb']) {
      const first = (await state('commands')).length;
      await click('settings');
      await page.selectOption('#transport',transport);
      await click('closeDrawer');
      await click('connect');
      await phase('video');
      await page.waitForSelector('#picture:visible');
      assert.equal(await field('strength'),'73');
      assert.equal(await page.locator('#signalButton').innerText(),'73/100');
      assert.match(await page.locator('#signalButton').getAttribute('aria-label'),/Señal del receptor 73 de 100/);
      await click('signalButton');
      await page.waitForSelector('#finderView:visible');
      assert.equal(await field('finderValue'),'73');
      assert.equal(await page.locator('#meter').getAttribute('aria-valuetext'),'73 de 100');
      await click('closeRadio');
      await click('channelButton');
      await page.locator('#bands button').nth(1).click();
      // Browsing band A must still save R5, the last confirmed channel.
      assert.equal(await page.locator('#saveChannel').getAttribute('aria-label'),'Guardar R5 · 5806 MHz');
      await click('saveChannel');
      assert(await page.locator('#favoriteList [data-channel=R5]').isVisible());
      await click('saveChannel');
      assert.equal(await page.locator('#favoriteList [data-channel=R5]').count(),0);
      assert.deepEqual((await state('commands')).slice(first),['T','V']);
      if (transport === 'serial') {
        await mode('gain');
        await page.locator('#channelGrid button').nth(5).click();
      }
      else await page.locator('#favoriteList [data-channel=A6]').click();
      await page.waitForFunction(()=>document.querySelector('#tuned').textContent==='A6');
      if (transport === 'serial') {
        await page.waitForSelector('#strength[data-estimated]');
        assert.equal(await field('strength'),'17');
        assert.match(await page.locator('#signalButton').getAttribute('aria-label'),/estimada por ganancia 17 de 100/);
        await mode('normal');
        await click('channelButton');
        await click('saveChannel');
        await click('closeRadio');
      }
      assert.deepEqual((await state('commands')).slice(first),['T','V','b','c']);
      await page.evaluate(()=>testPort.freeze());
      await phase('noSignal');
      assert(await page.locator('#scanButton').isEnabled());
      await click('scanButton');
      await page.waitForSelector('#stopSearch:visible');
      assert(await page.locator('#radioDrawer').isHidden());
      assert.equal(await field('screenTitle'),'Buscando…');
      assert(await page.locator('#searchProgress').isVisible());
      assert.equal(await field('tuned'),'R4');
      assert(await page.locator('#tuned').isHidden());
      assert.equal(await field('state'),'Probando R4');
      await click('channelButton');
      await page.waitForSelector('#stopSearch',{state:'hidden'});
      await click('lastScan');
      await page.waitForSelector('#resultsView:visible');
      assert.equal(await page.locator('#results button').count(),2);
      await click('closeRadio');
      await page.evaluate(()=>testPort.resume());
      await phase('video');
      await mode('hold');
      await click('channelButton');
      await page.locator('#channelGrid button').nth(6).click();
      await phase('tuning');
      assert(await page.locator('#picture').isHidden());
      assert(await page.locator('#scanButton').isDisabled());
      await page.evaluate(()=>testPort.unplug());
      await phase('idle');
      assert.deepEqual((await state('commands')).slice(first),['T','V','b','c','s','c']);
      assert(await page.locator('#radioDrawer').isHidden());
      assert(await page.locator('#channelButton').isHidden());
      await mode('normal');
    }
    const chosen = await state('choices');
    assert(chosen.every(c=>c.gesture!==false && c.filters.length===1));
    assert.deepEqual(chosen[0].filters,[{usbVendorId:0x303a,usbProductId:0x1001}]);
    assert.deepEqual(chosen.at(-1).filters,[{vendorId:0x303a,productId:0x1001}]);
    assert.equal(await state('opened'),await state('closed'));
    await page.goto(url+'?lang=en&demo=channels');
    await page.waitForSelector('#channelsView:visible');
    assert.equal(await field('radioTitle'),'Channels');
    assert.equal(await field('radioSource'),'Simulation · R1 · 5658 MHz');
    assert.deepEqual(await state('choices'),[]);
    await click('closeRadio');
    await click('sample');
    await phase('idle');
    const unsupported = await browser.newPage();
    unsupported.on('pageerror', e => errors.push(String(e)));
    unsupported.on('request', r => requests.push(r.url()));
    await unsupported.addInitScript(() => {
      for (const key of ['serial','usb']) Object.defineProperty(navigator,key,{value:undefined,configurable:true});
    });
    await unsupported.goto(url+'?lang=en');
    await unsupported.waitForSelector('body[data-state=idle]');
    assert.equal(await unsupported.locator('#connect').isDisabled(),true);
    assert.match(await unsupported.locator('#help').textContent(),/unavailable/);
    await unsupported.click('#sample');
    await unsupported.waitForSelector('#picture:visible');
    assert.match(await unsupported.locator('#advice').textContent(),/unavailable/);
    await unsupported.close();
    assert.deepEqual(requests.filter(u=>!u.startsWith(url)&&!u.startsWith('data:')), []);
    assert.deepEqual(errors,[]);
    console.log(which, 'OK · local playback, language, photo, layout, channel selection, scan, finder, serial, USB, wrong firmware, no signal, lost cable, reconnect, failed write and no USB');
  } finally {
    if (errors.length) console.error(errors.slice(0,10));
    await browser.close();
  }
}

(async () => {
  await fs.mkdir(out,{recursive:true});
  if (process.env.PORTABLE === '1') {
    const file = require('node:url').pathToFileURL(path.join(repo,'build/visor-usb/index.html')).href;
    for (const engine of process.argv.length>2 ? process.argv.slice(2) : ['chromium','webkit']) await run(engine,file);
    return;
  }
  const {server} = await import('../server.mjs');
  const app = server().listen(0,'127.0.0.1');
  await once(app,'listening');
  try {
    for (const engine of process.argv.length>2 ? process.argv.slice(2) : ['chromium','webkit']) {
      await run(engine, 'http://127.0.0.1:' + app.address().port + '/');
    }
  } finally { app.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
