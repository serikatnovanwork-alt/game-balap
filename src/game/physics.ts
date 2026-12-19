import {
  angleToForward,
  CHECKPOINT_COUNT,
  headingToAngle,
  isWrongWay,
  queryTrackPosition,
  updateCheckpointProgress,
  type CheckpointState,
} from './trackMath';
import type { InputState, RaceStanding, SurfaceType, TrackData } from './types';

export interface CarState {
  id: string;
  name: string;
  color: string;
  accent: string;
  isPlayer: boolean;
  aiSkill: number;
  topSpeedMult: number;
  accelMult: number;
  handlingMult: number;
  nitroMult: number;
  aiLaneOffset: number;
  aiTargetLaneOffset: number;
  aiLaneTimer: number;

  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number; // local forward is -Z
  angularVel: number;

  speed: number; // signed forward speed (m/s)
  lateralSpeed: number; // signed right speed (m/s)
  steerAngle: number; // visual front wheel angle (rad)
  wheelSpin: number; // accumulated wheel rotation (rad)

  gear: number; // -1 reverse, 1..6 forward
  rpm: number; // 900..9000
  shiftTimer: number; // > 0 brief RPM drop during gear change
  nitro: number; // 0..100
  nitroActive: boolean;
  braking: boolean;
  reversing: boolean;
  drifting: boolean;
  driftAngleDeg: number;
  driftScore: number;
  driftBankTimer: number;
  driftRewardPending: boolean;
  backfireTimer: number;
  prevThrottle: boolean;
  prevRpm: number;

  // Suspension & body micro-dynamics (radians)
  bodyRoll: number;
  bodyPitch: number;
  bodyRollVel: number;
  bodyPitchVel: number;

  surface: SurfaceType;
  sampleIndex: number;
  progressT: number;
  wrongWay: boolean;

  checkpoints: CheckpointState;
  totalProgress: number; // lap + progressT
  currentLapStartMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finishTimeMs: number | null;
  finished: boolean;
  newBestLapPending: boolean;
  finalLapPending: boolean;
  lapCompletePending: boolean;

  lastCollisionImpact: number;
  lastCollisionX: number;
  lastCollisionZ: number;
}

export interface CollisionEvent {
  x: number;
  z: number;
  intensity: number; // 0..1
  isCarHit: boolean;
  isPlayerInvolved: boolean;
}

export const GEAR_RATIOS = [0, 3.6, 2.45, 1.82, 1.42, 1.15, 0.96]; // index 1..6
export const MAX_RPM = 9000;
export const IDLE_RPM = 950;
export const MAX_SPEED_MS = 86; // ~310 km/h (with Nitro up to ~350 km/h)
export const CAR_HALF_LENGTH = 2.25;
export const CAR_HALF_WIDTH = 1.02;
export const CAR_RADIUS = 1.65;

export function createCarState(params: {
  id: string;
  name: string;
  color: string;
  accent: string;
  isPlayer: boolean;
  aiSkill?: number;
  topSpeedMult?: number;
  accelMult?: number;
  handlingMult?: number;
  nitroMult?: number;
  x: number;
  z: number;
  yaw: number;
  laneOffset?: number;
  sampleIndex: number;
}): CarState {
  return {
    id: params.id,
    name: params.name,
    color: params.color,
    accent: params.accent,
    isPlayer: params.isPlayer,
    aiSkill: params.aiSkill ?? 1.0,
    topSpeedMult: params.topSpeedMult ?? 1.0,
    accelMult: params.accelMult ?? 1.0,
    handlingMult: params.handlingMult ?? 1.0,
    nitroMult: params.nitroMult ?? 1.0,
    aiLaneOffset: params.laneOffset ?? 0,
    aiTargetLaneOffset: params.laneOffset ?? 0,
    aiLaneTimer: 2 + Math.random() * 4,

    x: params.x,
    z: params.z,
    vx: 0,
    vz: 0,
    yaw: params.yaw,
    angularVel: 0,

    speed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,

    gear: 1,
    rpm: IDLE_RPM,
    shiftTimer: 0,
    nitro: 60,
    nitroActive: false,
    braking: false,
    reversing: false,
    drifting: false,
    driftAngleDeg: 0,
    driftScore: 0,
    driftBankTimer: 0,
    driftRewardPending: false,
    backfireTimer: 0,
    prevThrottle: false,
    prevRpm: IDLE_RPM,

    bodyRoll: 0,
    bodyPitch: 0,
    bodyRollVel: 0,
    bodyPitchVel: 0,

    surface: 'asphalt',
    sampleIndex: params.sampleIndex,
    progressT: 0,
    wrongWay: false,

    checkpoints: {
      nextCheckpoint: 1,
      passedCount: 0,
      lap: 1,
    },
    totalProgress: 0,
    currentLapStartMs: 0,
    bestLapMs: null,
    lastLapMs: null,
    finishTimeMs: null,
    finished: false,
    newBestLapPending: false,
    finalLapPending: false,
    lapCompletePending: false,

    lastCollisionImpact: 0,
    lastCollisionX: 0,
    lastCollisionZ: 0,
  };
}

