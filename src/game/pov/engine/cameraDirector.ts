/**
 * =============================================================================
 *  POV / ARSITEKTUR ENGINE — Sutradara Kamera (Camera Director)
 * =============================================================================
 *
 *  Sistem kamera terpusat ala engine modern (Jason Gregory, "Game Engine
 *  Architecture" — sistem kamera sebagai layanan, bukan logika tersebar):
 *
 *  • INPUT : pose lokal kursi pembalap (output HeadRig) + pose mobil.
 *  • PROSES: transformasi basis lokal→dunia, "glance behind" (menoleh ke
 *            belakang dengan spring), komposisi look-to-apex, horizon-lock roll.
 *  • OUTPUT: pose kamera dunia siap pakai (posisi, target lihat, up-vector,
 *            FOV) — tanpa menyentuh THREE.PerspectiveCamera secara langsung,
 *            sehingga mudah diuji dan dipisah dari rendering.
 *
 *  Keputusan desain:
 *  • Kamera TIDAK PERNAH berpindah instan — transisi glance/FOV melewati
 *    spring/damping (lihat pov/math/easing.ts) agar mata penonton nyaman.
 *  • Semua vektor dihitung zero-allocation (object scratch dipakai ulang),
 *    konsisten dengan kebijakan GC-pause-free pada game loop.
 */

import type { HeadRigOutput } from '../animator/headRig';
import { clamp, dampAngle } from '../math/easing';

export interface PovCarTelemetry {
  /** Posisi pusat mobil (x, z) di dunia + yaw (rad) */
  x: number;
  z: number;
  yaw: number;
  /** Kecepatan maju (m/s, boleh negatif saat mundur) */
  speedMs: number;
  maxSpeedMs: number;
  lateralSpeed: number;
  steerAngle: number;
  bodyRoll: number;
  bodyPitch: number;
  rpmNorm: number;
  nitroActive: boolean;
  drifting: boolean;
  onKerb: boolean;
  didShift: boolean;
  shiftDirection: 1 | -1 | 0;
  /** Tombol "tengok belakang" — kamera tetap di kursi, kepala yang menoleh */
  lookBack: boolean;
  dt: number;
  timeSec: number;
}

export interface PovPose {
  /** Posisi mata kamera dunia (m) */
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  /** Titik pandang dunia yang dibidik kamera */
  lookX: number;
  lookY: number;
  lookZ: number;
  /** Roll horizon-lock (rad) */
  rollRad: number;
  /** FOV target dinamis (derajat) */
  fovDeg: number;
  /** Sudut visual setir (rad) yang sudah dianimasikan */
  wheelVisualAngleRad: number;
  /** Elemen pose HeadRig untuk kebutuhan cockpitView */
  wheelVibrationRad: number;
  rightPaddlePull: number;
  leftPaddlePull: number;
  cabinBuzzY: number;
  /** Offset getaran (trauma shake) dalam meter + roll tambahan */
  shakeX: number;
  shakeY: number;
  shakeRoll: number;
}

export function createPovPose(): PovPose {
  return {
    eyeX: 0,
    eyeY: 1.1,
    eyeZ: 0,
    lookX: 0,
    lookY: 1,
    lookZ: -10,
    rollRad: 0,
    fovDeg: 72,
    wheelVisualAngleRad: 0,
    wheelVibrationRad: 0,
    rightPaddlePull: 0,
    leftPaddlePull: 0,
    cabinBuzzY: 0,
    shakeX: 0,
    shakeY: 0,
    shakeRoll: 0,
  };
}

/**
 * CameraDirector — mengubah pose kursi (HeadRigOutput) menjadi pose kamera
 * dunia. Satu-satunya state internal: sudut "glance" (menoleh) yang dipastikan
 * selalu bergerak mulus lewat damping sudut wrap-around (pov/math/easing).
 */
export class CameraDirector {
  /** Sudut menoleh saat ini (rad): 0 = lurus, π = ke belakang */
  private glanceYaw = 0;

  public reset(): void {
    this.glanceYaw = 0;
  }

  public getGlanceYaw(): number {
    return this.glanceYaw;
  }

  /**
   * Kompresi pose → `out` (di-mutasi in-place, zero allocation).
   * `shake` opsional sudah dihitung pipeline (trauma + kerb/speed).
   */
  public compose(
    car: PovCarTelemetry,
    head: HeadRigOutput,
    out: PovPose,
  ): PovPose {
    // Basis mobil di bidang XZ: forward = -(sin yaw, cos yaw), right = -(fz, fx)
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const rx = -fz;
    const rz = fx;

    // 1. Kursi pembalap: mata di koordinat lokal mobil → dunia
    const eyeX = car.x + rx * head.eyeOffsetX + fx * head.eyeOffsetZ;
    const eyeY = head.eyeOffsetY;
    const eyeZ = car.z + rz * head.eyeOffsetX + fz * head.eyeOffsetZ;

    // 2. Glance behind: ANIMASI KECEPATAN KEPALA — target 0 / π, ditempuh
    //    lewat damping sudut (wrap-around aman) ~6/detik → menoleh ~0.3 dtk
    const glanceTarget = car.lookBack ? Math.PI : 0;
    this.glanceYaw = dampAngle(this.glanceYaw, glanceTarget, 6.2, car.dt);

    // 3. Arah pandang: vektor forward diputar sebesar glanceYaw
    const gc = Math.cos(this.glanceYaw);
    const gs = Math.sin(this.glanceYaw);
    const lookDirX = fx * gc + fz * gs;
    const lookDirZ = -fx * gs + fz * gc;

    // 4. Look-to-apex: target pandang bergeser lateral mengikuti antisipasi
    //    HeadRig (mata mendahului mobil), memudar saat kepala menoleh penuh
    const lookDist = 26;
    const apexBlend = clamp(1 - Math.abs(this.glanceYaw) / (Math.PI * 0.55), 0, 1);
    const apexShiftX = -Math.sin(head.apexYawRad) * lookDist * apexBlend;
    const lookY = eyeY - 0.1 + Math.sin(head.lookPitchRad) * lookDist * 0.42;

    out.eyeX = eyeX;
    out.eyeY = eyeY;
    out.eyeZ = eyeZ;
    out.lookX = car.x + lookDirX * lookDist + rx * (head.eyeOffsetX + apexShiftX);
    out.lookY = lookY;
    out.lookZ = car.z + lookDirZ * lookDist + rz * (head.eyeOffsetX + apexShiftX);
    out.rollRad = head.cameraRollRad;
    out.fovDeg = head.fovDeg;
    out.wheelVibrationRad = head.wheelVibrationRad;
    out.rightPaddlePull = head.rightPaddlePull;
    out.leftPaddlePull = head.leftPaddlePull;
    out.cabinBuzzY = head.cabinBuzzY;
    return out;
  }
}
