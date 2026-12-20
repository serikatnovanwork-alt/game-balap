/**
 * Pendekatan ARSITEKTUR ENGINE — StoryWorld: batas antara cerita & engine.
 * =======================================================================
 * Cerita tidak menyentuh three.js/engine secara langsung — hanya melalui
 * kontrak sempit ini. RacingEngine menyediakan implementasinya secara
 * struktural (lihat engineStoryWorld), sehingga cerita dapat diuji dengan
 * world palsu tanpa WebGL.
 */

import type * as THREE from 'three';
import type { CameraPose } from '../math/cinematicCamera';

export interface EngineCinematicAPI {
  setCinematicMode(on: boolean): void;
  setCinematicTick(cb: ((dt: number) => void) | null): void;
  setCinematicCamera(pose: CameraPose): void;
  setCinematicLights(force: boolean): void;
  setStoryExposure(v: number): void;
  setStoryFog(density: number, color: number): void;
  setStoryTheme(theme: 'day' | 'sunset' | 'night'): void;
  setCockpitVisible(v: boolean): void;
  updateCockpitCinematic(x: number, z: number, yaw: number, speedKmh: number): void;
  setCarPoseCinematic(index: number, x: number, z: number, yaw: number, speed: number): void;
  getHeroPoseCinematic(): { x: number; z: number; yaw: number };
  storyCheer(intensity: number): void;
  attachStoryProp(obj: THREE.Object3D): void;
  detachStoryProp(obj: THREE.Object3D): void;
}

export interface StoryWorld {
  enter(): void;
  exit(): void;
  setCamera(pose: CameraPose): void;
  setExposure(v: number): void;
  setFog(density: number, color: number): void;
  setTheme(theme: 'day' | 'sunset' | 'night'): void;
  setCockpitVisible(v: boolean): void;
  setLights(force: boolean): void;
  getHero(): { x: number; z: number; yaw: number };
  setCarPose(index: number, x: number, z: number, yaw: number, speed: number): void;
  updateCockpit(x: number, z: number, yaw: number, speedKmh: number): void;
  cheer(intensity: number): void;
  attach(obj: THREE.Object3D): void;
  detach(obj: THREE.Object3D): void;
  onFrame(cb: ((dt: number) => void) | null): void;
}

/** Adapter: bentuk World dari engine (deklaratif, tanpa logika). */
export function makeEngineStoryWorld(engine: EngineCinematicAPI): StoryWorld {
  return {
    enter: () => engine.setCinematicMode(true),
    exit: () => {
      engine.setCinematicTick(null);
      engine.setCinematicMode(false);
    },
    setCamera: (pose) => engine.setCinematicCamera(pose),
    setExposure: (v) => engine.setStoryExposure(v),
    setFog: (d, c) => engine.setStoryFog(d, c),
    setTheme: (t) => engine.setStoryTheme(t),
    setCockpitVisible: (v) => engine.setCockpitVisible(v),
    setLights: (f) => engine.setCinematicLights(f),
    getHero: () => engine.getHeroPoseCinematic(),
    setCarPose: (i, x, z, yaw, speed) => engine.setCarPoseCinematic(i, x, z, yaw, speed),
    updateCockpit: (x, z, yaw, kmh) => engine.updateCockpitCinematic(x, z, yaw, kmh),
    cheer: (i) => engine.storyCheer(i),
    attach: (obj) => engine.attachStoryProp(obj),
    detach: (obj) => engine.detachStoryProp(obj),
    onFrame: (cb) => engine.setCinematicTick(cb),
  };
}
