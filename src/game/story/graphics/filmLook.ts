/**
 * Pendekatan JURNAL GRAFIKA KOMPUTER — Film look sinematik.
 * ========================================================
 * Penampilan film dibangun dari tiga lapis hemat GPU:
 *  1. Gradasi warna (CSS filter pada elemen kanvas) — kontras/saturasi/hangat
 *     per bab, khas color grading LUT sederhana.
 *  2. Kabut atmosfer (fog three.js) — kedalaman udara & pemisah lapisan
 *     (aerial perspective, standar sinematografi luar ruang).
 *  3. Exposure renderer — EV per bab (garasi hangat vs malam dingin).
 * Tanpa post-processing pass berat: ringan dijalankan, tidak ngelek.
 */

import type { ChapterLook } from '../engine/storyTimeline';

export interface FilmGrade {
  /** Nilai CSS filter untuk elemen kanvas. */
  cssFilter: string;
  /** Pudaran tipis lapisan letterbox (0..1). */
  letterboxStrength: number;
  /** Intensitas grain (0..1). */
  grain: number;
  /** Kekuatan vignette (0..1). */
  vignette: number;
}

const GRADE_TINTS: Record<string, Partial<FilmGrade>> = {
  bab1: { letterboxStrength: 1, grain: 0.5, vignette: 0.85 },
  bab2: { letterboxStrength: 1, grain: 0.42, vignette: 0.75 },
  bab3: { letterboxStrength: 1, grain: 0.36, vignette: 0.6 },
  bab4: { letterboxStrength: 1, grain: 0.44, vignette: 0.7 },
  bab5: { letterboxStrength: 1, grain: 0.62, vignette: 0.92 },
  bab6: { letterboxStrength: 1, grain: 0.4, vignette: 0.68 },
};

/** Gabungkan look bab dengan preset grade film. */
export function gradeForChapter(chapterId: string, look: ChapterLook): FilmGrade {
  const tint = GRADE_TINTS[chapterId] ?? GRADE_TINTS.bab1;
  return {
    cssFilter: look.gradeCss,
    letterboxStrength: tint.letterboxStrength ?? 1,
    grain: tint.grain ?? 0.4,
    vignette: tint.vignette ?? 0.7,
  };
}

/** Perataan transisi grade antar bab (dissolve filter sederhana). */
export function blendGrades(a: FilmGrade, b: FilmGrade, t: number): FilmGrade {
  const x = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
  return {
    cssFilter: x < 0.5 ? a.cssFilter : b.cssFilter,
    letterboxStrength: a.letterboxStrength + (b.letterboxStrength - a.letterboxStrength) * x,
    grain: a.grain + (b.grain - a.grain) * x,
    vignette: a.vignette + (b.vignette - a.vignette) * x,
  };
}

/** Nilai fog yang aman (dibatas agar tidak memutihkan adegan). */
export function fogParams(look: ChapterLook): { density: number; color: number } {
  const d = Number.isFinite(look.fogDensity) ? Math.max(0, Math.min(0.05, look.fogDensity)) : 0.01;
  return { density: d, color: look.fogColor };
}

/** Exposure renderer yang aman. */
export function exposureOf(look: ChapterLook): number {
  return Number.isFinite(look.exposure) ? Math.max(0.5, Math.min(1.8, look.exposure)) : 1;
}
