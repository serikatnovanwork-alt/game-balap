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
await new Promise((r)=>server.listen(8935,'0.0.0.0',r));
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args:[...chromium.args], defaultViewport:{width:1600,height:900}, headless:'shell' in chromium ? chromium.headless : true });
const page = await browser.newPage();
page.on('pageerror', (e)=>console.log('[pageerror]', e.message));
page.on('console', (m)=>{ if(m.type()==='error'&&!m.text().includes('Failed to load resource')) console.log('[console]', m.text()); });
await page.goto('http://127.0.0.1:8935/?nosplash=1&debug=1', { waitUntil:'networkidle2', timeout:60000 });
await new Promise((r)=>setTimeout(r,6000));

const state = async (label) => {
  const s = await page.evaluate(() => {
    const w = window;
    const e = w.__apex;
    return {
      theme: e ? e.config?.theme : '(no engine)',
      appliedEnv: e ? e.appliedEnvTheme : null,
      phase: e ? e.phase : null,
    };
  });
  console.log(label, JSON.stringify(s));
};

await state('awal:');
// klik tombol "Malam" persis seperti TitleScreen
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => x.textContent.trim() === 'Malam');
  if (!b) return 'NOT FOUND';
  b.click();
  return 'clicked';
});
console.log('klik Malam:', clicked);
await new Promise((r)=>setTimeout(r,1000));
await state('t+1s:');
await page.screenshot({ path: path.join(root,'shots','theme-t1.png') });
await new Promise((r)=>setTimeout(r,4000));
await state('t+5s:');
await page.screenshot({ path: path.join(root,'shots','theme-t5.png') });
// balik ke Sunset lalu ke Malam lagi
await page.evaluate(() => { [...document.querySelectorAll('button')].find((x)=>x.textContent.trim()==='Sunset')?.click(); });
await new Promise((r)=>setTimeout(r,1500));
await state('sunset:');
await page.evaluate(() => { [...document.querySelectorAll('button')].find((x)=>x.textContent.trim()==='Malam')?.click(); });
await new Promise((r)=>setTimeout(r,1500));
await state('malam-lagi:');
await page.screenshot({ path: path.join(root,'shots','theme-t7.png') });
await browser.close(); server.close(); process.exit(0);
