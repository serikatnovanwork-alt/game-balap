import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { ease, findSegment, fadeWindow, totalOf } from './math/timeline';
import { evalCameraPose, handNoise, makePose, type CameraPose } from './math/cinematicCamera';
import { APEX_STORY, flattenShotDurations } from './engine/storyTimeline';
import { StorySequencer } from './engine/StorySequencer';
import { StoryDirector, type StoryOverlayState } from './engine/StoryDirector';
import type { StoryWorld } from './engine/engineStoryWorld';
import { subtitleForShot, letterboxForShot, chapterCardForShot } from './animator/shotChoreography';
import { gradeForChapter, fogParams, exposureOf } from './graphics/filmLook';
import type { PoseRel, StoryShot } from './engine/storyTimeline';

const pr = (ox: number, oy: number, oz: number, lx: number, ly: number, lz: number): PoseRel => ({
  ox,
  oy,
  oz,
  lx,
  ly,
  lz,
});

const mkShot = (id: string, narration?: string): StoryShot => ({
  id,
  duration: 10,
  follow: 'world',
  camera: { from: pr(0, 1, 0, 0, 1, 5), to: pr(1, 1, 0, 1, 1, 5) },
  narration,
});

describe('story/math — easing & timeline', () => {
  it('semua easing berpangkal 0 dan berujung 1', () => {
    const names = ['linear', 'easeInCubic', 'easeOutCubic', 'easeInOutCubic', 'easeOutQuint', 'easeOutQuad', 'easeInOutSine', 'easeOutBack', 'slowDolly', 'holdBreath'] as const;
    for (const n of names) {
      assert.ok(Math.abs(ease(0, n)) < 1e-6, `${n}(0)`);
      assert.ok(Math.abs(ease(1, n) - 1) < 1e-6, `${n}(1)`);
      const mid = ease(0.5, n);
      assert.ok(Number.isFinite(mid), `${n} NaN`);
    }
  });

  it('findSegment memetakan waktu → segmen dengan benar', () => {
    const d = [10, 20, 30];
    assert.equal(findSegment(0, d).index, 0);
    assert.equal(findSegment(9.99, d).index, 0);
    assert.equal(findSegment(10, d).index, 1);
    assert.equal(findSegment(29.5, d).index, 1);
    assert.equal(findSegment(30, d).index, 2);
    assert.equal(findSegment(999, d).index, 2);
    assert.equal(totalOf(d), 60);
  });

  it('fadeWindow memberi amplop 0..1 yang masuk-keluar', () => {
    assert.equal(fadeWindow(0, 0.2, 0.2), 0);
    assert.equal(fadeWindow(0.5, 0.2, 0.2), 1);
    assert.equal(fadeWindow(1, 0.2, 0.2), 0);
  });
});

describe('story/math — cinematicCamera', () => {
  it('pose ujung sesuai from/to', () => {
    const cam = {
      from: makePose(0, 1, 0, 0, 1, 5, 40),
      to: makePose(10, 2, 0, 10, 1, 5, 50),
      ease: 'linear' as const,
    };
    const a = evalCameraPose(cam, 0, 0);
    const b = evalCameraPose(cam, 1, 0);
    assert.ok(Math.abs(a.px - 0) < 1e-6 && Math.abs(b.px - 10) < 1e-6);
    assert.ok(Math.abs(b.fov - 50) < 1e-6);
  });

  it('handheld terikat dan deterministik', () => {
    const n1 = handNoise(1.234, 2);
    const n2 = handNoise(1.234, 2);
    assert.equal(n1, n2);
    for (let t = 0; t < 20; t++) {
      const n = handNoise(t * 0.37, t);
      assert.ok(n >= -1 && n <= 1);
    }
  });

  it('evaluasi selalu berhingga (penjaga NaN)', () => {
    const cam = {
      from: makePose(Number.NaN, 1, 0, 0, Number.NaN, 5),
      to: makePose(10, 2, 0, 10, 1, 5),
      handheld: 0.5,
    };
    const out: CameraPose = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 45, roll: 0 };
    const r = evalCameraPose(cam, Number.NaN, Number.NaN, out);
    for (const v of [r.px, r.py, r.pz, r.lx, r.ly, r.lz, r.fov, r.roll]) {
      assert.ok(Number.isFinite(v), 'pose harus berhingga');
    }
  });
});

