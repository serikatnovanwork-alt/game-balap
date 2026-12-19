import test from 'node:test';
import assert from 'node:assert/strict';
import { getLuxuryCarById } from '../carCatalog';
import { getCockpitProfile } from './cockpitProfiles';
import {
  angleDelta,
  damp,
  easeOutBack,
  lerpAngle,
  moveTowards,
  smoothstep,
} from './math/easing';
import { applySpringImpulse, createSpringState, stepSpring } from './math/springs';
import { fbm2D, valueNoise2D } from './math/noise';
import { ackermannAngles, selfCenteringTorque, speedSensitiveWheelLock } from './math/steering';
import { engineHarmonic, engineVibrationAmplitude } from './math/harmonics';
import { solveTwoBoneIK, vec3 } from './math/ik';
import { createShakeOffsets, TraumaShake } from './animator/cameraShake';
import { computeShiftLedColors, SteeringWheelAnimator } from './animator/cockpitAnimator';
import { createHandGripState, DriverHandsAnimator } from './animator/handsRig';
import { createPovSystem } from './engine/povPipeline';
import type { PovCarTelemetry } from './engine/cameraDirector';

function baseTelemetry(overrides: Partial<PovCarTelemetry> = {}): PovCarTelemetry {
  return {
    x: 10,
    z: -4,
    yaw: 0.7,
    speedMs: 40,
    maxSpeedMs: 90,
    lateralSpeed: 2,
    steerAngle: 0.2,
    bodyRoll: 0.05,
    bodyPitch: -0.02,
    rpmNorm: 0.7,
    nitroActive: false,
    drifting: false,
    onKerb: false,
    didShift: false,
    shiftDirection: 0,
    lookBack: false,
    dt: 1 / 60,
    timeSec: 1.25,
    ...overrides,
  };
}

// ───────────────────────────── MATEMATIKA ─────────────────────────────

test('math/easing: damp frame-rate independent convergence & angle wrap-around', () => {
  // Exponential damp mendekati target tanpa melewatinya
  let v = 0;
  for (let i = 0; i < 120; i++) v = damp(v, 1, 8, 1 / 60);
  assert.ok(Math.abs(v - 1) < 1e-3, 'damp should converge to target');
  assert.ok(v <= 1 + 1e-9, 'damp must never overshoot');

  // angleDelta memilih jalur terpendek pada lingkaran
  assert.ok(Math.abs(angleDelta(0.1, -0.1) + 0.2) < 1e-9);
  assert.ok(Math.abs(Math.abs(angleDelta(0, Math.PI * 1.9)) - 0.1 * Math.PI) < 1e-6);
  assert.ok(Math.abs(lerpAngle(0.0, Math.PI * 1.9, 0.5)) < 0.2);

  // smoothstep: identitas di edge, turunan nol di ujung
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 1), 1);

  // easeOutBack overshoot di tengah (trik animator)
  assert.ok(easeOutBack(0.7) > 1, 'overshoot expected before settle');

  // moveTowards tidak pernah melewati target
  assert.equal(moveTowards(0.95, 1, 0.2), 1);
});

test('math/springs: symplectic Euler stabil, impuls menghasilkan follow-through', () => {
  const s = createSpringState(0);
  applySpringImpulse(s, 5);
  let maxPos = 0;
  for (let i = 0; i < 240; i++) {
    stepSpring(s, 0, { omegaN: 12, dampingRatio: 0.9 }, 1 / 60);
    maxPos = Math.max(maxPos, Math.abs(s.pos));
    assert.ok(Number.isFinite(s.pos) && Number.isFinite(s.vel), 'spring must stay finite');
  }
  assert.ok(maxPos > 0.05, 'impulse should visibly displace the spring');
  assert.ok(Math.abs(s.pos) < 0.02, 'critically damped spring must settle back to target');

  // dt besar (20 fps) dengan tuning rig standar tetap ter-bounded
  // (syarat symplectic: omegaN * dt < 1 → 12 * 0.05 = 0.6 aman)
  const s2 = createSpringState(0);
  applySpringImpulse(s2, 5);
  for (let i = 0; i < 60; i++) stepSpring(s2, 0, { omegaN: 12, dampingRatio: 0.8 }, 0.05);
  assert.ok(Math.abs(s2.pos) < 2, 'spring must remain bounded even at 20fps');
});

test('math/noise: deterministik, kontinu, dan ter-bounding', () => {
  assert.equal(valueNoise2D(3.7, -2.2), valueNoise2D(3.7, -2.2), 'noise must be deterministic');
  // Kontinuitas: pergeseran kecil menghasilkan perubahan kecil (tidak "kedut")
  for (let i = 0; i < 20; i++) {
    const x = i * 0.37;
    const a = valueNoise2D(x, 1.3);
    const b = valueNoise2D(x + 0.01, 1.3);
    assert.ok(Math.abs(a - b) < 0.12, 'value noise must be continuous');
    assert.ok(Math.abs(a) <= 1.2);
    assert.ok(Math.abs(fbm2D(x, 2.1, 3)) <= 1.2);
  }
});

