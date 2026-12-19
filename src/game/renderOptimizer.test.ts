import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeTexelSnappedShadowCoords,
  DynamicResolutionController,
  extractFrustumPlanes,
  isSphereInFrustumAndRange,
} from './renderOptimizer';

test('DynamicResolutionController scales down smoothly when frame times exceed 16.67ms', () => {
  const drs = new DynamicResolutionController({
    targetFps: 60,
    minScale: 0.65,
    maxScale: 1.25,
    initialScale: 1.15,
    cooldownMs: 300,
  });

  let changes = 0;
  for (let i = 0; i < 120; i++) {
    const res = drs.update(34); // ~29 FPS sustained lag
    if (res.changed) changes++;
  }

  assert.ok(changes >= 1, 'should trigger at least one scale reduction');
  assert.ok(drs.getScale() < 1.0, `expected scale < 1.0 under sustained lag, got ${drs.getScale()}`);
  assert.ok(drs.getScale() >= 0.65, 'scale must respect minScale clamp');
});

test('DynamicResolutionController stays stable inside deadband with zero resize thrashing', () => {
  const drs = new DynamicResolutionController({
    targetFps: 60,
    initialScale: 1.0,
    deadbandMs: 2.4,
    cooldownMs: 200,
  });

  let changes = 0;
  for (let i = 0; i < 200; i++) {
    // Small realistic 60fps jitter (15.5ms .. 17.8ms)
    const res = drs.update(16.6 + Math.sin(i * 0.7) * 1.1);
    if (res.changed) changes++;
  }

  assert.equal(changes, 0, 'deadband should prevent any jittery canvas resizes at 60fps');
  assert.equal(drs.getScale(), 1.0);
});

test('DynamicResolutionController recovers resolution smoothly when FPS becomes fast', () => {
  const drs = new DynamicResolutionController({
    targetFps: 60,
    minScale: 0.65,
    maxScale: 1.25,
    initialScale: 0.7,
    cooldownMs: 250,
  });

  for (let i = 0; i < 180; i++) {
    drs.update(8.5); // ~117 FPS plenty of headroom
  }

  assert.ok(drs.getScale() > 0.85, `expected scale recovery > 0.85, got ${drs.getScale()}`);
  assert.ok(drs.getScale() <= 1.25, 'scale must respect maxScale clamp');
});

test('computeTexelSnappedShadowCoords locks sub-texel motion to discrete light-space grid', () => {
  const halfExtent = 64;
  const shadowSize = 1024;
  // worldUnitsPerTexel = 128 / 1024 = 0.125m
  const a = computeTexelSnappedShadowCoords(10.01, 0, -20.01, 95, 48, -90, halfExtent, shadowSize);
  const b = computeTexelSnappedShadowCoords(10.02, 0, -20.02, 95, 48, -90, halfExtent, shadowSize);

  // Tiny sub-texel car move should snap to identical light-space R/U texel coordinates
  const distTargets = Math.hypot(a.targetX - b.targetX, a.targetY - b.targetY, a.targetZ - b.targetZ);
  assert.ok(distTargets < 0.03, `expected near-identical snapped shadow target, got delta=${distTargets}`);

  // Light offset direction must be preserved exactly
  assert.ok(Math.abs((a.lightX - a.targetX) - 95) < 1e-6);
  assert.ok(Math.abs((a.lightY - a.targetY) - 48) < 1e-6);
  assert.ok(Math.abs((a.lightZ - a.targetZ) - -90) < 1e-6);
});

test('Gribb-Hartmann frustum extraction accurately culls spheres behind camera and outside range', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 500);
  cam.position.set(0, 5, 10);
  cam.lookAt(0, 0, -50);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const planes = extractFrustumPlanes(vp.elements, new Float32Array(24));

  // Directly ahead at z = -40 -> visible
  assert.equal(isSphereInFrustumAndRange(planes, 0, 2, -40, 5, 0, 5, 10, 200), true);
  // Behind camera at z = +60 -> culled
  assert.equal(isSphereInFrustumAndRange(planes, 0, 2, 60, 5, 0, 5, 10, 200), false);
  // Ahead in frustum but beyond maxDist=120 -> culled by range
  assert.equal(isSphereInFrustumAndRange(planes, 0, 2, -250, 5, 0, 5, 10, 120), false);
  // Far off to the right outside FOV -> culled
  assert.equal(isSphereInFrustumAndRange(planes, 180, 2, -20, 4, 0, 5, 10, 300), false);
});
