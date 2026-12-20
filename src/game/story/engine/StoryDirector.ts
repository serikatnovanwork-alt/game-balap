/**
 * Pendekatan ARSITEKTUR ENGINE — StoryDirector: sutradara cerita.
 * ================================================================
 * Menghubungkan StorySequencer (waktu) dengan StoryWorld (dunia 3D):
 *  - Menerjemahkan pose relatif → dunia (anchored ke mobil hero).
 *  - Menjalankan event per shot (tema, lampu, kokpit, confetti, cheer).
 *  - Menggerakkan mobil hero sepanjang shot (gerak sinematik).
 *  - Menghasilkan state overlay (subtitle, kartu bab, letterbox, fade).
 * Semua keputusan visual berasal dari modul math/animator/graphics —
 * director hanya orkestrasi.
 */

import * as THREE from 'three';
import { clamp01, ease, lerp } from '../math/timeline';
import { evalCameraPose, type CameraPose, type ShotCamera } from '../math/cinematicCamera';
import {
  chapterCardForShot,
  letterboxForShot,
  subtitleForShot,
  type ChapterCardState,
  type SubtitleState,
} from '../animator/shotChoreography';
import { exposureOf, fogParams, gradeForChapter, type FilmGrade } from '../graphics/filmLook';
import { buildConfettiField, buildFlashField, buildSpotlightRig, type ConfettiField, type SpotlightRig } from '../graphics/storyProps';
import { StorySequencer, type SequencerFrame } from './StorySequencer';
import { APEX_STORY, type PoseRel, type StoryChapter, type StoryEvent, type StoryShot, type StoryTimeline } from './storyTimeline';
import type { StoryWorld } from './engineStoryWorld';

export interface StoryOverlayState {
  chapterTitle: string;
  chapterTagline: string;
  chapterCard: ChapterCardState;
  subtitle: SubtitleState;
  /** File narasi suara untuk shot saat ini (opsional). */
  audio?: string;
  letterboxPct: number;
  fadeBlack: number;
  grade: FilmGrade;
  progress: number;
  timeSec: number;
  totalSec: number;
  finished: boolean;
}

