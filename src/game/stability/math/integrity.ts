/**
 * Pendekatan MATEMATIKA — Integritas data & penjaga numerik.
 * =========================================================
 * Akar masalah rendering "mobil hilang + mesh sampah" adalah byte aset yang
 * tergadai akibat race condition I/O. Solusi matematisnya adalah DETEKSI:
 *
 *  1. Checksum FNV-1a (64-bit) — hash non-kriptografis murah untuk memverifikasi
 *     integritas byte hasil baca/unduh terhadap deklarasi panjang wadah glTF.
 *     FNV-1a: h₀ = 14695981039346656037, hᵢ₊₁ = (hᵢ XOR bᵢ) · 1099511628211 (mod 2⁶⁴).
 *  2. Penjaga isFinite untuk semua transform kamera/rig — NaN/∞ pada matriks
 *     model-proyeksi menghasilkan segitiga terproyeksi sembarang (gejala
 *     "pola segitiga acak" di screenshot). Satu NaN yang lolos meracuni seluruh
 *     rantaian matriks (sifat absorbing: NaN · x = NaN).
 */

/** FNV-1a 64-bit dalam dua kata 32-bit (tanpa BigInt agar cepat untuk buffer besar). */
export function fnv1a64(bytes: Uint8Array): { hi: number; lo: number } {
  // 14695981039346656037 = 0xcbf2_9ce4_8422_2325
  let hi = 0xcbf29ce4;
  let lo = 0x84222325;
  const P232 = 4294967296; // 2³²
  for (let i = 0; i < bytes.length; i++) {
    lo = (lo ^ bytes[i]) >>> 0;
    // h *= 0x1_0000_0001_B3 (1099511628211) mod 2⁶⁴
    // perkalian 32×32 eksak dalam double (< 2⁵³): lo·0xB3 dan kontribusi ke kata tinggi
    const prodLow = lo * 0x1b3; // < 2⁴³ — eksak
    const newLo = prodLow % P232;
    const carry = Math.floor(prodLow / P232); // < 2¹¹
    const newHi = (hi * 0x1b3 + lo * 0x100 + carry) % P232; // < 2⁴⁴ — eksak
    hi = newHi;
    lo = newLo;
  }
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

/** Hex 16 digit untuk checksum (jejak diagnostik di log). */
export function fnv1a64Hex(bytes: Uint8Array): string {
  const { hi, lo } = fnv1a64(bytes);
  return hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
}

export function isFiniteNumber(n: number): boolean {
  return typeof n === 'number' && Number.isFinite(n);
}

/** True hanya jika SEMUA komponen berhingga. */
export function isFiniteVec3(x: number, y: number, z: number): boolean {
  return isFiniteNumber(x) && isFiniteNumber(y) && isFiniteNumber(z);
}

/**
 * Clamp nilai ke [min, max]; kembalikan fallback bila tidak berhingga.
 * Dipakai untuk radius/tinggi/kemiringan kamera yang tidak boleh pernah NaN.
 */
export function clampFinite(v: number, min: number, max: number, fallback: number): number {
  if (!isFiniteNumber(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

/**
 * Sanitasi vektor posisi: pakai fallback per-komponen bila tidak berhingga.
 * Mencegah satu komponen NaN meracuni matriks lookAt (matriks view = f(p)).
 */
export function sanitizeVec3(
  x: number,
  y: number,
  z: number,
  fallback: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  return {
    x: isFiniteNumber(x) ? x : fallback.x,
    y: isFiniteNumber(y) ? y : fallback.y,
    z: isFiniteNumber(z) ? z : fallback.z,
  };
}

/**
 * Sudut aman untuk trigonometri kamera: NaN/∞ → 0. Menjaga sin/cos tetap di
 * [-1, 1] sehingga orbit tidak pernah melompat tak terhingga.
 */
export function safeAngle(a: number): number {
  return isFiniteNumber(a) ? a : 0;
}