export function spawnGridPositions(track: TrackData, count: number) {
  const n = track.samples.length;
  const slots: Array<{ x: number; z: number; yaw: number; sampleIndex: number; laneOffset: number }> = [];
  for (let i = 0; i < count; i++) {
    // Player spawns cleanly on the grid facing forward along the main straight
    // Row spacing ~9m behind start line (so cars pass under the gantry right after GO!)
    const backSamples = 4 + Math.floor(i / 2) * 3;
    const sampleIndex = (n - backSamples) % n;
    const s = track.samples[sampleIndex];
    const side = i % 2 === 0 ? -3.4 : 3.4;
    slots.push({
      x: s.x + s.nx * side,
      z: s.z + s.nz * side,
      yaw: headingToAngle(s.tx, s.tz),
      sampleIndex,
      laneOffset: side,
    });
  }
  return slots;
}

export function computeTransmission(
  speedMs: number,
  currentGear: number,
  shiftTimer: number,
  dt: number,
): { gear: number; rpm: number; shiftTimer: number; didShift: boolean } {
  let didShift = false;
  let newShiftTimer = Math.max(0, shiftTimer - dt);

  if (speedMs < -0.5) {
    const revSpeed = Math.abs(speedMs);
    const rpm = Math.min(MAX_RPM * 0.85, IDLE_RPM + (revSpeed / 24) * 6500);
    return { gear: -1, rpm, shiftTimer: 0, didShift: currentGear !== -1 };
  }

  const absSpeed = Math.max(0, speedMs);
  let gear = Math.max(1, currentGear);

  // Speed thresholds per gear (m/s)
  const upThresholds = [0, 14.5, 26, 39, 53, 68, 999];
  const downThresholds = [0, 0, 11.5, 21.5, 33, 46, 61];

  if (newShiftTimer <= 0) {
    if (gear < 6 && absSpeed > upThresholds[gear]) {
      gear += 1;
      newShiftTimer = 0.14;
      didShift = true;
    } else if (gear > 1 && absSpeed < downThresholds[gear]) {
      gear -= 1;
      newShiftTimer = 0.09;
      didShift = true;
    }
  }

  const gearMaxSpeed = gear === 6 ? 94 : upThresholds[gear] * 1.07;
  const gearMinSpeed = gear === 1 ? 0 : downThresholds[gear] * 0.62;
  const ratio = Math.max(0, Math.min(1, (absSpeed - gearMinSpeed) / Math.max(1, gearMaxSpeed - gearMinSpeed)));
  let rpm = IDLE_RPM + ratio * (MAX_RPM - IDLE_RPM - 350);

  if (newShiftTimer > 0) {
    rpm *= 0.72 + (1 - newShiftTimer / 0.14) * 0.28;
  }

  return {
    gear,
    rpm: Math.max(IDLE_RPM, Math.min(MAX_RPM, rpm)),
    shiftTimer: newShiftTimer,
    didShift,
  };
}

