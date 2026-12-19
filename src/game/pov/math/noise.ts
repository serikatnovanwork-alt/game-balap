/**
 * =============================================================================
 *  POV / MATEMATIKA — Value Noise Deterministik + fBm (Fractal Brownian Motion)
 * =============================================================================
 *
 *  Pengganti `Math.random()` untuk semua efek kamera/getaran, supaya:
 *  1. Deterministik — frame yang sama = hasil yang sama (replay-stable),
 *  2. Kontinu & mulus — tidak ada "kedipan acak" antar frame,
 *  3. Punya frekuensi terkontrol (octave) — getaran halus + kasar sekaligus.
 *
 *  Algoritma: hash integer → bilangan pseudo-acak, lalu interpolasi bicubik
 *  (smoothstep Hermite) antar 4 simpul grid. Pola ini setara "value noise"
 *  klasik (Ken Perlin, "An Image Synthesizer", SIGGRAPH 1985) tanpa butuh
 *  tabel permutasi.
 */

/** Hash 2D → [-1, 1]. Kombinasi XOR-shift + prime mix (Wang hash style). */
function hash2(ix: number, iy: number): number {
  let h = ix * 374761393 + iy * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  // Konversi ke [-1, 1]
  return ((h & 0xffff) / 0x7fff) - 1;
}

/** Value noise 2D kontinu, hasil di kira-kira [-1, 1]. */
export function valueNoise2D(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  // Smoothstep Hermite → interpolasi C1-continuous antar simpul grid
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2(x0, y0);
  const n10 = hash2(x0 + 1, y0);
  const n01 = hash2(x0, y0 + 1);
  const n11 = hash2(x0 + 1, y0 + 1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Fractal Brownian Motion — penjumlahan noise berskala-oktaf:
 *   Σ amplitude_i * noise(x * freq_i, y * freq_i),  freq_i = 2^i
 * Dipakai untuk camera shake: oktaf rendah = goyangan besar lambat,
 * oktaf tinggi = getaran micro-detail.
 */
export function fbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * (1 << i), y * (1 << i)) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / (norm || 1);
}
