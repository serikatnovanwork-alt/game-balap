import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackData,
  CHECKPOINT_COUNT,
  isWrongWay,
  queryTrackPosition,
  updateCheckpointProgress,
} from './trackMath';
import { CIRCUITS } from './circuits';
import { LUXURY_CARS } from './carCatalog';

test('buildTrackData builds closed circuit with valid length and bounds', () => {
  const track = buildTrackData();
  assert.ok(track.samples.length > 200);
  assert.ok(track.totalLength > 800, `Expected circuit > 800m, got ${track.totalLength}`);
  assert.equal(track.checkpointIndices.length, CHECKPOINT_COUNT);
  assert.ok(track.brakeMarkers.length >= 3, 'Expected braking marker boards before sharp turns');
});

test('queryTrackPosition distinguishes asphalt center from grass runoff', () => {
  const track = buildTrackData();
  const s = track.samples[10];
  const center = queryTrackPosition(track, s.x, s.z, 10);
  assert.equal(center.surface, 'asphalt');
  assert.ok(Math.abs(center.lateralOffset) < 0.5);

  const farOut = queryTrackPosition(track, s.x + s.nx * 15, s.z + s.nz * 15, 10);
  assert.equal(farOut.surface, 'grass');
});

test('anti-cheat checkpoint system prevents lap skip at start/finish', () => {
  const totalSamples = 400;
  let state = { nextCheckpoint: 1, passedCount: 0, lap: 1 };

  // Crossing index 0 repeatedly without passing checkpoints must NOT increment lap
  const cheated = updateCheckpointProgress(state, 0, totalSamples);
  assert.equal(cheated.crossedFinishLine, false);
  assert.equal(cheated.checkpointState.lap, 1);

  // Passing checkpoints sequentially then crossing 0 increments lap validly
  for (let cp = 1; cp < CHECKPOINT_COUNT; cp++) {
    const sampleIdx = Math.floor((cp / CHECKPOINT_COUNT) * totalSamples) + 1;
    const res = updateCheckpointProgress(state, sampleIdx, totalSamples);
    assert.equal(res.crossedFinishLine, false);
    state = res.checkpointState;
  }

  const finish = updateCheckpointProgress(state, 2, totalSamples);
  assert.equal(finish.crossedFinishLine, true);
  assert.equal(finish.checkpointState.lap, 2);
});

test('isWrongWay flags reverse heading above threshold speed', () => {
  const track = buildTrackData();
  const s = track.samples[0];
  assert.equal(isWrongWay(s, s.tx, s.tz, 30), false);
  assert.equal(isWrongWay(s, -s.tx, -s.tz, 30), true);
  assert.equal(isWrongWay(s, -s.tx, -s.tz, 2), false); // stationary or slow turn
});

test('all 5 switchable circuits build valid closed tracks', () => {
  assert.equal(CIRCUITS.length, 5);
  for (const circuit of CIRCUITS) {
    const track = buildTrackData(circuit.id);
    assert.ok(track.samples.length > 200, `${circuit.id} samples too few`);
    assert.ok(track.totalLength > 900, `${circuit.id} length too short: ${track.totalLength}`);
    assert.equal(track.checkpointIndices.length, CHECKPOINT_COUNT);
    for (const s of track.samples) {
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.z), `${circuit.id} non-finite sample`);
    }
  }
});

