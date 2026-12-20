#!/usr/bin/env node
/**
 * Audit penuh game: alur title → balap → kamera → pause → tema/sirkuit.
 * Output: shots/audit-*.png + log error console per skenario.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  let file = path.join(distDir, p);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(distDir, 'index.html');
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': body.length, Connection: 'close',
  });
  res.end(body);
});
const port = 8934;
await new Promise((r) => server.listen(port, '0.0.0.0', r));

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
  headless: 'shell' in chromium ? chromium.headless : true,
});

fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const allLogs = [];
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(root, 'shots', `audit-${name}.png`) });
  console.log('shot:', name);
};

const mkPage = async (label) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => allLogs.push(`[${label}][pageerror] ${e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if ((m.type() === 'error' || m.type() === 'warning') && !t.includes('Failed to load resource') && !t.includes('fonts.googleapis')) {
      allLogs.push(`[${label}][${m.type()}] ${t}`);
    }
  });
  await page.goto(`http://127.0.0.1:${port}/?nosplash=1`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 6000));
  return page;
};

// ── Skenario 1: title → balap → kamera-kamera → pause ────────────────────────
{
  const page = await mkPage('race');
  await shot(page, '01-title');

  // Ganti tema malam dulu, screenshot, balikin ke sunset
  await page.click('[aria-pressed]').catch(() => {});
  const themeBtns = await page.$$('button');
  for (const b of themeBtns) {
    const txt = await b.evaluate((el) => el.textContent);
    if (txt === 'Malam') { await b.click(); break; }
  }
  await new Promise((r) => setTimeout(r, 1500));
  await shot(page, '02-title-night');
  for (const b of themeBtns) {
    const txt = await b.evaluate((el) => el.textContent);
    if (txt === 'Sunset') { await b.click(); break; }
  }

  // Mulai balapan
  await page.click('[data-start="true"]');
  await new Promise((r) => setTimeout(r, 1200));
  await shot(page, '03-countdown');
  await new Promise((r) => setTimeout(r, 4500));
  await shot(page, '04-racing-chase');

  // Gas terus supaya mobil jalan
  await page.keyboard.down('ArrowUp');
  await new Promise((r) => setTimeout(r, 3500));
  await shot(page, '05-racing-moving');

  // Siklus kamera: cockpit → chase_close → chase_far → hood
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('KeyC');
  await new Promise((r) => setTimeout(r, 1200));
  await shot(page, '06-camera-cockpit');
  await page.keyboard.down('ArrowUp');
  await new Promise((r) => setTimeout(r, 2500));
  await shot(page, '07-cockpit-moving');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('KeyC');
  await new Promise((r) => setTimeout(r, 900));
  await shot(page, '08-camera-chase-close');
  await page.keyboard.press('KeyC');
  await new Promise((r) => setTimeout(r, 900));
  await shot(page, '09-camera-chase-far');
  await page.keyboard.press('KeyC');
  await new Promise((r) => setTimeout(r, 900));
  await shot(page, '10-camera-hood');

  // Pause modal
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 800));
  await shot(page, '11-pause');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 500));

  // Lihat belakang + drift + nitro visual
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('KeyB');
  await new Promise((r) => setTimeout(r, 900));
  await shot(page, '12-look-back');
  await page.keyboard.up('KeyB');
  await page.keyboard.down('Space');
  await page.keyboard.down('Shift');
  await new Promise((r) => setTimeout(r, 1800));
  await shot(page, '13-drift-nitro');
  await page.keyboard.up('Space');
  await page.keyboard.up('Shift');
  await page.keyboard.up('ArrowUp');
  await page.close();
}

// ── Skenario 2: sirkuit lain + siang + garasi modal ──────────────────────────
{
  const page = await mkPage('circuit');
  const btns = await page.$$('button');
  for (const b of btns) {
    const txt = await b.evaluate((el) => el.textContent);
    if (txt === 'Kyoto Fuji') { await b.click(); break; }
  }
  for (const b of btns) {
    const txt = await b.evaluate((el) => el.textContent);
    if (txt === 'Siang') { await b.click(); break; }
  }
  await new Promise((r) => setTimeout(r, 2500));
  await shot(page, '14-kyoto-day');
  await page.click('[data-open-garage="true"]');
  await new Promise((r) => setTimeout(r, 1500));
  await shot(page, '15-garage-modal');
  await page.close();
}

console.log('── log gabungan ──');
console.log(allLogs.join('\n') || '(bersih)');
await browser.close();
server.close();
process.exit(0);
