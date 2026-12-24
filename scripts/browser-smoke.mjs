/** Real Chromium scanner test with synthetic video, simulated lookup and router. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const fixture = resolve('dist/test-video.y4m');
await mkdir('dist', { recursive: true });
const code = '4006381333931';
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const right = (digit) => L[digit].replace(/[01]/g, c => c === '1' ? '0' : '1');
const G = (digit) => [...right(digit)].reverse().join('');
const parity = 'LGLLGG'; // First digit = 4.
const bits = '101' + [...code.slice(1,7)].map((d,i) => parity[i] === 'L' ? L[d] : G(d)).join('')
  + '01010' + [...code.slice(7)].map(right).join('') + '101';
const width = 640, height = 480;
const y = Buffer.alloc(width*height, 235);
for (let row=110; row<370; row++) for (let x=0; x<bits.length; x++) {
  if (bits[x] === '1') y.fill(16, row*width+82+x*5, row*width+82+(x+1)*5);
}
const frame = Buffer.concat([Buffer.from('FRAME\n'),y,Buffer.alloc(width*height/2,128)]);
await writeFile(fixture, Buffer.concat([Buffer.from('YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420jpeg\n'), ...Array(15).fill(frame)]));

let mode = 'off';
let requests = 0;
const routes = new Map([
  ['/module.js', ['dist/pantry-scanner/index.js','text/javascript']],
  ['/style.css', ['dist/pantry-scanner/style.css','text/css']],
  ['/handoff.js', ['src/shared/handoff.js','text/javascript']],
  ['/contract.js', ['src/shared/contract.js','text/javascript']],
  ['/barcode.js', ['src/shared/barcode.js','text/javascript']],
]);
const translations = JSON.parse(await readFile('module/locales/it.json', 'utf8'));
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self'; media-src 'self' blob:; object-src 'none'");
  res.setHeader('permissions-policy','camera=(self), microphone=()');
  res.setHeader('cache-control','no-store');
  if (path === '/') {
    res.setHeader('content-type','text/html');
    return res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><main id="root"></main><script type="module" src="/boot.js"></script>');
  }
  if (path === '/boot.js') {
    res.setHeader('content-type','text/javascript');
    return res.end(`import { render } from '/module.js'; import { startLaunch, consumeResult } from '/handoff.js';
      const controller = new AbortController();
      window.controller = controller; window.result = () => consumeResult(sessionStorage,1);
      const standalone = new URL(location.href).searchParams.has('standalone');
      if(!standalone) startLaunch(sessionStorage,1);
      window.yuvomi = { navigate(path) { controller.abort(); document.body.dataset.route=path; } };
      render(document.querySelector('#root'),{user:{id:1},signal:controller.signal});
      document.body.dataset.ready='true';`);
  }
  if (path === '/i18n.js') {
    res.setHeader('content-type','text/javascript');
    return res.end('const words='+JSON.stringify(translations)+';export const t=k=>words[k.replace("extensions.pantry-scanner.","")]??k;export const getLocale=()=>"it";');
  }
  if (path === '/api/extensions/pantry-scanner/lookup') {
    requests++;
    res.setHeader('content-type','application/json');
    if(mode === 'denied') {res.statusCode=403;return res.end('{}');}
    if(mode === 'unavailable') {res.statusCode=503;return res.end('{}');}
    return res.end(JSON.stringify({ barcode: code, source: mode, suggestion: ['off','local'].includes(mode) ? {name: mode === 'local' ? 'Pasta locale' : 'Pasta test',unit:'g',quantity:500}:{} }));
  }
  if (routes.has(path)) {
    const [file,type]=routes.get(path); res.setHeader('content-type',type); return res.end(await readFile(file));
  }
  res.statusCode=404; res.end();
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+fixture];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args});
  const page=await browser.newPage({viewport:{width:390,height:844},permissions:['camera']});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const load=async (query='')=>{await page.goto(origin+'/'+query); await page.waitForSelector('body[data-ready="true"]');};
  const find=async (barcode=code)=>{await page.getByLabel(translations.barcodeLabel).fill(barcode); await page.getByRole('button',{name:translations.lookup}).click();};
  await load();
  await find('123');
  await page.getByText(translations.invalid,{exact:true}).waitFor();
  assert.equal(requests,0);
  await find();
  await page.getByText('Pasta test',{exact:true}).waitFor();
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:translations.continue,exact:true}).click();
  await page.waitForSelector('body[data-route="/pantry"]');
  assert.deepEqual(await page.evaluate(()=>window.result()),{version:1,barcode:code,source:'off',remember:true,name:'Pasta test',quantity:500,unit:'g'});
  assert.equal(await page.evaluate(()=>window.result()),null);

  // A known local barcode clearly identifies its source, never prompts to
  // save again, and only updates its catalog entry on explicit action.
  mode='local'; await load(); await find();
  await page.getByText(translations.local,{exact:true}).waitFor();
  await page.getByText('Pasta locale',{exact:true}).waitFor();
  assert.equal(await page.getByRole('checkbox').count(),0);
  await page.getByRole('button',{name:translations.continue,exact:true}).click();
  await page.waitForSelector('body[data-route="/pantry"]');
  assert.deepEqual(await page.evaluate(()=>window.result()),{version:1,barcode:code,source:'local',remember:false,name:'Pasta locale',quantity:500,unit:'g'});
  await load(); await find();
  await page.getByText(translations.local,{exact:true}).waitFor();
  await page.getByRole('button',{name:translations.updateCatalog,exact:true}).click();
  assert.equal(await page.getByRole('checkbox',{name:translations.rememberUpdate}).isChecked(),true);
  await page.getByRole('button',{name:translations.continue,exact:true}).click();
  await page.waitForSelector('body[data-route="/pantry"]');
  assert.equal((await page.evaluate(()=>window.result())).remember,true);
  await load(); await find();
  await page.getByText(translations.local,{exact:true}).waitFor();
  await page.getByRole('button',{name:translations.updateCatalog,exact:true}).click();
  await page.getByRole('checkbox',{name:translations.rememberUpdate}).uncheck();
  await page.getByRole('button',{name:translations.continue,exact:true}).click();
  await page.waitForSelector('body[data-route="/pantry"]');
  assert.equal((await page.evaluate(()=>window.result())).remember,false);

  mode='unknown'; await load(); await find();
  await page.getByText(translations.unknown,{exact:true}).waitFor();
  await page.getByRole('button',{name:translations.cancel,exact:true}).click();
  assert.equal(await page.evaluate(()=>window.result()),null);

  mode='off'; await load('?standalone'); await find();
  await page.getByText('Pasta test',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:translations.continue,exact:true}).count(),0);
  mode='denied'; await load(); await find();
  await page.getByText(translations.denied,{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:translations.continue,exact:true}).count(),0);
  mode='unavailable'; await load(); await find();
  await page.getByRole('button',{name:translations.manualContinue,exact:true}).waitFor();
  mode='off'; await load();
  const before=requests;
  await page.getByRole('button',{name:translations.cameraStart,exact:true}).click();
  await page.getByText('Pasta test',{exact:true}).waitFor({timeout:20000});
  assert.equal(requests,before+1);
  assert.equal(await page.locator('video').evaluate(video=>video.srcObject),null);
  // A mobile viewport with actual touch/coarse pointer must begin decoding
  // without a camera-button tap, while the desktop tests above stay manual.
  const mobile = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:['camera']});
  mobile.on('pageerror',e=>errors.push(String(e)));
  const mobileBefore=requests;
  await mobile.goto(origin+'/');
  await mobile.getByText('Pasta test',{exact:true}).waitFor({timeout:20000});
  assert.equal(requests,mobileBefore+1);
  assert.equal(await mobile.locator('video').evaluate(video=>video.srcObject),null);
  await mobile.close();
  assert.deepEqual(errors,[]);
  console.log('Browser scanner OK: manual/invalid, confirmation, local catalog opt-in/update/undo, cancel, standalone, permissions, offline, actual ZXing camera decode and release, mobile auto-start.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(fixture,{force:true});
}
