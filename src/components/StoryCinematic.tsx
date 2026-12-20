import { useEffect, useRef, useState } from 'react';
import type { RacingEngine } from '../game/RacingEngine';
import { StoryDirector, type StoryOverlayState } from '../game/story/engine/StoryDirector';
import { makeEngineStoryWorld } from '../game/story/engine/engineStoryWorld';

interface Props {
  engine: RacingEngine;
  /** Dipanggil saat cerita selesai (atau dilewati) — lanjut ke balapan. */
  onFinish: () => void;
  /** Elemen kanvas game (untuk color grading CSS). */
  canvasLayer: HTMLDivElement | null;
}

/**
 * TRIK ANIMATOR — layar sinematik mode cerita.
 * Letterbox bergerak, kartu bab berpop, subtitle berfade, grain & vignette
 * film, progress bar, tombol lewati. Semua nilai berasal dari StoryDirector.
 */
export function StoryCinematic({ engine, onFinish, canvasLayer }: Props) {
  const [state, setState] = useState<StoryOverlayState | null>(null);
  const directorRef = useRef<StoryDirector | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const director = new StoryDirector(makeEngineStoryWorld(engine), undefined, (s) => setState({ ...s }));
    directorRef.current = director;
    director.start();
    return () => {
      finishedRef.current = true;
      audioRef.current?.pause();
      audioRef.current = null;
      director.dispose();
      directorRef.current = null;
      if (canvasLayer) canvasLayer.style.filter = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  // Color grading: filter CSS pada lapisan kanvas (hemat GPU)
  useEffect(() => {
    if (canvasLayer && state) canvasLayer.style.filter = state.grade.cssFilter;
  }, [canvasLayer, state?.grade.cssFilter]);

  // Narasi suara per shot
  useEffect(() => {
    const src = state?.audio;
    if (!src) return;
    audioRef.current?.pause();
    const a = new Audio(src);
    a.volume = 0.9;
    void a.play().catch(() => {});
    audioRef.current = a;
    return () => {
      a.pause();
    };
  }, [state?.audio]);

  // Selesai → beri waktu fade hitam, lalu transisi ke balapan
  useEffect(() => {
    if (state?.finished && !finishedRef.current) {
      finishedRef.current = true;
      const t = window.setTimeout(onFinish, 900);
      return () => window.clearTimeout(t);
    }
  }, [state?.finished, onFinish]);

  const lb = state?.letterboxPct ?? 8;
  const card = state?.chapterCard;
  const sub = state?.subtitle;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 select-none" data-testid="story-cinematic">
      {/* Vignette film */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${(state?.grade.vignette ?? 0.7) * 0.62}) 100%)`,
        }}
      />
      {/* Grain halus */}
      <div className="film-grain absolute inset-0" style={{ opacity: (state?.grade.grain ?? 0.4) * 0.5 }} />

      {/* Letterbox atas-bawah */}
      <div
        className="absolute inset-x-0 top-0 bg-black transition-[height] duration-700 ease-out"
        style={{ height: `${lb}%` }}
      />
      <div
        className="absolute inset-x-0 bottom-0 bg-black transition-[height] duration-700 ease-out"
        style={{ height: `${lb}%` }}
      />

      {/* Kartu judul bab */}
      {card?.visible && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ opacity: card.opacity, transform: `scale(${card.scale})`, transition: 'opacity 220ms linear' }}
        >
          <div className="text-center" style={{ marginTop: '-6vh' }}>
            <div
              className="font-display font-black tracking-[0.35em] text-white"
              style={{ fontSize: 'clamp(22px,3.4vw,44px)', textShadow: '0 4px 30px rgba(0,0,0,0.75)' }}
            >
              {state?.chapterTitle}
            </div>
            <div className="mx-auto my-3 h-px w-40 bg-gradient-to-r from-transparent via-white/80 to-transparent" />
            <div
              className="font-display italic text-white/92"
              style={{ fontSize: 'clamp(18px,2.6vw,34px)', textShadow: '0 4px 26px rgba(0,0,0,0.7)' }}
            >
              {state?.chapterTagline}
            </div>
          </div>
        </div>
      )}

      {/* Subtitle narasi */}
      {sub?.visible && (
        <div
          className="absolute inset-x-0 flex justify-center px-8"
          style={{ bottom: `${Math.max(lb, 9) + 5}%`, opacity: sub.opacity, transition: 'opacity 320ms ease' }}
        >
          <p
            className="max-w-3xl text-center font-display text-white"
            style={{
              fontSize: 'clamp(16px,1.9vw,25px)',
              lineHeight: 1.55,
              textShadow: '0 2px 14px rgba(0,0,0,0.85), 0 0 44px rgba(0,0,0,0.5)',
            }}
          >
            {sub.text}
          </p>
        </div>
      )}

      {/* Progress bar + waktu cerita */}
      <div className="absolute left-0 right-0 top-0 h-[3px] bg-white/10">
        <div
          className="h-full bg-gradient-to-r from-amber-400 to-orange-500"
          style={{ width: `${(state?.progress ?? 0) * 100}%` }}
        />
      </div>

      {/* Tombol lewati */}
      <button
        type="button"
        data-skip-story
        className="pointer-events-auto absolute right-5 top-5 rounded-lg border border-white/25 bg-black/55 px-4 py-2 text-sm font-semibold text-white/90 backdrop-blur transition hover:bg-black/75"
        onClick={() => directorRef.current?.skip()}
      >
        Lewati Cerita ⏭
      </button>

      {/* Fade hitam antar bab / akhir cerita */}
      <div className="absolute inset-0 bg-black" style={{ opacity: state?.fadeBlack ?? 1 }} />
    </div>
  );
}
