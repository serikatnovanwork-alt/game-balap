/**
 * =============================================================================
 *  POV / ARSITEKTUR ENGINE — Pipeline POV (Sistem Berurutan + Event Queue)
 * =============================================================================
 *
 *  Orkestrasi frame untuk seluruh sub-sistem POV ("kursi pembalap") dengan
 *  pola arsitektur engine yang umum (Jason Gregory, "Game Engine Architecture";
 *  Bob Nystrom, "Game Programming Patterns" — Update Loop & Event Queue):
 *
 *      ┌───────────────┐   ┌──────────────┐   ┌───────────────┐
 *      │ 1. SIMULASI   │ → │ 2. ANIMASI   │ → │ 3. PRESENTASI │
 *      │ HeadRig pegas │   │ setir/LED/   │   │ CameraDirector│
 *      │ + trauma decay│   │ shake offset │   │ pose kamera   │
 *      └───────────────┘   └──────────────┘   └───────────────┘
 *
 *  Aturan main:
 *  • Urutan sistem TETAP (deterministik) tiap frame — sama seperti fixed
 *    update order engine konsol: simulasi dulu, animasi membaca state
 *    simulasi, presentasi membaca state animasi. Tidak ada sistem yang
 *    membaca "masa depan".
 *  • EVENT QUEUE — hantaman/trauma dari gameplay (tabrakan, kerb, nitro)
 *    masuk antrean dan baru dieksekusi di awal fase simulasi berikutnya,
 *    sehingga tidak ada perubahan state di tengah integrasi pegas
 *    (mencegah glitch order-dependent).
 *  • ZERO-GC FRAME LOOP — semua output memakai objek scratch yang dipakai
 *    ulang antar frame (tidak ada alokasi di hot path).
 *
 *  Pemisahan pendekatan:
 *      math/     → model matematika (pegas, noise, fourier, ackermann)
 *      animator/ → trik animasi (head rig, trauma shake, setir & LED)
 *      graphics/ → teknik jurnal grafika (Fresnel, mirror, PBR, canvas)
 *      engine/   → orkestrasi (file ini + CameraDirector + cockpitView)
 */

import type { CockpitProfile } from '../cockpitProfiles';
import { valueNoise2D } from '../math/noise';
import { createHeadRigOutput, HeadRig, type HeadRigOutput } from '../animator/headRig';
import { createShakeOffsets, TraumaShake, type ShakeOffsets } from '../animator/cameraShake';
import { SteeringWheelAnimator } from '../animator/cockpitAnimator';
import {
  CameraDirector,
  createPovPose,
  type PovCarTelemetry,
  type PovPose,
} from './cameraDirector';

/** Kejadian gameplay yang mempengaruhi kamera/kursi pembalap. */
export enum PovEventType {
  Impact = 0,
  Trauma = 1,
}

interface PovEvent {
  type: PovEventType;
  intensity: number;
}

const MAX_EVENTS_PER_FRAME = 8;

export interface PovFrameState {
  /** Pose kamera dunia lengkap (termasuk elemen untuk cockpitView) */
  pose: PovPose;
  /** Output HeadRig mentah (untuk HUD/debug) */
  head: HeadRigOutput;
  /** Trauma saat ini (0..1) */
  trauma: number;
}

/**
 * Sistem POV — satu pintu masuk untuk RacingEngine.
 * Siklus hidup: createPovSystem() → update() tiap frame → reset() saat balapan
 * baru → dispose() opsional (tidak memegang resource GPU).
 */
export class PovSystem {
  public readonly headRig = new HeadRig();
  public readonly shake = new TraumaShake();
  public readonly wheelAnimator = new SteeringWheelAnimator();
  public readonly camera = new CameraDirector();

  private headOut: HeadRigOutput = createHeadRigOutput();
  private shakeOut: ShakeOffsets = createShakeOffsets();
  private pose: PovPose = createPovPose();
  private frameState: PovFrameState = { pose: this.pose, head: this.headOut, trauma: 0 };
  private events: PovEvent[] = [];