test('math/steering: geometri Ackermann & rasio setir kecepatan-sensitif', () => {
  const { innerAngle, outerAngle } = ackermannAngles(0.3, 2.7, 1.6);
  assert.ok(Math.abs(innerAngle) > Math.abs(outerAngle), 'inner wheel must steer sharper');
  assert.ok(Math.sign(innerAngle) === Math.sign(outerAngle));

  const lockLow = speedSensitiveWheelLock(2.4, 5, 90);
  const lockHigh = speedSensitiveWheelLock(2.4, 85, 90);
  assert.ok(lockLow > lockHigh, 'visual wheel lock must shrink at speed');
  assert.ok(lockLow <= 2.4 * 1.001);

  // Torsi self-centering berlawanan dengan sudut setir
  assert.ok(selfCenteringTorque(0.3, 30) < 0);
  assert.ok(selfCenteringTorque(-0.3, 30) > 0);
});

test('math/harmonics: deret Fourier mesin ter-bounding dan EV hening', () => {
  for (let i = 0; i < 50; i++) {
    const v = engineHarmonic(i * 0.017, i / 50);
    assert.ok(Math.abs(v) <= 1.01);
    assert.ok(Number.isFinite(v));
  }
  assert.ok(engineVibrationAmplitude(0, 1) === 0, 'EV (amplitude 0) must be silent');
  assert.ok(engineVibrationAmplitude(0.01, 1) > engineVibrationAmplitude(0.01, 0));
});

test('math/ik: two-bone IK (hukum cosinus) menempatkan siku tepat & aman', () => {
  const root = vec3(0, 0, 0);
  const target = vec3(0.3, 0.1, 0.4);
  const pole = vec3(0, -1, 0.2);
  const upper = 0.285;
  const lower = 0.272;
  const elbow = vec3();

  const stretch = solveTwoBoneIK(root, target, upper, lower, pole, elbow);
  assert.equal(stretch, 0, 'target dalam jangkauan -> tanpa stretch');
  // Jarak root-elbow = panjang lengan atas, elbow-target = lengan bawah
  const dRootElbow = Math.hypot(elbow.x - root.x, elbow.y - root.y, elbow.z - root.z);
  const dElbowTarget = Math.hypot(elbow.x - target.x, elbow.y - target.y, elbow.z - target.z);
  assert.ok(Math.abs(dRootElbow - upper) < 1e-6, 'IK must place elbow exactly on upper-arm sphere');
  assert.ok(Math.abs(dElbowTarget - lower) < 1e-6, 'IK must place elbow exactly on forearm sphere');
  // Siku melengkung ke arah pole (bawah) - bukan lurus
  assert.ok(elbow.y < 0, 'elbow should bend toward the pole (down)');

  // Target terlalu jauh -> lengan lurus (stretched=1), tetap finite
  const stretch2 = solveTwoBoneIK(root, vec3(2, 0, 0), upper, lower, pole, elbow);
  assert.equal(stretch2, 1, 'over-reach must report stretch');
  assert.ok(Number.isFinite(elbow.x) && Number.isFinite(elbow.y));

  // Target tepat di bahu -> tidak NaN (fallback pole)
  const stretch3 = solveTwoBoneIK(root, vec3(0, 0, 0), upper, lower, vec3(1, 0, 0), elbow);
  assert.ok(stretch3 >= 0);
  assert.ok(Number.isFinite(elbow.x) && Number.isFinite(elbow.y) && Number.isFinite(elbow.z));
});

// ───────────────────────────── TRIK ANIMATOR ─────────────────────────────

test('animator/cameraShake: trauma meluruh, magnitudo = trauma², offset ter-bounding', () => {
  const shake = new TraumaShake();
  const out = createShakeOffsets();
  shake.addTrauma(1.0);
  assert.equal(shake.getTrauma(), 1);
  const t0 = shake.getTrauma();
  for (let i = 0; i < 120; i++) shake.step(1 / 60, i / 60, 0.5, out);
  assert.ok(shake.getTrauma() < t0, 'trauma must decay over time');
  assert.ok(Math.abs(out.offsetX) < 0.5 && Math.abs(out.offsetY) < 0.5);
  assert.ok(Number.isFinite(out.rollRad));

  // Trauma kecil menghasilkan getaran yang jauh lebih kecil dari trauma penuh
  const s1 = new TraumaShake();
  const s2 = new TraumaShake();
  s1.addTrauma(0.15);
  s2.addTrauma(0.95);
  const o1 = createShakeOffsets();
  const o2 = createShakeOffsets();
  let m1 = 0;
  let m2 = 0;
  for (let i = 0; i < 30; i++) {
    s1.step(1 / 60, i * 0.13, 0.5, o1);
    s2.step(1 / 60, i * 0.13, 0.5, o2);
    m1 = Math.max(m1, Math.hypot(o1.offsetX, o1.offsetY));
    m2 = Math.max(m2, Math.hypot(o2.offsetX, o2.offsetY));
  }
  assert.ok(m2 > m1 * 3, 'quadratic trauma curve: near-full trauma dwarfs small bumps');
});

