import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAR_HALF_WIDTH,
  computeAiInput,
  computeStandings,
  computeTransmission,
  createCarState,
  getSurfaceGripAndDrag,
  resetCarToTrack,
  resolveCarCollisions,
  spawnGridPositions,
  stepCarPhysics,
} from './physics';
import { buildTrackData, queryTrackPosition } from './trackMath';
import type { InputState } from './types';

const idleInput: InputState = {
  throttle: false,
  brake: false,
  steerLeft: false,
  steerRight: false,
  handbrake: false,
  nitro: false,
  lookBack: false,
};

test('transmission upshifts cleanly with speed and enters reverse', () => {
  const g1 = computeTransmission(6, 1, 0, 0.016);
  assert.equal(g1.gear, 1);

  const g2 = computeTransmission(18, 1, 0, 0.016);
  assert.equal(g2.gear, 2);
  assert.equal(g2.didShift, true);

  const rev = computeTransmission(-5, 1, 0, 0.016);
  assert.equal(rev.gear, -1);
});

test('surface traction penalizes grass relative to asphalt', () => {
  const asphalt = getSurfaceGripAndDrag('asphalt');
  const kerb = getSurfaceGripAndDrag('kerb');
  const grass = getSurfaceGripAndDrag('grass');
  assert.ok(asphalt.grip > kerb.grip);
  assert.ok(kerb.grip > grass.grip);
  assert.ok(grass.drag > asphalt.drag * 3);
  assert.ok(grass.topSpeedMult < asphalt.topSpeedMult);
});

test('throttle accelerates player and nitro increases speed + consumes bar', () => {
  const track = buildTrackData();
  const slot = spawnGridPositions(track, 1)[0];
  const car = createCarState({
    id: 'p1', name: 'Player', color: '#ff0000', accent: '#ffffff',
    isPlayer: true, x: slot.x, z: slot.z, yaw: slot.yaw, sampleIndex: slot.sampleIndex,
  });

  const gasInput: InputState = { ...idleInput, throttle: true };
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(car, gasInput, track, 0.016, i * 16, 3, true);
  }
  const speedNoNitro = car.speed;
  assert.ok(speedNoNitro > 15, `Car should accelerate forward, got ${speedNoNitro}`);

  const nitroBefore = car.nitro;
  const nitroInput: InputState = { ...idleInput, throttle: true, nitro: true };
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(car, nitroInput, track, 0.016, 1000 + i * 16, 3, true);
  }
  assert.ok(car.speed > speedNoNitro, 'Nitro must boost speed');
  assert.ok(car.nitro < nitroBefore, 'Nitro bar must drain when active');
});

test('car-car collision separates overlapping vehicles and emits event', () => {
  const a = createCarState({
    id: 'a', name: 'A', color: '#f00', accent: '#fff', isPlayer: true,
    x: 0, z: 0, yaw: 0, sampleIndex: 0,
  });
  const b = createCarState({
    id: 'b', name: 'B', color: '#00f', accent: '#fff', isPlayer: false,
    x: 0, z: -1.2, yaw: 0, sampleIndex: 0,
  });
  a.vz = -18;
  b.vz = 5;

  const events = resolveCarCollisions([a, b]);
  assert.equal(events.length, 1);
  assert.equal(events[0].isPlayerInvolved, true);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 1.2);
});

test('computeStandings sorts finished racers ahead by finish time', () => {
  const c1 = createCarState({ id: '1', name: '1', color: '#f00', accent: '#fff', isPlayer: true, x: 0, z: 0, yaw: 0, sampleIndex: 0 });
  const c2 = createCarState({ id: '2', name: '2', color: '#0f0', accent: '#fff', isPlayer: false, x: 0, z: 0, yaw: 0, sampleIndex: 0 });
  const c3 = createCarState({ id: '3', name: '3', color: '#00f', accent: '#fff', isPlayer: false, x: 0, z: 0, yaw: 0, sampleIndex: 0 });

  c1.finished = true; c1.finishTimeMs = 95000;
  c2.finished = true; c2.finishTimeMs = 91000;
  c3.totalProgress = 2.8;

  const standings = computeStandings([c1, c2, c3]);
  assert.equal(standings[0].id, '2');
  assert.equal(standings[1].id, '1');
  assert.equal(standings[2].id, '3');
});

