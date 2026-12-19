/**
 * =============================================================================
 *  POV / TRIK ANIMATOR — Rig Kepala & Mata Vestibular (Head/Eye Rig)
 * =============================================================================
 *
 *  Modul ini adalah "aktor" di kursi pembalap: semua gerakan kepala pembalap
 *  diatur di sini memakai kaidah animasi klasik (Thomas & Johnston,
 *  "Disney Animation: The Illusion of Life", 1981):
 *
 *  • ANTICIPATION (antisipasi)   — mata MENDAHULUI mobil saat masuk tikungan:
 *                                   "look-to-apex gaze", kepala menoleh ke titik
 *                                   apex sebelum badan mobil selesai berbelok.
 *  • FOLLOW-THROUGH (tindak lanjut) — tendangan momentum persneling: badan
 *                                   terdorong ke belakang saat upshift, lalu
 *                                   pegas mengembalikannya secara perlahan.
 *  • SECONDARY MOTION            — goyangan harmonik mesin, getaran kerb, dan
 *                                   napas halus (breathing) sebagai gerakan
 *                                   sekunder di atas gerakan utama.
 *  • SLOW-IN / SLOW-OUT          — semua gerak melewati pegas orde-2
 *                                   (lihat pov/math/springs.ts) sehingga mulai
 *                                   dan berhenti secara organik, tidak linier.
 *
 *  Dasar matematika: model massa-redam orde-2 yang diintegrasikan secara
 *  semi-implicit (symplectic) Euler + deret Fourier getaran mesin
 *  (pov/math/harmonics.ts). Output dipakai CameraDirector untuk memosisikan
 *  mata kamera dan oleh cockpitView untuk menganimasikan setir & pedal.
 */

import type { CockpitProfile } from '../cockpitProfiles';
import { engineHarmonic, engineVibrationAmplitude } from '../math/harmonics';
import { applySpringImpulse, createSpringState, stepSpring, type SpringState } from '../math/springs';
import { clamp } from '../math/easing';

export interface HeadRigInput {
  dt: number;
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
  shiftDirection: 1 | -1 | 0; // +1 upshift, -1 downshift
  timeSec: number;
}

export interface HeadRigOutput {
  /** Local lateral offset of driver's eye (m) relative to car centerline */
  eyeOffsetX: number;
  /** Local height of driver's eye (m) above ground */
  eyeOffsetY: number;
  /** Local forward offset of driver's eye (m) along car forward axis */
  eyeOffsetZ: number;
  /** Look-to-apex yaw angle (radians, positive = left, negative = right) */
  apexYawRad: number;
  /** Horizon-lock camera roll angle (radians) so chassis visibly rolls around driver */
  cameraRollRad: number;
  /** Vertical look pitch adjustment (radians) */
  lookPitchRad: number;
  /** Target cockpit dynamic FOV (degrees) */
  fovDeg: number;
  /** Steering wheel force-feedback micro-jitter (radians) */
  wheelVibrationRad: number;
  /** Animated paddle pull amount [0..1] for right (upshift) and left (downshift) */
  rightPaddlePull: number;
  leftPaddlePull: number;
  /** Subtle cabin chassis rumble (m) */
  cabinBuzzY: number;
}

/**
 * Second-Order Spring-Mass-Damper Head & Vestibular-Ocular Model.
 *
 * Solves: x'' + 2 * zeta * omega_n * x' + omega_n^2 * (x - x_target) = F_ext
 * via semi-implicit (symplectic) Euler integration, which preserves energy bounds
 * and remains unconditionally stable across 30..144Hz frame intervals.
 */
export class HeadRig {
  private lat: SpringState = createSpringState();
  private fwd: SpringState = createSpringState();
  private vert: SpringState = createSpringState();
  private apexYaw = 0;
  private apexVel = 0;
  private rightPaddle = 0;
  private leftPaddle = 0;
  private prevSpeedMs = 0;

  public reset(): void {
    this.lat.pos = 0;
    this.lat.vel = 0;
    this.fwd.pos = 0;
    this.fwd.vel = 0;
    this.vert.pos = 0;
    this.vert.vel = 0;
    this.apexYaw = 0;
    this.apexVel = 0;
    this.rightPaddle = 0;
    this.leftPaddle = 0;
    this.prevSpeedMs = 0;
  }

  /**
   * Tric animator "impulse": hantaman tabrakan / hentakan keras dipompakan
   * sebagai kecepatan awal pegas kepala — muncul sebagai tendangan kamera
   * yang memudar natural (follow-through), bukan getaran kaku.
   */
  public addImpact(intensity: number): void {
    const k = clamp(intensity, 0, 1);
    applySpringImpulse(this.vert, -k * 0.9);
    applySpringImpulse(this.fwd, k * 0.7);
    applySpringImpulse(this.lat, (Math.random() - 0.5) * k * 0.8);
  }

