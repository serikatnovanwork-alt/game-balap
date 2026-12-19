import type { CockpitProfile } from './cockpitProfiles';

export interface HeadPhysicsInput {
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

export interface HeadPhysicsOutput {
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
export class CockpitHeadSpring {
  private latPos = 0;
  private latVel = 0;
  private fwdPos = 0;
  private fwdVel = 0;
  private vertPos = 0;
  private vertVel = 0;
  private apexYaw = 0;
  private apexVel = 0;
  private rightPaddle = 0;
  private leftPaddle = 0;
  private prevSpeedMs = 0;

  public reset(): void {
    this.latPos = 0;
    this.latVel = 0;
    this.fwdPos = 0;
    this.fwdVel = 0;
    this.vertPos = 0;
    this.vertVel = 0;
    this.apexYaw = 0;
    this.apexVel = 0;
    this.rightPaddle = 0;
    this.leftPaddle = 0;
    this.prevSpeedMs = 0;
  }

  public step(profile: CockpitProfile, input: HeadPhysicsInput, out: HeadPhysicsOutput): HeadPhysicsOutput {
    const dt = Math.max(0.001, Math.min(0.04, input.dt));
    const s = profile.suspension;
    const wn = s.omegaN;
    const wn2 = wn * wn;
    const twoZetaWn = 2 * s.dampingRatio * wn;

    // 1. Longitudinal acceleration (m/s^2) -> seat push-back & brake dive
    const longAccel = Math.max(-28, Math.min(28, (input.speedMs - this.prevSpeedMs) / dt));
    this.prevSpeedMs = input.speedMs;

    // Gear-shift momentum kick (animator anticipation/follow-through)
    if (input.didShift) {
      if (input.shiftDirection >= 0) {
        this.fwdVel -= s.shiftKickStrength * 14.0;
        this.rightPaddle = 1.0;
      } else {
        this.fwdVel += s.shiftKickStrength * 10.0;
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
    const latAcc = wn2 * (latTarget - this.latPos) - twoZetaWn * this.latVel;
    this.latVel += latAcc * dt;
    this.latPos = Math.max(-0.09, Math.min(0.09, this.latPos + this.latVel * dt));

    const fwdAcc = wn2 * (fwdTarget - this.fwdPos) - twoZetaWn * this.fwdVel;
    this.fwdVel += fwdAcc * dt;
    this.fwdPos = Math.max(-0.085, Math.min(0.075, this.fwdPos + this.fwdVel * dt));

    const vertAcc = wn2 * 1.2 * (vertTarget - this.vertPos) - twoZetaWn * 1.1 * this.vertVel;
    this.vertVel += vertAcc * dt;
    this.vertPos = Math.max(-0.045, Math.min(0.045, this.vertPos + this.vertVel * dt));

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
    const harmonic =
      Math.sin(input.timeSec * (28 + input.rpmNorm * 95)) * 0.65 +
      Math.sin(input.timeSec * (61 + input.rpmNorm * 145)) * 0.35;
    const vibAmp = s.engineVibration * (0.35 + input.rpmNorm * 0.85);
    const kerbWheelKick = input.onKerb && Math.abs(input.speedMs) > 8
      ? Math.sin(input.timeSec * 46) * 0.055
      : 0;

    // 5. Vestibular Horizon-Lock Roll & Dynamic FOV
    const cameraRollRad = -input.bodyRoll * (1 - s.horizonLockRatio) * 0.52;
    const lookPitchRad = Math.max(-0.06, Math.min(0.06, input.bodyPitch * 0.38 - this.fwdPos * 0.25));
    const fovDeg = profile.baseFov + speedNorm * profile.speedFovBoost + (input.nitroActive ? 6.5 : 0);

    out.eyeOffsetX = profile.driverX + this.latPos;
    out.eyeOffsetY = profile.eyeHeight + this.vertPos;
    out.eyeOffsetZ = profile.eyeForward + this.fwdPos;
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

export function createHeadPhysicsOutput(): HeadPhysicsOutput {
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
