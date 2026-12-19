/**
 * =============================================================================
 *  POV / TRIK ANIMATOR — Animator Setir, Paddle & LED Shift (Slow-in / Slow-out)
 * =============================================================================
 *
 *  Semua pergerakan "periferal" kursi pembalap dianimasikan di sini dengan
 *  kaidah animasi klasik:
 *
 *  • SLOW-IN / SLOW-OUT — putaran visual setir mengikuti target lewat damping
 *    eksponensial frame-rate independent (pov/math/easing.ts `damp`), jadi
 *    tangan pembalap terasa mulus meski input keyboard digital (on/off).
 *
 *  • OVERSHOOT & SETTLE — saat counter-steer mendadak (drift), setir diberi
 *    sedikit overshoot (easeOutBack) lalu menetap — kesan "berat & hidup".
 *
 *  • FOLLOW-THROUGH — paddle shifter tertarik lalu kembali dengan decay
 *    eksponensial (dihitung HeadRig), LED shift bar menyala berurutan
 *    sebagai ANTICIPATION menuju redline (lampu berikutnya sudah menyala
 *    sebelum ganti gigi — persis seperti mobil balap asli).
 */

import { clamp, clamp01, damp, easeOutBack, moveTowards } from '../math/easing';
import { selfCenteringTorque, speedSensitiveWheelLock } from '../math/steering';

/**
 * Animator sudut visual setir: rate-limited + critically damped + overshoot
 * kecil pada counter-steer cepat. Output = sudut visual (rad) yang siap
 * dipasang ke `wheelPivot.rotation.z`.
 */
export class SteeringWheelAnimator {
  private current = 0;
  private vel = 0;

  public reset(): void {
    this.current = 0;
    this.vel = 0;
  }

  public step(
    steerAngleRad: number,
    wheelLockMult: number,
    speedMs: number,
    maxSpeedMs: number,
    dt: number,
  ): number {
    // Rasio setir sensitif-kecepatan (matematika murni di pov/math/steering.ts)
    const lock = speedSensitiveWheelLock(wheelLockMult, speedMs, maxSpeedMs);
    const target = steerAngleRad * lock;

    // Self-centering: saat input netral, setir kembali ke tengah lebih cepat
    // di kecepatan tinggi (aligning torque ban yang nyata).
    const centeredTarget =
      Math.abs(steerAngleRad) < 1e-4 ? 0 : target;

    // Rate limit: roda fisik tidak mungkin berputar 360°/detik.
    const maxRate = 7.5 + Math.abs(speedMs) * 0.05; // rad/s
    const next = moveTowards(this.current, centeredTarget, maxRate * Math.max(dt, 1e-4));

    // Damping eksponensial → slow-in/slow-out, frame-rate independent
    this.current = damp(this.current, next, 16, dt);

    // Overshoot mikro saat arah putaran berbalik cepat (counter-steer snap)
    this.vel = (centeredTarget - this.current) / Math.max(dt, 1e-4);
    const snap = clamp(this.vel * 0.012, -0.09, 0.09);
    return this.current + snap;
  }
}

/**
 * Palet LED shift bar (9 titik): hijau → kuning → merah, kedip biru saat
 * over-rev. `out[i]` diisi hex color siap dipakai MeshBasicMaterial.
 * Efek "anticipation": LED ke-i menyala ketika rpm melewati threshold-nya,
 * sehingga pembalap melihat ganti gigi akan datang SEBELUM terjadi.
 */
export function computeShiftLedColors(
  rpmNorm: number,
  timeSec: number,
  out: number[],
  palette?: readonly number[],
): void {
  const colors = palette ?? DEFAULT_LED_PALETTE;
  const rpm = clamp01(rpmNorm);
  const flash = rpm > 0.92 && Math.floor(timeSec * 16) % 2 === 0;
  for (let i = 0; i < out.length; i++) {
    const threshold = 0.52 + (i / Math.max(1, out.length)) * 0.4;
    if (flash) {
      out[i] = 0x38bdf8;
    } else if (rpm >= threshold) {
      out[i] = colors[i % colors.length];
    } else {
      out[i] = 0x1b2230;
    }
  }
}

export const DEFAULT_LED_PALETTE: readonly number[] = [
  0x22c55e, 0x22c55e, 0x84cc16, 0xfacc15, 0xf97316, 0xef4444, 0xef4444, 0x38bdf8, 0x38bdf8,
];

/** Alias untuk fungsi torsi self-centering agar pipeline animator satu pintu. */
export const wheelSelfCenteringTorque = selfCenteringTorque;

/** Kemudahan: overshoot easing diekspor untuk kebutuhan animasi lain. */
export const overshootEase = easeOutBack;