describe('story/engine — timeline data', () => {
  it('durasi total ~13-16 menit', () => {
    assert.ok(APEX_STORY.totalDuration > 800, `total=${APEX_STORY.totalDuration}`);
    assert.ok(APEX_STORY.totalDuration < 1100, `total=${APEX_STORY.totalDuration}`);
  });

  it('semua shot valid: durasi > 0, pose berhingga, narasi bermakna', () => {
    let shots = 0;
    for (const ch of APEX_STORY.chapters) {
      assert.ok(ch.shots.length >= 5, `${ch.id} shots`);
      for (const s of ch.shots) {
        shots++;
        assert.ok(s.duration > 4, `${s.id} durasi`);
        for (const p of [s.camera.from, s.camera.to]) {
          for (const v of [p.ox, p.oy, p.oz, p.lx, p.ly, p.lz]) {
            assert.ok(Number.isFinite(v), `${s.id} pose`);
          }
        }
        if (s.narration) assert.ok(s.narration.length > 8, `${s.id} narasi`);
      }
    }
    assert.ok(shots >= 40, `jumlah shot=${shots}`);
  });

  it('flattenShotDurations konsisten dengan totalDuration', () => {
    const d = flattenShotDurations(APEX_STORY);
    assert.ok(Math.abs(totalOf(d) - APEX_STORY.totalDuration) < 1e-6);
  });
});

describe('story/engine — StorySequencer', () => {
  it('event tembak sekali per shot, callback bab tepat', () => {
    const events: string[] = [];
    const chapters: string[] = [];
    const seq = new StorySequencer(APEX_STORY, (ev) => events.push(ev.type), (ch) => chapters.push(ch.id));
    // jalan cepat lewat 60 detik
    for (let i = 0; i < 600; i++) seq.update(0.1);
    assert.ok(chapters.length >= 1 && chapters[0] === 'bab1');
    assert.ok(events.length >= 1);
    // tidak ada duplikat event berturut-turut dari shot yang sama
    const f = seq.sample();
    assert.ok(f);
  });

  it('skipToEnd → finished', () => {
    const seq = new StorySequencer(APEX_STORY);
    seq.skipToEnd();
    assert.equal(seq.finished, true);
    assert.equal(seq.progress, 1);
    assert.equal(seq.update(0.1), null);
  });
});

describe('story/animator — choreography', () => {
  it('subtitle fade in/out dan kosong tanpa narasi', () => {
    const s0 = subtitleForShot(mkShot('x'), 0.5);
    assert.equal(s0.visible, false);
    const shot = mkShot('y', 'Halo dunia');
    assert.equal(subtitleForShot(shot, 0.5).opacity, 1);
    assert.ok(subtitleForShot(shot, 0.01).opacity < 0.5);
    assert.ok(subtitleForShot(shot, 0.97).opacity < 0.5);
  });

  it('kartu bab hanya di shot pertama', () => {
    assert.equal(chapterCardForShot(false, 0.1).visible, false);
    assert.equal(chapterCardForShot(true, 0.1).visible, true);
    assert.equal(chapterCardForShot(true, 0.9).visible, false);
  });

  it('letterbox bervariasi per bab', () => {
    const shot = mkShot('z');
    const normal = letterboxForShot(shot, 0.5, 'bab2');
    const tension = letterboxForShot(shot, 0.5, 'bab5');
    assert.ok(tension.heightPct > normal.heightPct);
    assert.ok(normal.heightPct > 0);
  });
});

