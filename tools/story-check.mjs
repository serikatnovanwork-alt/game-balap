import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const MIME = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.json':'application/json','.mp3':'audio/mpeg' };
const server = http.createServer((req,res)=>{let p=decodeURIComponent((req.url||'/').split('?')[0]);if(p==='/')p='/index.html';let f=path.join(distDir,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(distDir,'index.html');const b=fs.readFileSync(f);res.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Content-Length':b.length,Connection:'close'});res.end(b);});
await new Promise((r)=>server.listen(8941,'0.0.0.0',r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args:[...chromium.args], defaultViewport:{width:960,height:540}, headless:'shell' in chromium ? chromium.headless : true });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:8941/?nosplash=1&debug=1', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3000);

// 1) Judul: tombol MODE CERITA ada?
const btn = await page.evaluate(() => {
  const el = document.querySelector('[data-start-story]');
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
});

// 2) Mulai cerita
await page.evaluate(() => document.querySelector('[data-start-story]')?.click());
await sleep(2500);
await page.screenshot({ path: 'shots/story-01-bab1.png' });
const overlay1 = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="story-cinematic"]');
  return el ? { present: true, text: el.textContent.replace(/\s+/g, ' ').slice(0, 120) } : { present: false };
});

// 3) Majukan waktu cerita cepat-cepat: panggil update direktur via debug? — tidak ada hook,
//    jadi pantau beberapa detik lalu screenshot (subtitle + letterbox harusnya muncul)
await sleep(6000);
await page.screenshot({ path: 'shots/story-02-narasi.png' });
const overlay2 = await page.evaluate(() => {
  const subs = [...document.querySelectorAll('p')].map((p) => p.textContent.trim()).filter((t) => t.length > 10);
  return { subs: subs.slice(0, 2) };
});

// 4) Lewati cerita → harus mulai balapan
await page.evaluate(() => document.querySelector('[data-skip-story]')?.click());
await sleep(3500);
await page.screenshot({ path: 'shots/story-03-skip-race.png' });
const after = await page.evaluate(() => ({
  body: document.body.dataset.state,
  hud: [...document.querySelectorAll('div')].some((d) => d.textContent?.includes('KM/H')),
  storyGone: !document.querySelector('[data-testid="story-cinematic"]'),
}));

console.log(JSON.stringify({ storyButton: btn, overlay1, overlay2, after }));
await browser.close();
server.close();
