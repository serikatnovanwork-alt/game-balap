/**
 * =============================================================================
 *  POV / MATEMATIKA — Deret Fourier Getaran Mesin (Engine Order Harmonics)
 * =============================================================================
 *
 *  Getaran mesin pembakaran dalam bukan noise acak — ia adalah SUMBER HARMONIK
 *  dengan frekuensi = orde mesin × putaran:
 *
 *      f_fundamental = (RPM / 60) × (jumlah silinder / 2)   [4-tak]
 *
 *  Kita mendekatinya dengan deret Fourier 2 suku (fundamental + oktaf 2):
 *
 *      v(t) = a1·sin(2π f1 t) + a2·sin(2π f2 t + φ)
 *
 *  Referensi: perhitungan NVH (Noise, Vibration, Harshness) otomotif standar;
 *  representasi spektral sinyal periodik — Fourier series (Joseph Fourier, 1822).
 *
 *  Motor listrik (EV) hampir tanpa harmonik rendah → `engineVibration` di
 *  profil kabin mendekati nol, dan fungsi ini otomatis nyaris hening.
 */

import { clamp } from './easing';

/**
 * Getaran harmonik mesin, hasil di [-1, 1].
 * `rpmNorm` 0..1 menaikkan amplitudo DAN frekuensi (idle kasar → redline buzz).
 */
export function engineHarmonic(timeSec: number, rpmNorm: number): number {
  const rpm = clamp(rpmNorm, 0, 1.25);
  const f1 = 28 + rpm * 95; // Hz — fundamental kasar
  const f2 = 61 + rpm * 145; // Hz — oktaf atas (buzz tipis)
  return Math.sin(timeSec * f1) * 0.65 + Math.sin(timeSec * f2) * 0.35;
}

/**
 * Amplitudo getaran efektif: idle halus, redline lebih liar.
 */
export function engineVibrationAmplitude(baseAmplitude: number, rpmNorm: number): number {
  return baseAmplitude * (0.35 + clamp(rpmNorm, 0, 1.25) * 0.85);
}
