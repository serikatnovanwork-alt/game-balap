/**
 * =============================================================================
 *  POV / MATEMATIKA — Fungsi Interpolasi, Easing & Penyalaan (Smoothing)
 * =============================================================================
 *
 *  Pendekatan matematika murni untuk mengatur "rasa" gerak:
 *  - `damp`          : exponential smoothing berbasis frame-rate independent
 *                      lambda (bukan alpha tetap) — solusi analitik dari ODE
 *                      x' = -lambda * (x - target).
 *  - `smoothstep`    : polynomial Hermite cubic, turunan kontinu di 0 dan 1.
 *  - `easeOutBack`   : fungsi easing dengan OVERSHOOT — formula standar
 *                      animasi (Robert Penner, "Programming Macromedia Flash MX").
 *  - `lerpAngle`     : interpolasi sudut pada lingkaran S1 (wrap-around ±π),
 *                      agar transisi yaw tidak pernah "memutar lewat jalan jauh".
 *
 *  Semua fungsi murni (pure), bebas alokasi, dan aman dipanggil tiap frame.
 */

/** Clamp `v` ke rentang [min, max]. */
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Clamp `v` ke rentang [0, 1]. */
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Interpolasi linear konvensional. `t` tidak di-clamp (biarkan caller putuskan). */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Hermite smoothstep: 0 di edge0, 1 di edge1, turunan nol di kedua ujung. */
export function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = clamp01((v - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

/**
 * Exponential damping — "magic" smoothing yang lazim di engine modern
 * (lihat Freya Holmér, "Frame-rate independent damping", 2023):
 *
 *     x_{t+1} = target + (x_t - target) * exp(-lambda * dt)
 *
 * Mendekati target tanpa pernah overshoot, dan kecepatannya terasa sama
 * di 30 fps maupun 144 fps karena `lambda` punya satuan 1/detik.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return target + (current - target) * Math.exp(-lambda * dt);
}

/**
 * Easing "slow-out dengan overshoot" (easeOutBack), standar toolkit animator.
 * `s` mengontrol besar overshoot (~1.70158 = overshoot klasik ~10%).
 */
export function easeOutBack(t: number, s = 1.70158): number {
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/** Gerak menuju target dengan kecepatan maksimum konstan (tanpa overshoot). */
export function moveTowards(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  return Math.abs(d) <= maxDelta ? target : current + Math.sign(d) * maxDelta;
}

/** Selisih sudut terpendek a→b pada lingkaran, hasil di (-π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** Interpolasi sudut melalui jalur terpendek pada S1. */
export function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDelta(a, b) * t;
}

/** Exponential damping khusus sudut (wrap-around aman). */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt));
}
