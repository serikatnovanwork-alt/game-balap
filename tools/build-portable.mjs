#!/usr/bin/env node
/**
 * Apex Horizon — Portable Windows .exe Builder
 * ============================================
 * 1. Cross-compile desktop/launcher.c → PE Windows (zig cc, target x86_64-windows-gnu).
 * 2. Kemas seluruh isi dist/ ke dalam arsip APEXPKG dan APPEND ke badan exe.
 * 3. Hasil: release/ApexHorizon.exe — satu file portable, double-click untuk main.
 *
 * Pemakaian: node tools/build-portable.mjs   (atau: npm run build:portable)
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zig = path.join(root, 'node_modules', '@zigc', 'linux-x64', 'bin', 'zig');
const distDir = path.join(root, 'dist');
const releaseDir = path.join(root, 'release');
const rawExe = path.join(releaseDir, 'ApexHorizon-raw.exe');
const outExe = path.join(releaseDir, 'ApexHorizon.exe');

// ── 1. Pastikan game sudah di-build ──────────────────────────────────────────
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html tidak ada — jalankan `npm run build` dulu.');
  process.exit(1);
}
if (!fs.existsSync(zig)) {
  console.error('Zig tidak ditemukan — jalankan `npm install` dulu.');
  process.exit(1);
}
fs.mkdirSync(releaseDir, { recursive: true });

// ── 2. Cross-compile launcher ────────────────────────────────────────────────
console.log('› Meng-compile launcher (zig cc → x86_64-windows-gnu)...');
const cc = spawnSync(zig, [
  'cc',
  '-target', 'x86_64-windows-gnu',
  '-O2',
  '-mwindows',
  '-municode',
  '-Wl,--subsystem,windows',
  '-s',
  path.join(root, 'desktop', 'launcher.c'),
  '-o', rawExe,
  '-lws2_32', '-lshell32', '-luser32', '-lgdi32',
], { stdio: 'inherit' });
if (cc.status !== 0) {
  console.error('Compile launcher gagal.');
  process.exit(1);
}

// ── 3. Kumpulkan file dist/ ─────────────────────────────────────────────────
/** @returns {string[]} path relatif posix */
function walk(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

const relFiles = walk(distDir).sort();
console.log(`› Mengemas ${relFiles.length} file game...`);

// ── 4. Susun arsip APEXPKG ──────────────────────────────────────────────────
// Layout: [blok data][tabel entri][footer 32B]
// Entri: u32 pathLen | path utf8 | u64 offset(dari dataStart) | u64 size
// Footer: "APEXPKG1" | u64 dataStart | u64 tableOffset | u64 count
const blobs = [];
const entries = [];
let offset = 0;
for (const rel of relFiles) {
  const data = fs.readFileSync(path.join(distDir, rel));
  const stored = '/' + rel; // path di server selalu diawali '/'
  entries.push({ path: Buffer.from(stored, 'utf8'), offset, size: data.length });
  blobs.push(data);
  offset += data.length;
}
const dataStart = fs.statSync(rawExe).size; // offset absolut = peSize + relatif
const tableChunks = [];
let tableSize = 0;
for (const e of entries) {
  const head = Buffer.alloc(4 + e.path.length + 16);
  head.writeUInt32LE(e.path.length, 0);
  e.path.copy(head, 4);
  head.writeBigUInt64LE(BigInt(e.offset), 4 + e.path.length);
  head.writeBigUInt64LE(BigInt(e.size), 4 + e.path.length + 8);
  tableChunks.push(head);
  tableSize += head.length;
}
const tableOffset = dataStart + offset; // setelah semua blok data
const footer = Buffer.alloc(32);
footer.write('APEXPKG1', 0, 'ascii');
footer.writeBigUInt64LE(BigInt(dataStart), 8);
footer.writeBigUInt64LE(BigInt(tableOffset), 16);
footer.writeBigUInt64LE(BigInt(entries.length), 24);

// ── 5. Gabungkan ke exe ─────────────────────────────────────────────────────
const ws = fs.createWriteStream(outExe);
const raw = fs.readFileSync(rawExe);
ws.write(raw);
for (const b of blobs) ws.write(b);
for (const t of tableChunks) ws.write(t);
ws.write(footer);
ws.end();

ws.on('close', () => {
  fs.rmSync(rawExe, { force: true });
  const size = fs.statSync(outExe).size;
  console.log(`✓ Selesai: release/ApexHorizon.exe (${(size / 1024 / 1024).toFixed(1)} MB)`);

  // ── 6. Verifikasi cepat: baca ulang footer dari hasil ──────────────────────
  const fd = fs.openSync(outExe, 'r');
  const tail = Buffer.alloc(32);
  fs.readSync(fd, tail, 0, 32, size - 32);
  fs.closeSync(fd);
  const magic = tail.subarray(0, 8).toString('ascii');
  const cnt = tail.readBigUInt64LE(24);
  if (magic !== 'APEXPKG1' || cnt !== BigInt(entries.length)) {
    console.error('Verifikasi footer GAGAL!');
    process.exit(1);
  }
  console.log(`✓ Verifikasi arsip OK (${cnt} file tersemat).`);
});