export function getSurfaceGripAndDrag(surface: SurfaceType): { grip: number; drag: number; topSpeedMult: number } {
  switch (surface) {
    case 'asphalt':
      return { grip: 1.0, drag: 0.00052, topSpeedMult: 1.0 };
    case 'kerb':
      return { grip: 0.84, drag: 0.00068, topSpeedMult: 0.96 };
    case 'grass':
      return { grip: 0.48, drag: 0.0029, topSpeedMult: 0.56 };
  }
}

export function computeAiInput(
  car: CarState,
  allCars: CarState[],
  track: TrackData,
  playerProgress: number,
  dt: number,
): InputState {
  const n = track.samples.length;
  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 2.8 + Math.random() * 4.0;
    car.aiTargetLaneOffset = (Math.random() - 0.5) * (track.roadHalfWidth * 1.15);
  }

  // Smoothly blend lane offset
  car.aiLaneOffset += (car.aiTargetLaneOffset - car.aiLaneOffset) * Math.min(1, dt * 1.4);

  // Subtle side-avoidance from nearby cars ahead
  let avoidOffset = 0;
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 14 && dist > 0.1) {
      const { fx, fz } = angleToForward(car.yaw);
      const ahead = dx * fx + dz * fz;
      if (ahead > 0 && ahead < 13) {
        const right = -fz * dx + fx * dz;
        if (Math.abs(right) < 3.6) {
          avoidOffset += right >= 0 ? -4.2 : 4.2;
        }
      }
    }
  }

  const desiredLane = Math.max(
    -track.roadHalfWidth + 2.6,
    Math.min(track.roadHalfWidth - 2.6, car.aiLaneOffset + avoidOffset),
  );

  // Look ahead farther at higher speed
  const lookSteps = Math.max(6, Math.min(16, Math.round(6 + Math.abs(car.speed) * 0.14)));
  const targetSample = track.samples[(car.sampleIndex + lookSteps) % n];
  const tx = targetSample.x + targetSample.nx * desiredLane;
  const tz = targetSample.z + targetSample.nz * desiredLane;

  const dx = tx - car.x;
  const dz = tz - car.z;
  const desiredYaw = Math.atan2(-dx, -dz);
  let yawDiff = desiredYaw - car.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  // Scan upcoming curvature to brake before hairpins
  let maxUpcomingCurv = 0;
  for (let i = 4; i <= 26; i += 2) {
    const c = Math.abs(track.samples[(car.sampleIndex + i) % n].curvature);
    if (c > maxUpcomingCurv) maxUpcomingCurv = c;
  }

  // Gentle rubber-banding to keep the race exciting without feeling unfair
  const gap = playerProgress - car.totalProgress;
  let rubberBand = 1.0;
  if (gap > 0.16) rubberBand = 1.09; // player far ahead -> AI pushes
  else if (gap < -0.14) rubberBand = 0.90; // AI far ahead -> slight lift

  const cornerTargetSpeed = Math.max(
    22,
    Math.min(MAX_SPEED_MS * car.aiSkill * rubberBand, (1.42 / Math.max(0.008, maxUpcomingCurv)) * 0.92),
  );
  const needsBrake = car.speed > cornerTargetSpeed + 3.5;

  const steerThreshold = 0.055;
  // Unstick recovery: if an AI car gets spun backward or pinned nose-first into a barrier,
  // reverse briefly with inverted steering so it backs away and rejoins the racing line cleanly.
  if (Math.abs(car.speed) < 2.2 && Math.abs(yawDiff) > 1.55) {
    return {
      throttle: false,
      brake: true,
      steerLeft: yawDiff < 0,
      steerRight: yawDiff > 0,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
  }

  return {
    throttle: !needsBrake,
    brake: needsBrake,
    steerLeft: yawDiff > steerThreshold,
    steerRight: yawDiff < -steerThreshold,
    handbrake: Math.abs(yawDiff) > 0.72 && car.speed > 26,
    nitro: maxUpcomingCurv < 0.007 && car.speed > 36 && car.nitro > 45 && gap > 0.08,
    lookBack: false,
  };
}

