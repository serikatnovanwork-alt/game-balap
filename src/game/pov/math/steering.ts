/**
 * =============================================================================
 *  POV / MATEMATIKA — Geometri Kemudi Ackermann + Rasio Setir Kecepatan-Sensitif
 * =============================================================================
 *
 *  Menjembatani sudut roda fisika (steerAngle, rad) ke tampilan setir di kabin:
 *
 *  1. GEOMETRI ACKERMANN (c. 1817):
 *     Saat mobil berbelok dengan radius R, roda dalam harus lebih tajam dari
 *     roda luar agar semua roda menggelinding tanpa selip samping:
 *
 *         δ_in  = atan( L / (R - t/2) )
 *         δ_out = atan( L / (R + t/2) )
 *
 *     dengan L = wheelbase, t = track width. Dipakai untuk menampilkan sudut
 *     roda depan kiri/kanan yang berbeda pada POV Formula-1 (terlihat eksotis!).
 *
 *  2. SENSITIVITAS SETIR vs KECEPATAN (speed-sensitive steering ratio):
 *     Pembalap asli memutar setir jauh lebih sedikit di kecepatan tinggi
 *     (rasio setir mobil balap ~ 6–12°/deg). Kita turunkan "visual lock"
 *     saat speed naik supaya setir tidak berputar liar di 300 km/jam.
 *
 *  3. SELF-CENTERING / ALIGNING TORQUE:
 *     Ban menghasilkan torsi self-aligning M_z ≈ -k * δ * f(speed) yang
 *     membuat setir kembali lurus saat tangan dilepas — dimodelkan sebagai
 *     gaya balik lembut pada animator setir.
 */

import { clamp } from './easing';

export interface AckermannAngles {
  /** Sudut roda dalam belokan (rad, positif = belok kiri) */
  innerAngle: number;
  /** Sudut roda luar belokan (rad) */
  outerAngle: number;
}

/**
 * Hitung sudut roda dalam/luar dari sudut geometris tengah.
 * `steerAngle` positif = belok kiri (konvensi game ini).
 */
export function ackermannAngles(
  steerAngle: number,
  wheelbaseM: number,
  trackWidthM: number,
): AckermannAngles {
  const delta = clamp(steerAngle, -0.62, 0.62);
  // Radius putar dari titik belakang tengah: R = L / tan(δ)
  const tanD = Math.tan(Math.abs(delta)) || 1e-4;
  const radius = wheelbaseM / tanD;
  const half = trackWidthM * 0.5;
  const inner = Math.atan(wheelbaseM / Math.max(0.35, radius - half));
  const outer = Math.atan(wheelbaseM / (radius + half));
  const sign = Math.sign(delta) || 1;
  // Arah: sudut dalam selalu lebih besar magnitudonya
  return {
    innerAngle: sign * inner,
    outerAngle: sign * outer,
  };
}

/**
 * Rasio visual setir: berapa derajat setir tampil per rad sudut roda.
 * Di kecepatan rendah → putaran penuh & linier (presisi parkir/drift),
 * di kecepatan tinggi → diperkecil secara halus (rasio variable steering).
 */
export function speedSensitiveWheelLock(
  baseLockMult: number,
  speedMs: number,
  maxSpeedMs: number,
): number {
  const speedNorm = clamp(Math.abs(speedMs) / Math.max(1, maxSpeedMs), 0, 1.25);
  // Faktor turun dari 1.0 (diam) ke ~0.62 (top speed) — halus, bukan patah
  const factor = 1 - 0.38 * speedNorm * speedNorm;
  return baseLockMult * factor;
}

/**
 * Torsi self-centering sederhana: sebanding sudut setir, tumbuh dengan
 * kecepatan (alas kaki ban bekerja saat mobil melaju).
 */
export function selfCenteringTorque(steerAngle: number, speedMs: number): number {
  const speedFactor = clamp(Math.abs(speedMs) / 28, 0, 1);
  return -steerAngle * speedFactor * 3.2;
}