export class StoryDirector {
  private seq: StorySequencer;
  private spotlights: SpotlightRig | null = null;
  private confetti: ConfettiField | null = null;
  private flashes: ReturnType<typeof buildFlashField> | null = null;
  private lastShotId = '';
  private heroStart = { x: 0, z: 0, yaw: 0 };
  private heroSpeed = 0;
  private tmpA: CameraPose = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 45, roll: 0 };
  private tmpB: CameraPose = { ...this.tmpA };
  private tmpM: CameraPose = { ...this.tmpA };
  private camFrom: CameraPose = { ...this.tmpA };
  private camTo: CameraPose = { ...this.tmpA };
  private camMid: CameraPose = { ...this.tmpA };
  private outPose: CameraPose = { ...this.tmpA };
  private shotCam: ShotCamera = { from: this.camFrom, to: this.camTo, ease: 'easeInOutSine' };
  private grade: FilmGrade = gradeForChapter('bab1', APEX_STORY.chapters[0].look);
  private overlay: StoryOverlayState = {
    chapterTitle: '',
    chapterTagline: '',
    chapterCard: { visible: false, opacity: 0, scale: 1 },
    subtitle: { visible: false, opacity: 0, text: '' },
    letterboxPct: 0,
    fadeBlack: 1,
    grade: this.grade,
    progress: 0,
    timeSec: 0,
    totalSec: APEX_STORY.totalDuration,
    finished: false,
  };

  constructor(
    private readonly world: StoryWorld,
    timeline: StoryTimeline = APEX_STORY,
    private readonly onUpdate?: (state: StoryOverlayState) => void,
  ) {
    this.seq = new StorySequencer(
      timeline,
      (ev) => this.handleEvent(ev),
      (ch) => this.handleChapter(ch),
    );
    this.overlay.totalSec = timeline.totalDuration;
  }

  start(): void {
    this.world.enter();
    this.world.onFrame((dt) => {
      this.update(dt);
    });
  }

  /** Lewati cerita langsung ke garis finish cerita (menuju balapan). */
  skip(): void {
    this.seq.skipToEnd();
  }

  update(dtSec: number): StoryOverlayState {
    const frame = this.seq.update(dtSec);
    if (!frame) {
      this.overlay.finished = true;
      this.overlay.fadeBlack = Math.min(1, this.overlay.fadeBlack + dtSec * 1.2);
      this.onUpdate?.(this.overlay);
      return this.overlay;
    }
    this.advanceFrame(frame, dtSec);
    this.onUpdate?.(this.overlay);
    return this.overlay;
  }

  dispose(): void {
    this.world.onFrame(null);
    if (this.spotlights) {
      this.world.detach(this.spotlights.root);
      this.spotlights.dispose();
      this.spotlights = null;
    }
    if (this.confetti) {
      this.world.detach(this.confetti.root);
      this.confetti.dispose();
      this.confetti = null;
    }
    if (this.flashes) {
      this.world.detach(this.flashes.root);
      this.flashes.dispose();
      this.flashes = null;
    }
    this.world.exit();
  }

  private advanceFrame(frame: SequencerFrame, dtSec: number): void {
    const { shot, chapter, localT, chapterIndex, shotIndex } = frame;
    const hero = this.world.getHero();

    // ── Entri shot: simpan pose hero awal, tempatkan rival, siapkan fade-in ──
    if (shot.id !== this.lastShotId) {
      this.lastShotId = shot.id;
      this.heroStart = { x: hero.x, z: hero.z, yaw: hero.yaw };
      this.heroSpeed = 0;
      for (const c of shot.cars ?? []) {
        this.world.setCarPose(c.index, c.x, c.z, c.yaw, 0);
      }
      if ((shot.events ?? []).some((e) => e.type === 'confetti') && !this.confetti) {
        this.confetti = buildConfettiField(300);
        this.world.attach(this.confetti.root);
      }
    }

    // ── Gerak hero sinematik (matematika: easing + kecepatan untuk roda) ──
    if (shot.hero && (shot.hero.toX !== undefined || shot.hero.toZ !== undefined)) {
      const te = ease(localT, shot.hero.ease ?? 'easeInOutSine');
      const tx = shot.hero.toX ?? this.heroStart.x;
      const tz = shot.hero.toZ ?? this.heroStart.z;
      const x = lerp(this.heroStart.x, tx, te);
      const z = lerp(this.heroStart.z, tz, te);
      const yaw = shot.hero.toYaw !== undefined ? lerp(this.heroStart.yaw, shot.hero.toYaw, te) : this.heroStart.yaw;
      const dist = Math.hypot(tx - this.heroStart.x, tz - this.heroStart.z);
      this.heroSpeed = shot.duration > 0 ? dist / shot.duration : 0;
      this.world.setCarPose(0, x, z, yaw, this.heroSpeed);
    } else {
      this.world.setCarPose(0, hero.x, hero.z, hero.yaw, 0);
    }

    // ── Kamera sinematik (math/cinematicCamera) ──
    const heroNow = this.world.getHero();
    this.resolvePose(shot.camera.from, heroNow, shot.follow, this.camFrom);
    this.resolvePose(shot.camera.to, heroNow, shot.follow, this.camTo);
    if (shot.camera.mid) {
      this.resolvePose({ ox: 0, oy: 0, oz: 0, lx: 0, ly: 0, lz: 0, ...shot.camera.mid }, heroNow, shot.follow, this.camMid);
    }
    this.shotCam.from = this.camFrom;
    this.shotCam.to = this.camTo;
    if (shot.camera.mid) {
      this.shotCam.mid = this.camMid;
    } else {
      delete this.shotCam.mid;
    }
    this.shotCam.ease = shot.camera.ease ?? 'easeInOutSine';
    this.shotCam.easeLook = shot.camera.easeLook ?? 'easeInOutSine';
    this.shotCam.handheld = shot.camera.handheld ?? 0;
    evalCameraPose(this.shotCam, localT, this.seq.time, this.outPose);
    this.world.setCamera(this.outPose);

    // ── Kokpit hidup mengikuti hero bila terlihat ──
    if (this.overlayCockpitVisible(shot)) {
      this.world.updateCockpit(heroNow.x, heroNow.z, heroNow.yaw, this.heroSpeed * 3.6);
    }

    // ── Overlay (trik animator) ──
    const subtitle = subtitleForShot(shot, localT);
    const letterbox = letterboxForShot(shot, localT, chapter.id);
    const chapterCard = chapterCardForShot(shotIndex === 0, localT);
    const fi = shotIndex === 0 ? Math.max(shot.fade?.in ?? 0, 0.1) : (shot.fade?.in ?? 0);
    const fo = shot.fade?.out ?? 0;
    let fadeBlack = 0;
    if (fi > 0) fadeBlack = Math.max(fadeBlack, 1 - clamp01(localT / fi));
    if (fo > 0) fadeBlack = Math.max(fadeBlack, clamp01((localT - (1 - fo)) / fo));

    // ── Prop animasi (graphics) ──
    this.confetti?.update(dtSec);
    this.flashes?.update(dtSec);
    if (this.spotlights) {
      this.spotlights.aim(heroNow.x, 30, heroNow.z);
    }

    this.overlay = {
      chapterTitle: chapter.title,
      chapterTagline: chapter.tagline,
      chapterCard,
      subtitle,
      audio: shot.audio,
      letterboxPct: letterbox.heightPct,
      fadeBlack,
      grade: this.grade,
      progress: this.seq.progress,
      timeSec: this.seq.time,
      totalSec: this.seq.timeline.totalDuration,
      finished: false,
    };
    void chapterIndex;
  }

  private overlayCockpitVisible(shot: StoryShot): boolean {
    const ev = (shot.events ?? []).find((e) => e.type === 'cockpit');
    return ev ? (ev as { type: 'cockpit'; visible: boolean }).visible : this.lastCockpit;
  }

  private lastCockpit = false;

  private handleEvent(ev: StoryEvent): void {
    switch (ev.type) {
      case 'headlights':
        this.world.setLights(ev.on);
        break;
      case 'cockpit':
        this.lastCockpit = ev.visible;
        this.world.setCockpitVisible(ev.visible);
        break;
      case 'cheer':
        this.world.cheer(ev.intensity);
        break;
      case 'confetti':
        if (!this.confetti) {
          this.confetti = buildConfettiField(ev.count ?? 160);
          this.world.attach(this.confetti.root);
        }
        break;
      case 'spotlights':
        if (ev.on && !this.spotlights) {
          this.spotlights = buildSpotlightRig();
          this.world.attach(this.spotlights.root);
        }
        this.spotlights?.setOn(ev.on);
        break;
      case 'theme':
        this.world.setTheme(ev.theme);
        break;
      case 'exposure':
        this.world.setExposure(ev.value);
        break;
    }
  }

  private handleChapter(ch: StoryChapter): void {
    this.grade = gradeForChapter(ch.id, ch.look);
    this.world.setTheme(ch.theme);
    const fog = fogParams(ch.look);
    this.world.setFog(fog.density, fog.color);
    this.world.setExposure(exposureOf(ch.look));
    if (ch.id === 'bab3' && !this.flashes) {
      this.flashes = buildFlashField(26);
      this.world.attach(this.flashes.root);
    }
  }

  private resolvePose(rel: PoseRel, hero: { x: number; z: number; yaw: number }, follow: 'hero' | 'world', out: CameraPose): void {
    const bx = follow === 'hero' ? hero.x : 0;
    const bz = follow === 'hero' ? hero.z : 0;
    out.px = bx + rel.ox;
    out.py = rel.oy;
    out.pz = bz + rel.oz;
    out.lx = bx + rel.lx;
    out.ly = rel.ly;
    out.lz = bz + rel.lz;
    out.fov = rel.fov ?? 45;
    out.roll = rel.roll ?? 0;
  }
}

// Referensi THREE tipe saja (props builder menghasilkan Object3D)
export type StoryPropObject = THREE.Object3D;
