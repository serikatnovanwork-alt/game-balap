import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStandings,
  computeTransmission,
  createCarState,
  getSurfaceGripAndDrag,
  resolveCarCollisions,
  spawnGridPositions,
  stepCarPhysics,
} from './physics';
import { buildTrackData } from './trackMath';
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