test('stepCarPhysics ignores zero/non-finite dt and auto-recovers NaN car state onto track', () => {
  const track = buildTrackData();
  const slot = spawnGridPositions(track, 1)[0];
  const car = createCarState({
    id: 'p1', name: 'Player', color: '#ff0000', accent: '#ffffff',
    isPlayer: true, x: slot.x, z: slot.z, yaw: slot.yaw, sampleIndex: slot.sampleIndex,
  });

  const noop = stepCarPhysics(car, { ...idleInput, throttle: true }, track, 0, 0, 3, true);
  assert.equal(noop.didShift, false);
  assert.equal(car.speed, 0);

  car.x = Number.NaN;
  car.vz = Number.NaN;
  stepCarPhysics(car, idleInput, track, 0.016, 16, 3, true);
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.z));
  assert.ok(Number.isFinite(car.vx) && Number.isFinite(car.vz));
});

test('stepCarPhysics clamps car inside track guardrails and reports collision', () => {
  const track = buildTrackData();
  const s = track.samples[25];
  const car = createCarState({
    id: 'wall', name: 'WallTest', color: '#f00', accent: '#fff',
    isPlayer: true,
    x: s.x + s.nx * (track.barrierOffset + 2.5),
    z: s.z + s.nz * (track.barrierOffset + 2.5),
    yaw: 0,
    sampleIndex: 25,
  });
  car.vx = s.nx * 18;
  car.vz = s.nz * 18;

  const res = stepCarPhysics(car, idleInput, track, 0.016, 100, 3, true);
  assert.ok(res.collision !== null && !res.collision.isCarHit);
  const q = queryTrackPosition(track, car.x, car.z, car.sampleIndex);
  assert.ok(Math.abs(q.lateralOffset) <= track.barrierOffset - CAR_HALF_WIDTH + 0.15);
});

test('computeAiInput engages reverse unstick recovery when stuck facing backward', () => {
  const track = buildTrackData();
  const slot = spawnGridPositions(track, 1)[0];
  const aiCar = createCarState({
    id: 'ai-stuck', name: 'AI', color: '#0af', accent: '#fff',
    isPlayer: false, x: slot.x, z: slot.z, yaw: slot.yaw + Math.PI, sampleIndex: slot.sampleIndex,
  });
  aiCar.speed = 0.2;

  const input = computeAiInput(aiCar, [aiCar], track, 0, 0.016);
  assert.equal(input.brake, true);
  assert.equal(input.throttle, false);
});

test('resolveCarCollisions separates zero-distance overlap, syncs speeds, and clamps inside barriers', () => {
  const track = buildTrackData();
  const s = track.samples[40];
  const nearWallX = s.x + s.nx * (track.barrierOffset - CAR_HALF_WIDTH - 0.1);
  const nearWallZ = s.z + s.nz * (track.barrierOffset - CAR_HALF_WIDTH - 0.1);

  const a = createCarState({
    id: 'a', name: 'A', color: '#f00', accent: '#fff', isPlayer: true,
    x: nearWallX, z: nearWallZ, yaw: 0, sampleIndex: 40,
  });
  const b = createCarState({
    id: 'b', name: 'B', color: '#00f', accent: '#fff', isPlayer: false,
    x: nearWallX, z: nearWallZ, yaw: 0, sampleIndex: 40,
  });
  a.vx = 10;
  b.vx = -10;

  resolveCarCollisions([a, b], track);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 0.5, 'Zero-distance cars must be separated');
  const qa = queryTrackPosition(track, a.x, a.z, a.sampleIndex);
  const qb = queryTrackPosition(track, b.x, b.z, b.sampleIndex);
  assert.ok(Math.abs(qa.lateralOffset) <= track.barrierOffset - CAR_HALF_WIDTH + 0.15);
  assert.ok(Math.abs(qb.lateralOffset) <= track.barrierOffset - CAR_HALF_WIDTH + 0.15);
  assert.ok(Number.isFinite(a.speed) && Number.isFinite(b.speed));
});

test('resetCarToTrack wraps invalid sampleIndex and resets all dynamic states', () => {
  const track = buildTrackData();
  const car = createCarState({
    id: 'r', name: 'Reset', color: '#f00', accent: '#fff', isPlayer: true,
    x: 999, z: -999, yaw: 2.3, sampleIndex: -12,
  });
  car.vx = 40;
  car.vz = -20;
  car.steerAngle = 0.4;
  car.bodyRollVel = 3.2;
  car.bodyPitchVel = -2.1;
  car.nitroActive = true;
  car.wrongWay = true;

  resetCarToTrack(car, track);
  assert.ok(car.sampleIndex >= 0 && car.sampleIndex < track.samples.length);
  assert.equal(car.speed, 0);
  assert.equal(car.steerAngle, 0);
  assert.equal(car.bodyRollVel, 0);
  assert.equal(car.bodyPitchVel, 0);
  assert.equal(car.nitroActive, false);
  assert.equal(car.wrongWay, false);
});

