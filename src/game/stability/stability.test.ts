/**
 * Pengujian modul stabilitas (4 pendekatan).
 * Jalankan: npx tsx --test src/game/stability/stability.test.ts
 */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  fnv1a64,
  fnv1a64Hex,
  isFiniteVec3,
  clampFinite,
  sanitizeVec3,
  safeAngle,
} from './math/integrity';
import { validateGlbContainer } from './graphics/glbGuard';
import {
  computeHeroCameraPose,
  computeHeroInitialPose,
  HERO_FALLBACK_POSE,
} from './animator/heroFraming';

// ── MATEMATIKA ────────────────────────────────────────────────────────────────

test('fnv1a64: vektor uji yang diketahui (FNV-1a "" → offset basis)', () => {
  const { hi, lo } = fnv1a64(new Uint8Array(0));
  assert.equal(hi, 0xcbf29ce4);
  assert.equal(lo, 0x84222325);
});

test('fnv1a64: deterministik & peka perubahan 1 byte', () => {
  const a = new Uint8Array([1, 2, 3, 4, 5]);
  const b = new Uint8Array([1, 2, 3, 4, 6]);
  assert.notEqual(fnv1a64Hex(a), fnv1a64Hex(b));
  assert.equal(fnv1a64Hex(a), fnv1a64Hex(new Uint8Array([1, 2, 3, 4, 5])));
});

test('fnv1a64: cocok dengan BigInt referensi pada buffer kecil', () => {
  const bytes = new Uint8Array([0x61, 0x62, 0x63, 0xff, 0x00, 0x7f]); // "abcÿ\0\x7f"
  let ref = 0xcbf29ce484222325n;
  for (const b of bytes) {
    ref = ((ref ^ BigInt(b)) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  const { hi, lo } = fnv1a64(bytes);
  assert.equal(BigInt(hi) * 4294967296n + BigInt(lo), ref);
});

test('penjaga numerik: NaN/∞ ditolak, clamp & sanitasi bekerja', () => {
  assert.equal(isFiniteVec3(1, 2, 3), true);
  assert.equal(isFiniteVec3(1, NaN, 3), false);
  assert.equal(isFiniteVec3(Infinity, 0, 0), false);
  assert.equal(clampFinite(NaN, 0, 10, 5), 5);
  assert.equal(clampFinite(42, 0, 10, 5), 10);
  const s = sanitizeVec3(NaN, 2, Infinity, { x: 1, y: 1, z: 1 });
  assert.deepEqual(s, { x: 1, y: 2, z: 1 });
  assert.equal(safeAngle(NaN), 0);
});

// ── JURNAL GRAFIKA KOMPUTER ───────────────────────────────────────────────────

function makeGlb(declaredLen?: number, magic = 0x46546c67, version = 2, chunkType = 0x4e4f534a): Uint8Array {
  // Wadah GLB minimal: header 12B + chunk header 8B + payload JSON 4B
  const payload = new Uint8Array([0x7b, 0x7d, 0x20, 0x20]); // "{}  "
  const total = 20 + payload.length;
  const buf = new Uint8Array(total);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, magic, true);
  dv.setUint32(4, version, true);
  dv.setUint32(8, declaredLen ?? total, true);
  dv.setUint32(12, payload.length, true);
  dv.setUint32(16, chunkType, true);
  buf.set(payload, 20);
  return buf;
}

test('glbGuard: wadah valid diterima', () => {
  const v = validateGlbContainer(makeGlb());
  assert.equal(v.ok, true);
  assert.equal(v.declaredLength, v.actualLength);
});

test('glbGuard: panjang terdeklarasi ≠ aktual = byte tergadai → ditolak', () => {
  const v = validateGlbContainer(makeGlb(9999));
  assert.equal(v.ok, false);
  assert.match(v.reason ?? '', /tidak utuh/);
});

test('glbGuard: magic salah / terpotong / chunk bukan JSON → ditolak', () => {
  assert.equal(validateGlbContainer(makeGlb(undefined, 0x12345678)).ok, false);
  assert.equal(validateGlbContainer(new Uint8Array(10)).ok, false);
  assert.equal(validateGlbContainer(makeGlb(undefined, undefined, undefined, 0x004e4942)).ok, false);
  assert.equal(validateGlbContainer(makeGlb(undefined, undefined, 3)).ok, false);
});

// ── TRIK ANIMATOR ─────────────────────────────────────────────────────────────

test('heroFraming: pose normal berhingga & sesuai rumus orbit', () => {
  const p = computeHeroCameraPose(10, -4, Math.PI / 2, 0);
  assert.ok(Number.isFinite(p.posX) && Number.isFinite(p.posZ));
  assert.ok(Math.abs(p.posX - (10 + 7.4)) < 1e-9); // sin(π/2)=1
  assert.ok(Math.abs(p.posZ - -4) < 1e-9); // cos(π/2)=0
  assert.equal(p.fov, 45);
});

test('heroFraming: target NaN → pose darurat, bukan kamera rusak', () => {
  const p = computeHeroCameraPose(NaN, 5, 1, 2);
  assert.deepEqual(p, HERO_FALLBACK_POSE);
  const q = computeHeroInitialPose(NaN, NaN);
  assert.deepEqual(q, HERO_FALLBACK_POSE);
});

test('heroFraming: orbit/sudut tak terhingga tidak bocor ke pose', () => {
  const p = computeHeroCameraPose(0, 0, Infinity, NaN);
  for (const v of [p.posX, p.posY, p.posZ, p.lookX, p.lookY, p.lookZ, p.fov]) {
    assert.ok(Number.isFinite(v));
  }
  // tinggi ter-clamp ke [1.2, 3.2]
  assert.ok(p.posY >= 1.2 && p.posY <= 3.2);
});

test('heroFraming: pose instan mengikuti komposisi hero (geser fokus 1.35)', () => {
  const p = computeHeroInitialPose(3, 7);
  assert.equal(p.posX, 3 + 5.6);
  assert.equal(p.lookX, 3 - 1.35);
  assert.equal(p.lookZ, 7 - 0.8);
});
