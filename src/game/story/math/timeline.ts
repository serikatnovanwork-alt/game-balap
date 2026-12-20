/**
 * Pendekatan MATEMATIKA — Utilitas timeline & easing sinematik.
 * ============================================================
 * Semua kurva gerak kamera film berasal dari fungsi di sini: batas terjamin
 * (f(0)=0, f(1)=1), monoton, bebas NaN. Murni & teruji.
 */

export type EasingName =
  | 'linear'
  | 'easeInCubic'
  | 'easeOutCubic'
  | 'easeInOutCubic'
  | 'easeOutQuint'
  | 'easeOutQuad'
  | 'easeInOutSine'
  | 'easeOutBack'
  | 'slowDolly'
  | 'holdBreath';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function remap(v: number, a: number, b: number, c: number, d: number): number {
  if (b === a) return c;
  return lerp(c, d, clamp01((v - a) / (b - a)));
}

/** Fungsi easing — dipakai kamera, kartu bab, dan transisi. */
export function ease(tRaw: number, name: EasingName = 'easeInOutCubic'): number {
  const t = Number.isFinite(tRaw) ? clamp01(tRaw) : 0;
  switch (name) {
    case 'linear':
      return t;
    case 'easeInCubic':
      return t * t * t;
    case 'easeOutCubic': {
      const u = 1 - t;
      return 1 - u * u * u;
    }
    case 'easeInOutCubic':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'easeOutQuint': {
      const u = 1 - t;
      return 1 - u * u * u * u * u;
    }
    case 'easeOutQuad': {
      const u = 1 - t;
      return 1 - u * u;
    }
    case 'easeInOutSine':
      return -(Math.cos(Math.PI * t) - 1) / 2;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case 'slowDolly':
      // Perlahan di awal, mengendap pelan di akhir — khas dolly film
      return smoothstep(smoothstep(t));
    case 'holdBreath':
      // Tensi: hampir diam lalu bergerak percaya diri
      return t * t * (3 - 2 * t) * t;
  }
}

export interface SegmentInfo {
  index: number;
  /** Waktu lokal dalam segmen (detik). */
  localTime: number;
  /** Progres 0..1 dalam segmen. */
  localT: number;
  /** Waktu mulai segmen absolut (detik). */
  startTime: number;
}

/**
 * Cari segmen berdasarkan waktu absolut. Durasi = array panjang segmen (detik).
 * Tepat di batas kanan segmen → segmen berikutnya (kecuali waktu total).
 */
export function findSegment(timeSec: number, durations: readonly number[]): SegmentInfo {
  const t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  let start = 0;
  for (let i = 0; i < durations.length; i++) {
    const d = Math.max(1e-6, durations[i]);
    if (t < start + d || i === durations.length - 1) {
      const localTime = clamp(t - start, 0, d);
      return { index: i, localTime, localT: clamp01(localTime / d), startTime: start };
    }
    start += d;
  }
  return { index: 0, localTime: 0, localT: 0, startTime: 0 };
}

/**
 * Amplop fade (0..1) dengan fade-in dan fade-out dalam fraksi segmen.
 * Dipakai untuk transisi gelap antar bab dan timing subtitle.
 */
export function fadeWindow(localT: number, fadeIn: number, fadeOut: number): number {
  const t = clamp01(localT);
  const fi = clamp01(fadeIn);
  const fo = clamp01(fadeOut);
  const inV = fi > 0 ? clamp01(t / fi) : 1;
  const outV = fo > 0 ? clamp01((1 - t) / fo) : 1;
  return Math.min(inV, outV);
}

export function totalOf(durations: readonly number[]): number {
  let s = 0;
  for (const d of durations) s += Math.max(0, d);
  return s;
}