test('animator/cockpitAnimator: setir slow-in/slow-out menuju target & LED anticipation', () => {
  const wheel = new SteeringWheelAnimator();
  let angle = 0;
  for (let i = 0; i < 300; i++) {
    angle = wheel.step(0.3, 2.0, 10, 90, 1 / 60);
  }
  const lock = speedSensitiveWheelLock(2.0, 10, 90);
  assert.ok(Math.abs(angle - 0.3 * lock) < 0.02, 'wheel visual angle should settle at target');
  assert.ok(Math.abs(angle) <= 0.3 * lock + 0.1, 'wheel must stay bounded');

  // LED anticipation: rpm 0.8 menyalakan LED berthreshold ≤ 0.8 saja
  const leds = new Array(9).fill(0);
  computeShiftLedColors(0.8, 0.25, leds);
  assert.equal(leds[0], 0x22c55e, 'low-threshold LEDs lit at high rpm');
  assert.equal(leds[8], 0x1b2230, 'highest-threshold LED dark below its threshold');
  // Over-rev berkedip biru (shift light flash)
  computeShiftLedColors(0.95, 0.125, leds); // floor(0.125*16)=2 (even) → flash
  assert.equal(leds[0], 0x38bdf8);
});

test('animator/handsRig: grip slide di setir + wrist overlap + breathing', () => {
  const rig = new DriverHandsAnimator();
  const grip = createHandGripState();

  // Setir lurus: tangan tepat di 9 & 3 o'clock, tanpa twist
  rig.step(0, 0, 1 / 60, 0, grip);
  assert.ok(Math.abs(grip.rightGripAngleRad - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(grip.leftGripAngleRad + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(grip.wristCompRad) < 1e-6);

  // Setir mendekati batas: grip meluncur ke bawah rim (maks GRIP_SLIDE_LIMIT_RAD)
  rig.reset();
  rig.step(1.6, 0, 1 / 60, 0.1, grip);
  const slideR = grip.rightGripAngleRad - Math.PI / 2;
  assert.ok(slideR > 0.15, 'grip should slide near the wheel lock');
  assert.ok(slideR <= 0.21 + 1e-9, 'slide must stay within GRIP_SLIDE_LIMIT_RAD');
  // Arah slide mengikuti arah putaran setir
  rig.reset();
  rig.step(-1.6, 0, 1 / 60, 0.1, grip);
  assert.ok(grip.rightGripAngleRad - Math.PI / 2 < -0.15);

  // Wrist overlap: steady state = -0.35 * sudut setir (tangan tidak ikut memuntir penuh)
  rig.reset();
  for (let i = 0; i < 90; i++) rig.step(0.8, 0, 1 / 60, i / 60, grip);
  assert.ok(Math.abs(grip.wristCompRad + 0.35 * 0.8) < 0.02, 'wrist compensation should settle at -0.35*psi');

  // Breathing halus & finite
  assert.ok(Math.abs(grip.breathX) < 0.01 && Number.isFinite(grip.breathY));
});

// ───────────────────────────── ARSITEKTUR ENGINE ─────────────────────────────

test('engine/povPipeline: pipeline sim→anim→present menghasilkan pose final yang valid', () => {
  const profile = getCockpitProfile(getLuxuryCarById('car-001'));
  const pov = createPovSystem();

  const frame = pov.update(profile, baseTelemetry(), 0.18);
  assert.ok(Number.isFinite(frame.pose.eyeX) && Number.isFinite(frame.pose.eyeY));
  assert.ok(Number.isFinite(frame.pose.lookX) && Number.isFinite(frame.pose.lookZ));
  assert.ok(Number.isFinite(frame.pose.wheelVisualAngleRad));
  assert.ok(frame.pose.fovDeg >= profile.baseFov - 1);

  // Event impact: tendangan kepala + trauma dieksekusi di frame berikutnya
  pov.addImpact(0.8);
  const f2 = pov.update(profile, baseTelemetry({ didShift: true, shiftDirection: 1 }), 0.18);
  assert.ok(f2.trauma > 0, 'impact must queue trauma for the pipeline');
  assert.ok(f2.pose.rightPaddlePull > 0.7, 'upshift paddle pull (follow-through) must fire');

  // Glance behind: gaze menuju ke belakang, mata tetap di kursi
  const pov2 = createPovSystem();
  for (let i = 0; i < 90; i++) {
    pov2.update(profile, baseTelemetry({ lookBack: true, dt: 1 / 60, timeSec: i / 60 }), 0.18);
  }
  assert.ok(Math.abs(pov2.camera.getGlanceYaw()) > Math.PI * 0.8, 'head should turn ~180° when looking back');

  // reset mengembalikan semua state
  pov.reset();
  const f3 = pov.update(profile, baseTelemetry(), 0.18);
  assert.equal(f3.trauma, 0, 'reset must clear trauma');
});
