/**
 * Pendekatan ARSITEKTUR ENGINE — StorySequencer: pemutar timeline cerita.
 * ======================================================================
 * Mesin kecil yang deterministik: waktu → (chapter, shot, progres lokal).
 * Tanpa dependensi rendering — mudah diuji. Event keluar ditembakkan tepat
 * sekali saat masuk shot (atau bab), lewat callback.
 */

import { findSegment } from '../math/timeline';
import {
  APEX_STORY,
  flattenShotDurations,
  type StoryChapter,
  type StoryEvent,
  type StoryShot,
  type StoryTimeline,
} from './storyTimeline';

export interface SequencerFrame {
  chapter: StoryChapter;
  shot: StoryShot;
  chapterIndex: number;
  shotIndex: number;
  localT: number;
  timeSec: number;
  chapterJustStarted: boolean;
}

export class StorySequencer {
  readonly timeline: StoryTimeline;
  private durations: number[];
  private shotStarts: number[]; // indeks shot rata → (chapterIndex, shotIndex)
  private timeSec = 0;
  private lastShotGlobal = -1;
  private lastChapter = -1;
  private ended = false;

  constructor(
    timeline: StoryTimeline = APEX_STORY,
    private readonly onEvent?: (ev: StoryEvent, frame: SequencerFrame) => void,
    private readonly onChapter?: (chapter: StoryChapter, index: number) => void,
  ) {
    this.timeline = timeline;
    this.durations = flattenShotDurations(timeline);
    this.shotStarts = [];
    let k = 0;
    for (let c = 0; c < timeline.chapters.length; c++) {
      for (let s = 0; s < timeline.chapters[c].shots.length; s++) {
        this.shotStarts[k++] = c * 1000 + s;
      }
    }
  }

  get time(): number {
    return this.timeSec;
  }

  get finished(): boolean {
    return this.ended;
  }

  get progress(): number {
    return this.timeline.totalDuration > 0
      ? Math.min(1, this.timeSec / this.timeline.totalDuration)
      : 0;
  }

  update(dtSec: number): SequencerFrame | null {
    if (this.ended) return null;
    const dt = Number.isFinite(dtSec) ? Math.max(0, Math.min(1, dtSec)) : 0;
    this.timeSec += dt;
    if (this.timeSec >= this.timeline.totalDuration) {
      this.timeSec = this.timeline.totalDuration;
      this.ended = true;
    }
    return this.sample();
  }

  seek(tSec: number): SequencerFrame | null {
    this.timeSec = Math.max(0, Math.min(this.timeline.totalDuration, Number.isFinite(tSec) ? tSec : 0));
    this.lastShotGlobal = -1; // paksa event shot ditembakkan ulang
    return this.sample();
  }

  skipToEnd(): void {
    this.timeSec = this.timeline.totalDuration;
    this.ended = true;
  }

  /** Ambil posisi saat ini tanpa memajukan waktu (api read-only). */
  sample(): SequencerFrame | null {
    if (this.durations.length === 0) return null;
    const seg = findSegment(this.timeSec, this.durations);
    // Petakan indeks rata → (chapter, shot)
    let remaining = seg.index;
    let chapterIndex = 0;
    let shotIndex = 0;
    outer: for (let c = 0; c < this.timeline.chapters.length; c++) {
      const n = this.timeline.chapters[c].shots.length;
      if (remaining < n) {
        chapterIndex = c;
        shotIndex = remaining;
        break outer;
      }
      remaining -= n;
    }
    const chapter = this.timeline.chapters[chapterIndex];
    const shot = chapter.shots[shotIndex];

    const chapterJustStarted = chapterIndex !== this.lastChapter;
    const shotChanged = seg.index !== this.lastShotGlobal;

    const frame: SequencerFrame = {
      chapter,
      shot,
      chapterIndex,
      shotIndex,
      localT: seg.localT,
      timeSec: this.timeSec,
      chapterJustStarted,
    };

    if (chapterJustStarted) {
      this.lastChapter = chapterIndex;
      this.onChapter?.(chapter, chapterIndex);
    }
    if (shotChanged) {
      this.lastShotGlobal = seg.index;
      for (const ev of shot.events ?? []) this.onEvent?.(ev, frame);
    }
    return frame;
  }
}
