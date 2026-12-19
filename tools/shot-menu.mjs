#!/usr/bin/env node
/**
 * Screenshot harness untuk diagnosa visual build produksi.
 * Pakai: node tools/shot-menu.mjs [plain|clike] [theme]
 *  - plain : static server biasa
 *  - clike : meniru persis server C di launcher (Connection: close, SPA fallback, MIME sama)
 * Output: shots/menu-<mode>.png + log console browser.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const mode = process.argv[2] || 'plain';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf-binary',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath.includes('..') || urlPath.includes('\\')) {
    res.writeHead(400).end('Bad');
    return;
  }
  let file = path.join(distDir, urlPath);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback — PERSIS seperti launcher C
    file = path.join(distDir, 'index.html');
  }
  const ext = path.extname(file).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const body = fs.readFileSync(file);
  const headers = {
    'Content-Type': mime,
    'Content-Length': body.length,
    'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000',
  };
  if (mode === 'clike') headers['Connection'] = 'close';
  res.writeHead(200, headers);
  res.end(body);
});

const port = 8931;
await new Promise((r) => server.listen(port, '0.0.0.0', r));

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
  headless: 'shell' in chromium ? chromium.headless : true,
});

const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()} — ${r.failure()?.errorText}`));
page.on('response', (r) => {
  if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url()}`);
});

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 9000)); // beri waktu GLB & animasi

fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const out = path.join(root, 'shots', `menu-${mode}.png`);
await page.screenshot({ path: out });
console.log('Screenshot:', out);
console.log('--- console log ---');
console.log(logs.join('\n') || '(bersih)');
await browser.close();
server.close();
process.exit(0);
