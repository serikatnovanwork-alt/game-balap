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
await new Promise((r)=>server.listen(8937,'0.0.0.0',r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args:[...chromium.args], defaultViewport:{width:1600,height:900}, headless:'shell' in chromium ? chromium.headless : true });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:8937/?nosplash=1&debug=1', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3500);
await page.evaluate(() => document.querySelector('[data-start]')?.click());
await sleep(400);

// 1) Countdown overlay capture (angka 3-2-1 muncul ~2,5-5 s setelah start)
await sleep(2600);
await page.screenshot({ path: 'shots/qv-countdown.png' });
const cd = await page.evaluate(() => {
  const overlay = [...document.querySelectorAll('div')].map((d) => d.textContent?.trim()).filter((t) => t === '3' || t === '2' || t === '1' || t === 'GO!');
  return { overlayTexts: overlay.slice(0, 3) };
});

// 2) Realtime check: tahan ArrowUp 2 s → speed harus naik nyata (tanpa slow-motion)
await sleep(3200);
await page.keyboard.down('ArrowUp');
await sleep(500);
const s0 = await page.evaluate(() => window.__apex?.cars?.[0]?.speed ?? null);
await sleep(2000);
const s1 = await page.evaluate(() => window.__apex?.cars?.[0]?.speed ?? null);
await page.keyboard.up('ArrowUp');
const raceTime = await page.evaluate(() => window.__apex?.raceTimeMs ?? null);
const diag = await page.evaluate(() => {
  const e = window.__apex;
  return { phase: e?.phase, countdownTimer: e?.countdownTimer, countdownStep: e?.countdownStep, bodyState: document.body.dataset.state };
});

// 3) Interior kokpit
await page.screenshot({ path: 'shots/qv-cockpit.png' });

// 4) Kecepatan ganti tema (env cache): night → day → night berturut-turut
const t0 = Date.now();
await page.evaluate(() => { window.__apex.setConfig({ theme: 'night' }); window.__apex.setConfig({ theme: 'day' }); window.__apex.setConfig({ theme: 'night' }); });
const tSwitch = Date.now() - t0;
await sleep(800);
await page.screenshot({ path: 'shots/qv-night.png' });

console.log(JSON.stringify({ countdown: cd, speedBefore: s0, speedAfter: s1, raceTimeMs: raceTime, diag, tripleSwitchMs: tSwitch }));
await browser.close();
server.close();