export function stepCarPhysics(
  car: CarState,
  input: InputState,
  track: TrackData,
  dt: number,
  raceTimeMs: number,
  totalLaps: number,
  allowMove: boolean,
): { didShift: boolean; collision: CollisionEvent | null } {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { didShift: false, collision: null };
  }
  if (
    !Number.isFinite(car.x) ||
    !Number.isFinite(car.z) ||
    !Number.isFinite(car.vx) ||
    !Number.isFinite(car.vz) ||
    !Number.isFinite(car.yaw)
  ) {
    resetCarToTrack(car, track);
  }

  const { fx, fz } = angleToForward(car.yaw);
  const rx = -fz;
  const rz = fx;

  let forwardSpeed = car.vx * fx + car.vz * fz;
  let lateralSpeed = car.vx * rx + car.vz * rz;

  const steerInput = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
  const targetSteerAngle = steerInput * Math.max(0.24, 0.56 - Math.abs(forwardSpeed) * 0.0038);
  car.steerAngle += (targetSteerAngle - car.steerAngle) * Math.min(1, dt * 11);

  if (!allowMove) {
    // Allow engine revving on the starting grid during countdown!
    car.braking = input.brake;
    car.reversing = false;
    car.nitroActive = false;
    const revTarget = input.throttle ? 6200 + Math.sin(raceTimeMs * 0.03) * 350 : IDLE_RPM;
    car.rpm += (revTarget - car.rpm) * Math.min(1, dt * 8);
    car.speed = 0;
    car.lateralSpeed = 0;
    return { didShift: false, collision: null };
  }

  // Track query
  const q = queryTrackPosition(track, car.x, car.z, car.sampleIndex);
  car.surface = q.surface;
  car.sampleIndex = q.sampleIndex;
  car.progressT = q.progressT;
  const surf = getSurfaceGripAndDrag(car.surface);

  // Nitro boost
  const wantsNitro = input.nitro && car.nitro > 1 && input.throttle && forwardSpeed > -1;
  car.nitroActive = wantsNitro;
  if (wantsNitro) {
    car.nitro = Math.max(0, car.nitro - dt * 26);
  } else if (!car.drifting) {
    // tiny passive regen so player isn't completely starved
    car.nitro = Math.min(100, car.nitro + dt * 1.1);
  }

  const maxSpeed =
    MAX_SPEED_MS *
    car.topSpeedMult *
    surf.topSpeedMult *
    (wantsNitro ? 1.16 : 1.0) *
    (car.isPlayer ? 1.0 : car.aiSkill);

  // Non-linear Simcade acceleration curve (strong low-end punch, tapering near top speed)
  car.braking = false;
  car.reversing = false;
  let longAccel = 0;

  if (input.throttle) {
    if (forwardSpeed < -1.0) {
      longAccel = 36;
      car.braking = true;
    } else {
      const speedNorm = Math.max(0, Math.min(1, forwardSpeed / maxSpeed));
      const baseAccel = 28.5 * car.accelMult * Math.pow(1 - speedNorm * 0.72, 1.15);
      const shiftPenalty = car.shiftTimer > 0 ? 0.55 : 1.0;
      const nitroBonus = wantsNitro ? 15.5 * car.nitroMult : 0;
      longAccel = (baseAccel * shiftPenalty + nitroBonus) * (car.surface === 'grass' ? 0.72 : 1.0);
    }
  }

  if (input.brake) {
    if (forwardSpeed > 1.2) {
      longAccel -= 40.0 * surf.grip;
      car.braking = true;
    } else {
      // Reverse
      longAccel -= 16.5;
      car.reversing = true;
    }
  }

  // Rolling resistance + aerodynamic quadratic drag
  const dragForce = surf.drag * forwardSpeed * Math.abs(forwardSpeed) + 0.24 * forwardSpeed;
  longAccel -= dragForce;

  // Handbrake slows slightly and cuts rear grip
  if (input.handbrake && Math.abs(forwardSpeed) > 6) {
    longAccel -= Math.sign(forwardSpeed) * 9.5;
    car.braking = true;
  }

  forwardSpeed += longAccel * dt;
  if (forwardSpeed > maxSpeed * 1.06) {
    forwardSpeed += (maxSpeed - forwardSpeed) * Math.min(1, dt * 4);
  }
  if (forwardSpeed < -24) forwardSpeed = -24;

  // Steering & Drift / Handbrake dynamics
  const absSpeed = Math.abs(forwardSpeed);
  const speedTurnFactor = Math.min(1, absSpeed / 6.5) * (1 - Math.min(0.42, absSpeed / 160));
  const reverseSign = forwardSpeed >= -0.2 ? 1 : -1;

  const slipThreshold = 8.5;
  const isInitiatingDrift = input.handbrake && absSpeed > 13 && Math.abs(steerInput) > 0.1;
  const driftSlip = Math.abs(lateralSpeed) > slipThreshold || isInitiatingDrift;

  const turnRate =
    (isInitiatingDrift ? 2.85 : driftSlip ? 2.35 : 1.92) *
    (0.85 + car.handlingMult * 0.15);

  const targetAngVel = steerInput * turnRate * speedTurnFactor * reverseSign;
  car.angularVel += (targetAngVel - car.angularVel) * Math.min(1, dt * (isInitiatingDrift ? 9.5 : 8.0));
  car.yaw += car.angularVel * dt;

  // Lateral grip: handbrake cuts rear traction so tail swings smoothly
  const latGrip =
    (isInitiatingDrift ? 1.55 : driftSlip ? 2.8 * surf.grip : 8.6 * surf.grip) *
    (0.82 + car.handlingMult * 0.18);

  lateralSpeed *= Math.exp(-latGrip * dt);

  // Subtle counter-steer kick during drift
  if (isInitiatingDrift) {
    lateralSpeed += steerInput * 12.0 * dt * Math.min(1, absSpeed / 30);
  }

  // Clamp extreme sideways velocity
  lateralSpeed = Math.max(-28, Math.min(28, lateralSpeed));

  // Recombine velocity in world space along updated heading
  const newFwd = angleToForward(car.yaw);
  const newRightX = -newFwd.fz;
  const newRightZ = newFwd.fx;
  car.vx = newFwd.fx * forwardSpeed + newRightX * lateralSpeed;
  car.vz = newFwd.fz * forwardSpeed + newRightZ * lateralSpeed;

  car.x += car.vx * dt;
  car.z += car.vz * dt;

  car.speed = forwardSpeed;
  car.lateralSpeed = lateralSpeed;
  car.wheelSpin += (forwardSpeed / 0.36) * dt; // 0.36m wheel radius

  // Drift state, Nitro recharge & score bank
  const slipAngleRad = absSpeed > 8 ? Math.atan2(Math.abs(lateralSpeed), Math.max(1, absSpeed)) : 0;
  car.driftAngleDeg = Math.round((slipAngleRad * 180) / Math.PI);
  const isNowDrifting = car.driftAngleDeg >= 10 && absSpeed > 15 && car.surface !== 'grass';
  car.drifting = isNowDrifting;

  if (isNowDrifting) {
    car.driftScore += Math.round((car.driftAngleDeg * absSpeed * 0.45) * dt);
    car.nitro = Math.min(100, car.nitro + dt * 13.5);
    car.driftBankTimer = 0.75;
  } else if (car.driftBankTimer > 0) {
    car.driftBankTimer -= dt;
    if (car.driftBankTimer <= 0) {
      if (car.driftScore >= 220 && car.isPlayer) {
        car.driftRewardPending = true;
      }
      car.driftScore = 0;
    }
  }

  // Backfire detection (lifting off throttle at high RPM)
  car.backfireTimer = Math.max(0, car.backfireTimer - dt);
  if (car.prevThrottle && !input.throttle && car.prevRpm > 6200) {
    car.backfireTimer = 0.16;
  }
  car.prevThrottle = input.throttle;
  car.prevRpm = car.rpm;

  // Automatic 6-speed transmission
  const trans = computeTransmission(car.speed, car.gear, car.shiftTimer, dt);
  car.gear = trans.gear;
  car.rpm = trans.rpm;
  car.shiftTimer = trans.shiftTimer;

  // Spring-damped suspension body dynamics (roll, squat, nose dive)
  const targetRoll = Math.max(-0.085, Math.min(0.085, lateralSpeed * 0.0042 + steerInput * Math.min(1, absSpeed / 30) * 0.048));
  const targetPitch = Math.max(-0.055, Math.min(0.055, longAccel * -0.0014 - (wantsNitro ? 0.022 : 0)));
  const springK = 52;
  const springD = 9.5;
  car.bodyRollVel += ((targetRoll - car.bodyRoll) * springK - car.bodyRollVel * springD) * dt;
  car.bodyPitchVel += ((targetPitch - car.bodyPitch) * springK - car.bodyPitchVel * springD) * dt;
  car.bodyRoll += car.bodyRollVel * dt;
  car.bodyPitch += car.bodyPitchVel * dt;

  // Guardrail elastic collision
  let collision: CollisionEvent | null = null;
  const qAfter = queryTrackPosition(track, car.x, car.z, car.sampleIndex);
  const maxOffset = track.barrierOffset - CAR_HALF_WIDTH;
  if (Math.abs(qAfter.lateralOffset) > maxOffset) {
    const sign = Math.sign(qAfter.lateralOffset);
    const excess = Math.abs(qAfter.lateralOffset) - maxOffset;
    car.x -= qAfter.sample.nx * sign * (excess + 0.05);
    car.z -= qAfter.sample.nz * sign * (excess + 0.05);

    const vn = car.vx * (qAfter.sample.nx * sign) + car.vz * (qAfter.sample.nz * sign);
    if (vn > 0) {
      // Elastic wall bounce + speed penalty proportional to impact angle
      const restitution = 0.38;
      car.vx -= (1 + restitution) * vn * qAfter.sample.nx * sign;
      car.vz -= (1 + restitution) * vn * qAfter.sample.nz * sign;
      const impactIntensity = Math.min(1, vn / 22);
      const speedRetain = Math.max(0.55, 0.94 - impactIntensity * 0.35);
      car.vx *= speedRetain;
      car.vz *= speedRetain;

      car.lastCollisionImpact = impactIntensity;
      car.lastCollisionX = car.x + qAfter.sample.nx * sign * CAR_HALF_WIDTH;
      car.lastCollisionZ = car.z + qAfter.sample.nz * sign * CAR_HALF_WIDTH;
      collision = {
        x: car.lastCollisionX,
        z: car.lastCollisionZ,
        intensity: impactIntensity,
        isCarHit: false,
        isPlayerInvolved: car.isPlayer,
      };
    }
  }

  // Checkpoint anti-cheat & lap tracking
  car.sampleIndex = qAfter.sampleIndex;
  car.progressT = qAfter.progressT;
  car.wrongWay = isWrongWay(qAfter.sample, newFwd.fx, newFwd.fz, absSpeed);

  if (!car.finished) {
    const prevLap = car.checkpoints.lap;
    const cpResult = updateCheckpointProgress(car.checkpoints, car.sampleIndex, track.samples.length);
    car.checkpoints = cpResult.checkpointState;

    if (cpResult.crossedFinishLine) {
      const lapDuration = raceTimeMs - car.currentLapStartMs;
      car.currentLapStartMs = raceTimeMs;
      car.lastLapMs = lapDuration;
      if (car.bestLapMs === null || lapDuration < car.bestLapMs) {
        car.bestLapMs = lapDuration;
        if (prevLap >= 1) car.newBestLapPending = true;
      }
      car.lapCompletePending = true;

      if (car.checkpoints.lap > totalLaps) {
        car.finished = true;
        car.finishTimeMs = raceTimeMs;
      } else if (car.checkpoints.lap === totalLaps) {
        car.finalLapPending = true;
      }
    }

    // Handle initial spawn right behind start/finish line so progress starts near 0 rather than 1.0
    const normalizedT =
      car.checkpoints.passedCount === 0 && car.progressT > 0.85
        ? car.progressT - 1
        : car.progressT;
    car.totalProgress = (car.checkpoints.lap - 1) + normalizedT;
  } else {
    car.totalProgress = totalLaps + 1;
  }

  return { didShift: trans.didShift, collision };
}

