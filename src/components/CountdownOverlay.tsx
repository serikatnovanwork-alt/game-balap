import { useEffect, useRef, useState } from 'react';
import { computeCountdownCue } from '../game/quality/animator/countdownCue';

interface Props {
  step: number;
}

/**
 * TRIK ANIMATOR — overlay angka countdown 3-2-1-GO.
 * Dipicu oleh langkah lampu start engine (hud.countdownStep), berpop pada
 * setiap ketukan. "GO!" tampil singkat lalu memudar.
 */
export function CountdownOverlay({ step }: Props) {
  const cue = computeCountdownCue(step);
  const [goFlash, setGoFlash] = useState(false);
  const lastStep = useRef(0);

  useEffect(() => {
    if (step >= 6 && lastStep.current < 6) {
      setGoFlash(true);
      const t = window.setTimeout(() => setGoFlash(false), 1100);
      lastStep.current = step;
      return () => window.clearTimeout(t);
    }
    lastStep.current = step;
  }, [step]);

  const showGo = goFlash && cue.phase === 'go';
  const showCount = cue.visible && cue.phase === 'count';

  if (!showGo && !showCount) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[22] flex items-center justify-center" aria-hidden>
      {showCount && (
        <div
          key={`c${step}`}
          className="countdown-pop text-center font-display font-black leading-none text-white"
          style={{
            fontSize: 'clamp(96px, 18vw, 220px)',
            textShadow:
              '0 0 44px rgba(255,122,61,0.75), 0 6px 26px rgba(0,0,0,0.65), 0 2px 0 #1b2230',
          }}
        >
          {cue.text}
        </div>
      )}
      {showGo && (
        <div
          key="go"
          className="countdown-go text-center font-display font-black leading-none"
          style={{
            fontSize: 'clamp(84px, 16vw, 196px)',
            background: 'linear-gradient(180deg,#FFE29A 0%,#FF7A3D 55%,#FF3D2E 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: 'drop-shadow(0 8px 34px rgba(255,122,61,0.55))',
          }}
        >
          GO!
        </div>
      )}
    </div>
  );
}
