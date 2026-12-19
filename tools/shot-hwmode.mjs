#!/usr/bin/env node
/**
 * Uji dengan mode GPU "hardware" (isSoftwareGl=false): shadow ON, antialias ON, DRS aktif.
 * Memalsukan string RENDERER WebGL agar deteksi software-GL tidak memicu.
 * Pakai: node tools/shot-hwmode.mjs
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
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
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
    'Connection': 'close',
  });
  res.end(body);
});

const port = 8932;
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

// Palsukan string renderer GL SEBELUM script game berjalan → isSoftwareGl=false
await page.evaluateOnNewDocument(() => {
  const origGetParameter = WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter = function (p) {
    const r = origGetParameter.call(this, p);
    if (typeof r === 'string' && /swiftshader|angle/i.test(r)) {
      return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    }
    return r;
  };
});

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 12000));

fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
await page.screenshot({ path: path.join(root, 'shots', 'menu-hwmode.png') });
console.log('Screenshot: shots/menu-hwmode.png');
console.log('--- console ---');
console.log(logs.slice(-30).join('\n') || '(bersih)');
await browser.close();
server.close();
process.exit(0);