  /** Antrekan hantaman (0..1): tendangan kepala + trauma kamera. */
  public addImpact(intensity: number): void {
    if (this.events.length >= MAX_EVENTS_PER_FRAME) return;
    this.events.push({ type: PovEventType.Impact, intensity });
  }

  /** Antrekan trauma kamera halus (kerb, nitro, near-miss). */
  public addTrauma(amount: number): void {
    if (this.events.length >= MAX_EVENTS_PER_FRAME) return;
    this.events.push({ type: PovEventType.Trauma, intensity: amount });
  }

  public reset(): void {
    this.events.length = 0;
    this.headRig.reset();
    this.shake.reset();
    this.wheelAnimator.reset();
    this.camera.reset();
    this.headOut = createHeadRigOutput();
  }

  /**
   * Satu langkah pipeline penuh (sim → anim → present).
   * `shockScale` mengecilkan/membesarkan trauma shake: cockpit lebih halus
   * (0.18) daripada chase camera (0.5) karena mata berada DI dalam kabin.
   */
  public update(profile: CockpitProfile, car: PovCarTelemetry, shockScale = 0.18): PovFrameState {
    // ── Fase 0: eksekusi antrean event (sekali per frame, sebelum integrasi) ──
    for (let i = 0; i < this.events.length; i++) {
      const ev = this.events[i];
      if (ev.type === PovEventType.Impact) {
        this.headRig.addImpact(ev.intensity);
        this.shake.addTrauma(0.35 + ev.intensity * 0.55);
      } else {
        this.shake.addTrauma(ev.intensity);
      }
    }
    this.events.length = 0;

    // ── Fase 1: SIMULASI — integrasi pegas kepala/vestibular ──
    this.headRig.step(
      profile,
      {
        dt: car.dt,
        speedMs: car.speedMs,
        maxSpeedMs: car.maxSpeedMs,
        lateralSpeed: car.lateralSpeed,
        steerAngle: car.steerAngle,
        bodyRoll: car.bodyRoll,
        bodyPitch: car.bodyPitch,
        rpmNorm: car.rpmNorm,
        nitroActive: car.nitroActive,
        drifting: car.drifting,
        onKerb: car.onKerb,
        didShift: car.didShift,
        shiftDirection: car.shiftDirection,
        timeSec: car.timeSec,
      },
      this.headOut,
    );

    // ── Fase 2: ANIMASI — setir visual (slow-in/out + rate limit) & shake ──
    this.pose.wheelVisualAngleRad = this.wheelAnimator.step(
      car.steerAngle,
      profile.wheelLockMult,
      car.speedMs,
      car.maxSpeedMs,
      car.dt,
    );
    this.shake.step(car.dt, car.timeSec, shockScale, this.shakeOut);

    // Ambient layered rumble: hentakan kerb + vibrasi kecepatan tinggi
    // (trik animator "layers of motion" di atas trauma shake).
    const speedNorm = Math.abs(car.speedMs) / Math.max(1, car.maxSpeedMs);
    const ambient =
      (car.onKerb && Math.abs(car.speedMs) > 10 ? 0.16 * shockScale : 0) +
      (speedNorm > 0.85 ? 0.044 * shockScale * (speedNorm - 0.85) * 4 : 0);
    this.pose.shakeX = this.shakeOut.offsetX;
    this.pose.shakeY = this.shakeOut.offsetY;
    this.pose.shakeRoll = this.shakeOut.rollRad;
    if (ambient > 0) {
      this.pose.shakeX += ambient * (Math.sin(car.timeSec * 67) * 0.65 + valueNoise2D(car.timeSec * 31, 7.7) * 0.35);
      this.pose.shakeY += ambient * (Math.cos(car.timeSec * 83) * 0.65 + valueNoise2D(3.3, car.timeSec * 29) * 0.35);
    }

    // ── Fase 3: PRESENTASI — komposisi pose kamera dunia ──
    this.camera.compose(car, this.headOut, this.pose);

    this.frameState.trauma = this.shake.getTrauma();
    return this.frameState;
  }
}

export function createPovSystem(): PovSystem {
  return new PovSystem();
}
