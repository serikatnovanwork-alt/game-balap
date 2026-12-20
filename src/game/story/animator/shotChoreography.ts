/**
 * Pendekatan TRIK ANIMATOR — Koreografi shot & timing presentasi.
 * ==============================================================
 * "Trik" yang membuat cerita terasa seperti film:
 *  - Ritme subtitle: masuk lembut (fade), tahan, keluar sebelum shot berakhir.
 *  - Letterbox yang bergerak masuk/keluar (buka saat adegan, tebal saat tensi).
 *  - Kartu bab: pop halus ala kartu judul film (scale + fade), timing tepat.
 *  - Amplop fade-to-black antar bab.
 * Semua fungsi murni — hanya menghitung nilai, tanpa DOM.
 */

import { clamp01, ease, fadeWindow, smoothstep } from '../math/timeline';
import type { StoryShot } from '../engine/storyTimeline';

export interface SubtitleState {
  visible: boolean;
  opacity: number;
  text: string;
}

/**
 * Timing subtitle: fade-in 12% awal shot, fade-out 18% akhir shot.
 * Subtitle tidak pernah berpindah di tengah kalimat.
 */
export function subtitleForShot(shot: StoryShot, localT: number): SubtitleState {
  const text = shot.narration ?? '';
  if (!text) return { visible: false, opacity: 0, text: '' };
  const env = fadeWindow(localT, 0.12, 0.18);
  return { visible: env > 0.01, opacity: env, text };
}

export interface LetterboxState {
  /** Tinggi bar atas/bawah dalam persen tinggi layar. */
  heightPct: number;
}

/**
 * Letterbox: bar film ~10% saat normal, menebal ke 14% saat tensi (bab5),
 * melonggar saat klimaks (bab6). Beranimasi lembut.
 */
export function letterboxForShot(
  shot: StoryShot,
  localT: number,
  chapterId: string,
  basePct = 9.5,
): LetterboxState {
  const tension = chapterId === 'bab5' ? 1 : 0;
  const climax = chapterId === 'bab6' ? 1 : 0;
  const target = basePct + tension * 4.5 - climax * 2.2;
  // Perubahan halus di awal/akhir shot
  const ramp = Math.min(smoothstep(localT / 0.08), smoothstep((1 - localT) / 0.08) * 0.4 + 0.6);
  return { heightPct: Math.max(0, target * ramp) };
}

export interface ChapterCardState {
  visible: boolean;
  opacity: number;
  scale: number;
}

/**
 * Kartu judul bab: muncul pada 4%-34% shot pertama bab dengan pop easing
 * (easeOutBack untuk scale — sentuhan kartu film).
 */
export function chapterCardForShot(
  isFirstShotOfChapter: boolean,
  localT: number,
): ChapterCardState {
  if (!isFirstShotOfChapter) return { visible: false, opacity: 0, scale: 1 };
  const inT = clamp01(localT / 0.06);
  const outT = clamp01((localT - 0.34) / 0.1);
  if (outT >= 1) return { visible: false, opacity: 0, scale: 1 };
  const opacity = Math.min(inT, 1 - outT);
  const scale = 0.88 + ease(inT, 'easeOutBack') * 0.12;
  return { visible: opacity > 0.01, opacity, scale };
}

/** Amplop fade antar bab (hitam pekat di batas bab). */
export function chapterFadeEnvelope(localT: number, fade?: { in?: number; out?: number }): number {
  return fadeWindow(localT, fade?.in ?? 0.06, fade?.out ?? 0.06);
}

/** Amplitudo guncangan "tensi" tambahan untuk kamera handheld pada bab tegang. */
export function tensionHandheld(chapterId: string, base: number): number {
  return chapterId === 'bab5' ? Math.min(1, base + 0.18) : base;
}
