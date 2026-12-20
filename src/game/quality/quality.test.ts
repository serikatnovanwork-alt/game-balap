import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FixedStepAccumulator } from './math/fixedStep';
import { ResourceCache } from './engine/resourceCache';
import { applyCabinLighting } from './graphics/cabinLight';
import { computeCountdownCue } from './animator/countdownCue';

describe('quality/math — FixedStepAccumulator (substepping)', () => {
  it('langkah identik dengan pembagian waktu (tanpa sisa)', () => {
    const s = new FixedStepAccumulator({ fixedDt: 0.02, maxStepsPerFrame: 12 });
    assert.equal(s.advance(0.02), 1);
    assert.equal(s.advance(0.1), 5);
    assert.ok(Math.abs(s.remainder) < 1e-9);
  });

  it('real-time di fps rendah: 0,25 s frame → 12 langkah (0,24 s sim)', () => {
    const s = new FixedStepAccumulator({ fixedDt: 0.02, maxStepsPerFrame: 12 });
    // 4 fps selama 1 detik = 4 frame × 0,25 s = 1 s nyata
    let total = 0;
    for (let i = 0; i < 4; i++) total += s.advance(0.25) * 0.02;
    // minimal 0,96 s dari 1 s nyata → tidak ada slow-motion dramatis
    assert.ok(total >= 0.96, `sim time ${total}`);
  });

  it('perlindungan spiral of death: backlog dibuang, tidak menumpuk', () => {
    const s = new FixedStepAccumulator({ fixedDt: 0.02, maxStepsPerFrame: 4 });
    s.advance(10); // frame raksasa (tab switch)
    assert.equal(s.advance(0.02), 1); // frame berikutnya normal kembali
    assert.ok(s.remainder < 0.02 + 1e-9);
  });

  it('menolak dt tidak berhingga/negatif (penjaga NaN)', () => {
    const s = new FixedStepAccumulator();
    assert.equal(s.advance(Number.NaN), 0);
    assert.equal(s.advance(-1), 0);
    assert.equal(s.advance(Number.POSITIVE_INFINITY), 0);
  });

  it('sisa akumulasi dibawa antar frame (presisi)', () => {
    const s = new FixedStepAccumulator({ fixedDt: 0.02, maxStepsPerFrame: 12 });
    assert.equal(s.advance(0.025), 1);
    assert.ok(Math.abs(s.remainder - 0.005) < 1e-9);
    assert.equal(s.advance(0.015), 1); // 0,005 + 0,015 = 0,02
    assert.ok(Math.abs(s.remainder) < 1e-9);
  });
});

describe('quality/engine — ResourceCache (env map per tema)', () => {
  it('membangun sekali per kunci, lalu memakai cache', () => {
    let builds = 0;
    const cache = new ResourceCache<string, number>();
    assert.equal(cache.get('night', () => { builds++; return 42; }), 42);
    assert.equal(cache.get('night', () => { builds++; return 99; }), 42); // tidak membangun ulang
    assert.equal(builds, 1);
    assert.equal(cache.size, 1);
  });

  it('delete membuang satu entri dengan dispose', () => {
    const disposed: number[] = [];
    const cache = new ResourceCache<string, number>();
    cache.get('day', () => 1);
    cache.get('night', () => 2);
    cache.delete('day', (v) => disposed.push(v));
    assert.deepEqual(disposed, [1]);
    assert.equal(cache.has('day'), false);
    assert.equal(cache.has('night'), true);
  });

  it('disposeEach membuang semua entri', () => {
    const disposed: number[] = [];
    const cache = new ResourceCache<string, number>();
    cache.get('a', () => 1);
    cache.get('b', () => 2);
    cache.disposeEach((v) => disposed.push(v));
    assert.deepEqual(disposed.sort(), [1, 2]);
    assert.equal(cache.size, 0);
  });
});

describe('quality/graphics — cabinLight (exposure interior)', () => {
  it('memasang fill light hangat pada root kokpit', () => {
    const root = new THREE.Group();
    const light = applyCabinLighting(root);
    assert.equal(light.parent, root);
    assert.ok(light.intensity > 0);
    assert.ok(light.distance > 0 && light.distance <= 4);
  });

  it('material gelap mendapat emissive lift, material terang tidak', () => {
    const root = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x141414, name: 'glove' });
    const bright = new THREE.MeshStandardMaterial({ color: 0xfafafa, name: 'trim' });
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), dark));
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), bright));
    applyCabinLighting(root);

    const darkEmissive = (dark as THREE.MeshStandardMaterial).emissive;
    const brightEmissive = (bright as THREE.MeshStandardMaterial).emissive;
    assert.ok(darkEmissive.r + darkEmissive.g + darkEmissive.b > 0, 'dark material harus terangkat');
    assert.equal(brightEmissive.r + brightEmissive.g + brightEmissive.b, 0, 'material terang tidak diubah');
    assert.ok((dark as THREE.MeshStandardMaterial).envMapIntensity >= 1.3);
  });
});

describe('quality/animator — countdownCue (trik animator)', () => {
  it('langkah awal tersembunyi, 3 hitungan terakhir tampil', () => {
    assert.deepEqual(computeCountdownCue(0), { visible: false, text: '', phase: 'count' });
    assert.deepEqual(computeCountdownCue(1), { visible: false, text: '', phase: 'count' });
    assert.deepEqual(computeCountdownCue(2), { visible: false, text: '', phase: 'count' });
    assert.deepEqual(computeCountdownCue(3), { visible: true, text: '3', phase: 'count' });
    assert.deepEqual(computeCountdownCue(4), { visible: true, text: '2', phase: 'count' });
    assert.deepEqual(computeCountdownCue(5), { visible: true, text: '1', phase: 'count' });
  });

  it('langkah 6 = GO!', () => {
    assert.deepEqual(computeCountdownCue(6), { visible: true, text: 'GO!', phase: 'go' });
  });

  it('tahan terhadap nilai aneh', () => {
    assert.equal(computeCountdownCue(Number.NaN).visible, false);
    assert.equal(computeCountdownCue(-3).visible, false);
  });
});
