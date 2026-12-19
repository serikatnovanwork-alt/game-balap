/**
 * =============================================================================
 *  POV / TRIK ANIMATOR — Rig Tangan Pembalap (Grip Setir + Wrist Follow)
 * =============================================================================
 *
 *  Menentukan BAGAIMANA tangan memegang setir tiap frame — keputusan animasi,
 *  bukan geometri (mesh dibuat di pov/engine/driverHands.ts):
 *
 *  • GLUED GRIP + GRIP SLIDE — tangan mengikuti putaran setir (grip terkunci
 *    di posisi 9 & 3 o'clock pada frame setir), namun saat setir mendekati
 *    batas putar (±88° visual), titik cengkeraman MELUNCUR perlahan ~12° ke
 *    arah bawah rim — trik animasi yang mengurangi kesan pergelangan "patah"
 *    (sama seperti pembalap membiarkan telapak bergeser di rim).
 *
 *  • OVERLAP / LAG (secondary motion) — kompensasi twist pergelangan memakai
 *    sudut setir yang di-DAMP lebih lambat daripada setirnya, sehingga tangan
 *    "mengikuti dengan berat" saat counter-steer mendadak, bukan menempel kaku.
 *
 *  • BREATHING — micro-sway sinusoidal halus (amplitude milimeter, ~1.4 Hz)
 *    supaya lengan terasa hidup saat menunggu lampu start.
 *
 *  Semua keluaran berupa sudut & faktor (bukan posisi dunia) — matematika
 *  penempatan lengan diserahkan ke pov/math/ik.ts + driverHands.
 */

import { clamp, damp, smoothstep } from '../math/easing';

export interface HandGripState {
  /** Sudut cengkeraman tangan KANAN pada frame setir (rad, π/2 = 3 o'clock) */
  rightGripAngleRad: number;
  /** Sudut cengkeraman tangan KIRI pada frame setir (rad, −π/2 = 9 o'clock) */
  leftGripAngleRad: number;
  /** Kompensasi twist pergelangan (rad, negatif dari sudut setir) */
  wristCompRad: number;
  /** Micro-sway napas (m) untuk pergelangan tangan */
  breathX: number;
  breathY: number;
}

export function createHandGripState(): HandGripState {
  return {
    rightGripAngleRad: Math.PI / 2,
    leftGripAngleRad: -Math.PI / 2,
    wristCompRad: 0,
    breathX: 0,
    breathY: 0,
  };
}

const BASE_RIGHT = Math.PI / 2;
const BASE_LEFT = -Math.PI / 2;

/**
 * Animator cengkeraman tangan. `step()` dipanggil sekali per frame dengan
 * sudut visual setir yang sudah halus (output SteeringWheelAnimator).
 */
export class DriverHandsAnimator {
  /** Sudut setir ter-damp untuk overlap pergelangan */
  private lagAngle = 0;

  public reset(): void {
    this.lagAngle = 0;
  }

  public step(
    wheelAngleRad: number,
    wheelVibrationRad: number,
    dt: number,
    timeSec: number,
    out: HandGripState,
  ): HandGripState {
    const psi = wheelAngleRad + wheelVibrationRad;

    // Grip slide: saat |ψ| besar, titik cengkeraman bergeser ~0.21 rad (12°)
    // ke arah bawah rim — pergelangan tidak pernah dipuntir ke batas absolut.
    const slide = Math.sign(psi || 1) * smoothstep(0.9, 1.65, Math.abs(psi)) * 0.21;

    out.rightGripAngleRad = BASE_RIGHT + slide;
    out.leftGripAngleRad = BASE_LEFT + slide;

    // Overlap: tangan mengikuti putaran setir dengan "berat" (lag halus)
    this.lagAngle = damp(this.lagAngle, psi, 11, dt);
    // Kompensasi twist: tangan tidak ikut memuntir penuh (35% dikurangi),
    // sehingga putaran tangan dunia = 0.65·ψ (pergelangan tetap wajar)
    out.wristCompRad = -0.35 * this.lagAngle;

    // Breathing (secondary motion)
    out.breathX = Math.sin(timeSec * 1.35) * 0.0022;
    out.breathY = Math.sin(timeSec * 0.9 + 2.1) * 0.0016;

    return out;
  }
}

/** Batas grip slide diekspor untuk uji & tuning. */
export const GRIP_SLIDE_LIMIT_RAD = 0.21;