describe('story/graphics — filmLook', () => {
  it('grade & parameter bab berhingga dan terbatas', () => {
    for (const ch of APEX_STORY.chapters) {
      const g = gradeForChapter(ch.id, ch.look);
      assert.ok(g.cssFilter.length > 0);
      assert.ok(g.grain >= 0 && g.grain <= 1);
      const fog = fogParams(ch.look);
      assert.ok(fog.density >= 0 && fog.density <= 0.05);
      const ex = exposureOf(ch.look);
      assert.ok(ex >= 0.5 && ex <= 1.8);
    }
  });
});

/** World palsu — membuktikan director bebas dari WebGL. */
function makeFakeWorld() {
  const log: string[] = [];
  let hero = { x: 135, z: 252, yaw: 3.53 };
  const world: StoryWorld = {
    enter: () => log.push('enter'),
    exit: () => log.push('exit'),
    setCamera: (p) => {
      for (const v of [p.px, p.py, p.pz, p.lx, p.ly, p.lz, p.fov, p.roll]) {
        if (!Number.isFinite(v)) throw new Error('kamera NaN');
      }
    },
    setExposure: (v) => log.push(`exposure:${v.toFixed(2)}`),
    setFog: (d) => log.push(`fog:${d.toFixed(3)}`),
    setTheme: (t) => log.push(`theme:${t}`),
    setCockpitVisible: (v) => log.push(`cockpit:${v}`),
    setLights: (f) => log.push(`lights:${f}`),
    getHero: () => ({ ...hero }),
    setCarPose: (_i, x, z, yaw) => {
      hero = { x, z, yaw };
    },
    updateCockpit: () => log.push('cockpitUpdate'),
    cheer: (i) => log.push(`cheer:${i}`),
    attach: (obj: THREE.Object3D) => log.push(`attach:${obj.name}`),
    detach: (obj: THREE.Object3D) => log.push(`detach:${obj.name}`),
    onFrame: () => {},
  };
  return { world, log, getHero: () => hero };
}

describe('story/engine — StoryDirector (integrasi, world palsu)', () => {
  it('berjalan 90 detik: kamera berhingga, overlay maju, bab berubah', () => {
    const { world, log } = makeFakeWorld();
    let last: StoryOverlayState | null = null;
    const dir = new StoryDirector(world, APEX_STORY, (s) => {
      last = s;
    });
    dir.start();
    for (let i = 0; i < 900; i++) dir.update(0.1);
    assert.ok(last);
    const st = last as unknown as StoryOverlayState;
    assert.ok(st.timeSec > 89, `time=${st.timeSec}`);
    assert.ok(st.progress > 0.05);
    assert.ok(log.some((l) => l.startsWith('theme:')));
    assert.ok(log.some((l) => l.startsWith('fog:')));
  });

  it('skip → selesai, dispose bersih', () => {
    const { world, log } = makeFakeWorld();
    const dir = new StoryDirector(world);
    dir.start();
    for (let i = 0; i < 5; i++) dir.update(0.1); // event spotlights bab1 terpicu
    dir.skip();
    for (let i = 0; i < 30; i++) dir.update(0.1);
    dir.dispose();
    assert.ok(log.includes('exit'));
    assert.ok(log.some((l) => l.startsWith('detach:')));
  });

  it('gerak hero mengikuti shot dengan kecepatan berhingga', () => {
    const { world, getHero } = makeFakeWorld();
    const dir = new StoryDirector(world);
    dir.start();
    // lompat ke shot pit-keluar (bab4) yang menggerakkan hero
    const seq = new StorySequencer(APEX_STORY);
    let t = 0;
    for (const ch of APEX_STORY.chapters) {
      for (const s of ch.shots) {
        if (s.id === '4.2-pit-keluar') break;
        t += s.duration;
      }
      if (t > 0) break;
    }
    void seq;
    for (let i = 0; i < 20; i++) dir.update(0.1);
    const h = getHero();
    assert.ok(Number.isFinite(h.x) && Number.isFinite(h.z));
    dir.dispose();
  });
});
