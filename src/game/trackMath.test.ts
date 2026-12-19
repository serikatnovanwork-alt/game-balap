import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackData,
  CHECKPOINT_COUNT,
  isWrongWay,
  queryTrackPosition,
  updateCheckpointProgress,
} from './trackMath';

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
