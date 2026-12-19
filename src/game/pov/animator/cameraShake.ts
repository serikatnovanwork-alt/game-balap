/**
 * =============================================================================
 *  POV / TRIK ANIMATOR — Kamera Goyang Berbasis "Trauma" (Camera Shake)
 * =============================================================================
 *
 *  Pola standar industri (Squirrel Eiserloh, "1080 Flavors of Camera Shake",
 *  GDC 2016): pemain/game MENAMBAH TRAUMA (0..1) tiap kejadian keras
 *  (tabrakan, kerb, nitro), lalu trauma MELURUH eksponensial tiap frame.
 *  Magnitudo getaran = trauma² — artinya benturan kecil nyaris tak terasa,
 *  sementara trauma penuh menggoyang kuat; kualitas "juice" yang khas.
 *
 *  Trik animator yang dipakai:
 *  • ARCS, NOT STRAIGHT LINES — offset kamera digerakkan lewat noise fBm
 *    2D (lihat pov/math/noise.ts) sehingga lintasannya melengkung organik,
 *    bukan kedut linier seperti Math.random().
 *  • LAYERS OF MOTION — oktaf rendah = goyangan badan, oktaf tinggi =
 *    getaran gigi/gelas spion (secondary motion).
 *  • OVERSHOOT & SETTLE — roll kamera ikut berayun lalu kembali ke horizon
 *    (follow-through) menggunakan pegas decay.
 */

import { clamp, clamp01 } from '../math/easing';
import { fbm2D } from '../math/noise';

export interface ShakeOffsets {
  offsetX: number;
  offsetY: number;
  rollRad: number;
}

export class TraumaShake {
  private trauma = 0;
  private rollState = 0;

  /** Tambah trauma (0..1), misal 0.45 saat tabrakan sedang, 0.12 saat nyerempet kerb. */
  public addTrauma(amount: number): void {
    this.trauma = clamp01(this.trauma + Math.max(0, amount));
  }

  public reset(): void {
    this.trauma = 0;
    this.rollState = 0;
  }

  public getTrauma(): number {
    return this.trauma;
  }

  /**
   * Satu langkah animasi. `scale` menyesuaikan skala dunia (cockpit lebih halus
   * dari chase cam). Hasil offset dalam meter (skala dunia), roll dalam radian.
   */
  public step(dt: number, timeSec: number, scale: number, out: ShakeOffsets): ShakeOffsets {
    // Peluruhan trauma eksponensial (half-life ~0.37s pada rate 1.85)
    this.trauma = Math.max(0, this.trauma - dt * 1.85);
    const mag = this.trauma * this.trauma * scale;

    // fBm 2D: sumbu waktu berbeda untuk X/Y agar tidak berulang sempurna
    const nx = fbm2D(timeSec * 6.7, 13.37, 3);
    const ny = fbm2D(91.7, timeSec * 7.9, 3);

    out.offsetX = nx * mag;
    out.offsetY = ny * mag;

    // Roll berayun mengikuti laju horizontalis noise (mirip turunan → ars)
    const targetRoll = nx * mag * 2.6;
    this.rollState += (targetRoll - this.rollState) * clamp(dt * 12, 0, 1);
    out.rollRad = this.rollState * 0.35;
    return out;
  }
}

export function createShakeOffsets(): ShakeOffsets {
  return { offsetX: 0, offsetY: 0, rollRad: 0 };
}