export function resolveCarCollisions(cars: CarState[], track?: TrackData): CollisionEvent[] {
  const events: CollisionEvent[] = [];
  const minDist = CAR_RADIUS * 1.95;

  const syncCarSpeeds = (c: CarState) => {
    const fwd = angleToForward(c.yaw);
    const rx = -fwd.fz;
    const rz = fwd.fx;
    c.speed = c.vx * fwd.fx + c.vz * fwd.fz;
    c.lateralSpeed = c.vx * rx + c.vz * rz;
  };

  const clampInsideBarriers = (c: CarState) => {
    if (!track) return;
    const q = queryTrackPosition(track, c.x, c.z, c.sampleIndex);
    const maxOffset = track.barrierOffset - CAR_HALF_WIDTH;
    if (Math.abs(q.lateralOffset) > maxOffset) {
      const sign = Math.sign(q.lateralOffset);
      const excess = Math.abs(q.lateralOffset) - maxOffset;
      c.x -= q.sample.nx * sign * (excess + 0.04);
      c.z -= q.sample.nz * sign * (excess + 0.04);
    }
  };

  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);

      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        const overlap = (minDist - dist) * 0.52;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        clampInsideBarriers(a);
        clampInsideBarriers(b);

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;

        if (velAlongNormal < 0) {
          const restitution = 0.45;
          const jImp = (-(1 + restitution) * velAlongNormal) * 0.5;
          a.vx -= jImp * nx;
          a.vz -= jImp * nz;
          b.vx += jImp * nx;
          b.vz += jImp * nz;

          syncCarSpeeds(a);
          syncCarSpeeds(b);

          const intensity = Math.min(1, Math.abs(velAlongNormal) / 18);
          if (intensity > 0.08) {
            events.push({
              x: (a.x + b.x) * 0.5,
              z: (a.z + b.z) * 0.5,
              intensity,
              isCarHit: true,
              isPlayerInvolved: a.isPlayer || b.isPlayer,
            });
          }
        }
      }
    }
  }
  return events;
}