test('luxury car catalog contains 100 unique cars with valid specs', () => {
  assert.equal(LUXURY_CARS.length, 100);
  const ids = new Set(LUXURY_CARS.map((c) => c.id));
  assert.equal(ids.size, 100);
  const modelsUsed = new Set(LUXURY_CARS.map((c) => c.modelKey));
  assert.equal(modelsUsed.size, 18, 'All 18 downloaded 3D car chassis should be used across the 100 cars');
  for (const car of LUXURY_CARS) {
    assert.ok(car.topSpeedKmh >= 240 && car.topSpeedKmh <= 500);
    assert.ok(car.topSpeedMult > 0.8 && car.topSpeedMult < 1.3);
    assert.ok(car.accelMult > 0.8 && car.accelMult < 1.3);
    assert.ok(car.engineSound.engineLabel.length > 3, `Missing engine label on ${car.id}`);
    assert.ok(car.engineSound.redlineRpm >= 5500 && car.engineSound.redlineRpm <= 20000);
    assert.ok(car.engineSound.combustionGain > 0 || car.engineSound.evWhine > 0);
  }
  const archSet = new Set(LUXURY_CARS.map((c) => c.engineSound.architecture));
  assert.ok(archSet.size >= 14, `Expected >= 14 distinct engine sound architectures, got ${archSet.size}`);
  // Spot check iconic acoustic contrasts:
  const ferrari458 = LUXURY_CARS.find((c) => c.id === 'car-001')!;
  const bugattiW16 = LUXURY_CARS.find((c) => c.id === 'car-002')!;
  const rimacEv = LUXURY_CARS.find((c) => c.id === 'car-005')!;
  const rollsV12 = LUXURY_CARS.find((c) => c.id === 'car-067')!;
  const f1 = LUXURY_CARS.find((c) => c.id === 'car-058')!;
  assert.equal(ferrari458.engineSound.architecture, 'flat-plane-v8');
  assert.equal(bugattiW16.engineSound.architecture, 'quad-turbo-w16');
  assert.equal(rimacEv.engineSound.combustionGain, 0);
  assert.ok(rimacEv.engineSound.evWhine >= 0.9);
  assert.equal(rollsV12.engineSound.architecture, 'luxury-v12-silky');
  assert.equal(f1.engineSound.architecture, 'formula-f1');
  assert.equal(f1.engineSound.redlineRpm, 15000);
});

test('queryTrackPosition recovers cleanly from non-finite coordinates and invalid hints', () => {
  const track = buildTrackData();
  const res = queryTrackPosition(track, Number.NaN, Number.POSITIVE_INFINITY, -999);
  assert.ok(Number.isFinite(res.lateralOffset));
  assert.ok(Number.isFinite(res.progressT));
  assert.ok(res.sampleIndex >= 0 && res.sampleIndex < track.samples.length);
});

test('updateCheckpointProgress safely wraps negative and out-of-range sample indices', () => {
  const totalSamples = 420;
  const init = { nextCheckpoint: 1, passedCount: 0, lap: 1 };
  const over = updateCheckpointProgress(init, totalSamples, totalSamples);
  assert.equal(over.crossedFinishLine, false);
  assert.equal(over.checkpointState.lap, 1);

  const neg = updateCheckpointProgress(init, -5, totalSamples);
  assert.equal(neg.crossedFinishLine, false);
  assert.ok(neg.checkpointState.nextCheckpoint >= 0 && neg.checkpointState.nextCheckpoint < CHECKPOINT_COUNT);
});

test('all 100 luxury car audio profiles have safe finite Web Audio frequencies and sequential numbering', () => {
  const nums = new Set<number>();
  for (const car of LUXURY_CARS) {
    nums.add(car.number);
    const p = car.engineSound;
    assert.ok(Number.isFinite(p.idleFreqHz) && p.idleFreqHz >= 20, `${car.id} invalid idleFreqHz`);
    assert.ok(Number.isFinite(p.peakFreqSpanHz) && p.peakFreqSpanHz > 0, `${car.id} invalid peakFreqSpanHz`);
    assert.ok(Number.isFinite(p.harmonic2) && p.harmonic2 > 0, `${car.id} invalid harmonic2`);
    assert.ok(Number.isFinite(p.harmonic3) && p.harmonic3 > 0, `${car.id} invalid harmonic3`);
    assert.ok(Number.isFinite(p.formantHz) && p.formantHz >= 80, `${car.id} invalid formantHz`);
    assert.ok(Number.isFinite(p.lpBaseHz) && p.lpBaseHz >= 80, `${car.id} invalid lpBaseHz`);
    assert.ok(Number.isFinite(p.evBaseHz) && p.evBaseHz >= 40, `${car.id} invalid evBaseHz`);
  }
  assert.equal(nums.size, 100);
});



