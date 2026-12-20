#!/usr/bin/env node
/**
 * Screenshot UI dengan parameter — untuk verifikasi splash & responsivitas.
 * Pakai: node tools/shot-ui.mjs <query> <out-name> <width> <height> [waitMs]
 * Contoh: node tools/shot-ui.mjs "?splash=hold" splash 1600 900 2500
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const [query, outName, wStr, hStr, waitStr] = process.argv.slice(2);
const width = Number(wStr) || 1600;
const height = Number(hStr) || 900;
const waitMs = Number(waitStr) || 9000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  let file = path.join(distDir, urlPath);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(distDir, 'index.html');
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': body.length,
    Connection: 'close',
  });
  res.end(body);
});

const port = 8933;
await new Promise((r) => server.listen(port, '0.0.0.0', r));

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, `--window-size=${width},${height}`],
  defaultViewport: { width, height },
  headless: 'shell' in chromium ? chromium.headless : true,
});

const page = await browser.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource')) logs.push(`[error] ${m.text()}`);
});

await page.goto(`http://127.0.0.1:${port}/${query || ''}`, {
  waitUntil: 'networkidle2',
  timeout: 60000,
});
await new Promise((r) => setTimeout(r, waitMs));

fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const out = path.join(root, 'shots', `${outName || 'ui'}.png`);
await page.screenshot({ path: out });
console.log('Screenshot:', out, `(${width}x${height})`);
console.log(logs.join('\n') || '(console bersih)');
await browser.close();
server.close();
process.exit(0);