export function resetCarToTrack(car: CarState, track: TrackData): void {
  const n = track.samples.length;
  const safeIdx = n > 0 ? ((Math.floor(car.sampleIndex) % n) + n) % n : 0;
  const s = track.samples[safeIdx];
  car.sampleIndex = safeIdx;
  car.x = s.x;
  car.z = s.z;
  car.vx = 0;
  car.vz = 0;
  car.speed = 0;
  car.lateralSpeed = 0;
  car.angularVel = 0;
  car.steerAngle = 0;
  car.shiftTimer = 0;
  car.yaw = headingToAngle(s.tx, s.tz);
  car.nitroActive = false;
  car.braking = false;
  car.reversing = false;
  car.drifting = false;
  car.driftAngleDeg = 0;
  car.driftScore = 0;
  car.driftBankTimer = 0;
  car.bodyRoll = 0;
  car.bodyPitch = 0;
  car.bodyRollVel = 0;
  car.bodyPitchVel = 0;
  car.wrongWay = false;
}

export function computeStandings(cars: CarState[]): RaceStanding[] {
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  return sorted.map((c, idx) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    isPlayer: c.isPlayer,
    position: idx + 1,
    totalTimeMs: c.finishTimeMs,
    bestLapMs: c.bestLapMs,
    finished: c.finished,
    lap: Math.min(c.checkpoints.lap, Math.max(1, c.checkpoints.lap)),
  }));
}

export function getCheckpointsConstant(): number {
  return CHECKPOINT_COUNT;
}
