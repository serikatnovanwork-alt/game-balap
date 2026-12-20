import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const MIME = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.json':'application/json' };
const server = http.createServer((req,res)=>{let p=decodeURIComponent((req.url||'/').split('?')[0]);if(p==='/')p='/index.html';let f=path.join(distDir,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(distDir,'index.html');const b=fs.readFileSync(f);res.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Content-Length':b.length,Connection:'close'});res.end(b);});
await new Promise((r)=>server.listen(8938,'0.0.0.0',r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args:[...chromium.args], defaultViewport:{width:640,height:360}, headless:'shell' in chromium ? chromium.headless : true });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8938/?nosplash=1&debug=1', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3000);
await page.evaluate(() => document.querySelector('[data-start]')?.click());

// 1) Poll overlay countdown (DOM query murah) hingga muncul angka, lalu screenshot
let overlaySeen = null;
for (let i = 0; i < 60; i++) {
  const t = await page.evaluate(() => {
    const els = [...document.querySelectorAll('div')].filter((d) => (d.className || '').toString().includes('countdown'));
    return els.map((d) => d.textContent?.trim()).join(',') || null;
  });
  if (t && /[123]|GO/.test(t)) {
    overlaySeen = t;
    await page.screenshot({ path: 'shots/qv2-countdown.png' });
    break;
  }
  await sleep(400);
}

// 2) Realtime: tunggu fase playing, tahan ArrowUp, ukur kenaikan speed & raceTime
for (let i = 0; i < 40; i++) {
  const ph = await page.evaluate(() => window.__apex?.phase);
  if (ph === 'playing') break;
  await sleep(500);
}
await page.keyboard.down('ArrowUp');
await sleep(600);
const s0 = await page.evaluate(() => window.__apex?.cars?.[0]?.speed ?? null);
const t0 = await page.evaluate(() => window.__apex?.raceTimeMs ?? null);
await sleep(3000);
const s1 = await page.evaluate(() => window.__apex?.cars?.[0]?.speed ?? null);
const t1 = await page.evaluate(() => window.__apex?.raceTimeMs ?? null);
await page.keyboard.up('ArrowUp');

// 3) Malam: switch + beri waktu beberapa frame render kecil
await page.evaluate(() => window.__apex.setConfig({ theme: 'night' }));
await sleep(4000);
await page.screenshot({ path: 'shots/qv2-night.png' });

console.log(JSON.stringify({ overlaySeen, speedBefore: s0, speedAfter: s1, dSpeed: (s1 ?? 0) - (s0 ?? 0), raceMsBefore: t0, raceMsAfter: t1, dRaceMs: (t1 ?? 0) - (t0 ?? 0) }));
await browser.close();
server.close();