  public step(profile: CockpitProfile, input: HeadRigInput, out: HeadRigOutput): HeadRigOutput {
    const dt = Math.max(0.001, Math.min(0.04, input.dt));
    const s = profile.suspension;

    // 1. Longitudinal acceleration (m/s^2) -> seat push-back & brake dive
    const longAccel = Math.max(-28, Math.min(28, (input.speedMs - this.prevSpeedMs) / dt));
    this.prevSpeedMs = input.speedMs;

    // Gear-shift momentum kick (animator anticipation/follow-through)
    if (input.didShift) {
      if (input.shiftDirection >= 0) {
        this.fwd.vel -= s.shiftKickStrength * 14.0;
        this.rightPaddle = 1.0;
      } else {
        this.fwd.vel += s.shiftKickStrength * 10.0;
        this.leftPaddle = 1.0;
      }
    }

    // Exponential spring return for paddle shifters
    const paddleDecay = Math.exp(-11.5 * dt);
    this.rightPaddle *= paddleDecay;
    this.leftPaddle *= paddleDecay;

    // 2. Target G-force displacements (clamped to ergonomic cabin bounds)
    const speedNorm = Math.max(0, Math.min(1.25, Math.abs(input.speedMs) / Math.max(1, input.maxSpeedMs)));
    const latTarget = Math.max(
      -s.maxLateralGShift,
      Math.min(s.maxLateralGShift, -input.bodyRoll * 0.42 - input.lateralSpeed * 0.0045),
    );
    const nitroPush = input.nitroActive ? -0.036 : 0;
    const fwdTarget = Math.max(
      -0.065,
      Math.min(0.055, -longAccel * 0.0022 - input.bodyPitch * 0.34 + nitroPush),
    );
    const kerbBump = input.onKerb && Math.abs(input.speedMs) > 6
      ? Math.sin(input.timeSec * 52) * 0.014 * Math.min(1, speedNorm * 1.4)
      : 0;
    const vertTarget = Math.max(-0.03, Math.min(0.035, Math.abs(input.bodyPitch) * 0.035 + kerbBump));

    // Symplectic Euler integration for 3-DOF head spring
    stepSpring(this.lat, latTarget, { omegaN: s.omegaN, dampingRatio: s.dampingRatio }, dt);
    this.lat.pos = clamp(this.lat.pos, -0.09, 0.09);

    stepSpring(this.fwd, fwdTarget, { omegaN: s.omegaN, dampingRatio: s.dampingRatio }, dt);
    this.fwd.pos = clamp(this.fwd.pos, -0.085, 0.075);

    stepSpring(this.vert, vertTarget, { omegaN: s.omegaN * 1.1, dampingRatio: s.dampingRatio * 1.05 }, dt);
    this.vert.pos = clamp(this.vert.pos, -0.045, 0.045);

    // 3. Look-to-Apex Gaze Anticipation (combines steering input + drift slip angle)
    const driftLook = input.drifting ? Math.max(-0.08, Math.min(0.08, -input.lateralSpeed * 0.008)) : 0;
    const targetApex = Math.max(
      -s.maxApexYaw,
      Math.min(s.maxApexYaw, input.steerAngle * 0.32 * (0.35 + 0.65 * speedNorm) + driftLook),
    );
    const apexWn = 9.5;
    const apexAcc = apexWn * apexWn * (targetApex - this.apexYaw) - 2 * 0.85 * apexWn * this.apexVel;
    this.apexVel += apexAcc * dt;
    this.apexYaw = Math.max(-s.maxApexYaw * 1.15, Math.min(s.maxApexYaw * 1.15, this.apexYaw + this.apexVel * dt));

    // 4. Engine Fourier Harmonic Micro-Vibration (idle roughness + redline buzz; silent on EVs)
    const harmonic = engineHarmonic(input.timeSec, input.rpmNorm);
    const vibAmp = engineVibrationAmplitude(s.engineVibration, input.rpmNorm);
    const kerbWheelKick = input.onKerb && Math.abs(input.speedMs) > 8
      ? Math.sin(input.timeSec * 46) * 0.055
      : 0;

    // 5. Vestibular Horizon-Lock Roll & Dynamic FOV
    const cameraRollRad = -input.bodyRoll * (1 - s.horizonLockRatio) * 0.52;
    const lookPitchRad = Math.max(-0.06, Math.min(0.06, input.bodyPitch * 0.38 - this.fwd.pos * 0.25));
    const fovDeg = profile.baseFov + speedNorm * profile.speedFovBoost + (input.nitroActive ? 6.5 : 0);

    // 6. Secondary motion: "napas" pembalap — micro-sway sinusoidal di kursi
    //    (amplitude milimeter, frekuensi ~0.25 Hz) supaya POV terasa hidup,
    //    bukan patung yang dikunci ke sasis.
    const breathX = Math.sin(input.timeSec * 1.6) * 0.0022;
    const breathY = Math.sin(input.timeSec * 1.1 + 1.2) * 0.0018;

    out.eyeOffsetX = profile.driverX + this.lat.pos + breathX;
    out.eyeOffsetY = profile.eyeHeight + this.vert.pos + breathY;
    out.eyeOffsetZ = profile.eyeForward + this.fwd.pos;
    out.apexYawRad = this.apexYaw;
    out.cameraRollRad = cameraRollRad;
    out.lookPitchRad = lookPitchRad;
    out.fovDeg = fovDeg;
    out.wheelVibrationRad = harmonic * vibAmp * 5.2 + kerbWheelKick;
    out.rightPaddlePull = this.rightPaddle;
    out.leftPaddlePull = this.leftPaddle;
    out.cabinBuzzY = harmonic * vibAmp * 0.45;
    return out;
  }
}

export function createHeadRigOutput(): HeadRigOutput {
  return {
    eyeOffsetX: -0.34,
    eyeOffsetY: 1.06,
    eyeOffsetZ: 0.06,
    apexYawRad: 0,
    cameraRollRad: 0,
    lookPitchRad: 0,
    fovDeg: 74,
    wheelVibrationRad: 0,
    rightPaddlePull: 0,
    leftPaddlePull: 0,
    cabinBuzzY: 0,
  };
}

// ── Alias kompatibilitas untuk kode lama / test lama ─────────────────────────
export type HeadPhysicsInput = HeadRigInput;
export type HeadPhysicsOutput = HeadRigOutput;
export const createHeadPhysicsOutput = createHeadRigOutput;
