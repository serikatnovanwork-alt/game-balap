/**
 * SplashScreen — splash studio ala engine game komersial.
 * Logo SERIKA GAME (animasi masuk), bar progres memuat, dan tips balapan
 * bergaya layar loading referensi (brackets kuning). Lalu fade ke dashboard.
 *
 * URL debug:
 *  ?nosplash=1  → lewati splash
 *  ?splash=hold → tahan splash (untuk screenshot/diagnostik)
 */
import { useEffect, useRef, useState } from 'react';
import { SerikaLockup } from './SerikaLogo';

const TIPS = [
  'Tahan SHIFT di lintasan lurus untuk mengaktifkan NITRO.',
  'Rem SEBELUM tikungan, lalu drift — lebih cepat daripada ngebut buta.',
  'Tekan C untuk berganti kamera: cobalah POV pembalap dari dalam kokpit!',
  'Setir dengan halus — input panah kiri/kanan lebih presesi daripada menekan terus.',
  'Buka Pit Studio AI untuk strategi balapan yang lebih cerdas.',
];

interface SplashScreenProps {
  /** Beri sinyal bahwa engine siap — splash tidak akan selesai sebelum ini. */
  ready: boolean;
  onComplete: () => void;
}

export function SplashScreen({ ready, onComplete }: SplashScreenProps) {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'in' | 'hold' | 'out'>('in');
  const [tipIdx, setTipIdx] = useState(0);
  const startRef = useRef(0);

  const hold = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('splash') === 'hold';

  // Progres animasi: naik cepat lalu melandai (terasa "memuat", bukan timer polos)
  useEffect(() => {
    startRef.current = performance.now();
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - startRef.current) / 1000;
      const target = Math.min(92, 12 + t * 58 - t * t * 9);
      setProgress((p) => (target > p ? target : p));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Rotasi tips
  useEffect(() => {
    const id = window.setInterval(() => setTipIdx((i) => (i + 1) % TIPS.length), 2800);
    return () => window.clearInterval(id);
  }, []);

  // Fase keluar: setelah animasi logo masuk & engine siap & minimum waktu
  useEffect(() => {
    if (hold) return;
    const minTime = window.setTimeout(() => {
      if (ready) setPhase('out');
      else {
        const poll = window.setInterval(() => {
          if (ready) {
            setPhase('out');
            window.clearInterval(poll);
          }
        }, 120);
        window.setTimeout(() => window.clearInterval(poll), 8000);
      }
    }, 1900);
    return () => window.clearTimeout(minTime);
  }, [ready, hold]);

  // Setelah fade-out selesai → beri sinyal
  useEffect(() => {
    if (phase !== 'out') return;
    const done = window.setTimeout(() => {
      setProgress(100);
      onComplete();
    }, 560);
    return () => window.clearTimeout(done);
  }, [phase, onComplete]);

  // Klik untuk melewati (setelah logo masuk)
  const handleSkip = () => {
    if (hold) return;
    setPhase('out');
  };

  return (
    <div
      data-testid="splash-screen"
      onClick={handleSkip}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center transition-opacity duration-500 ${
        phase === 'out' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(120% 90% at 50% 38%, #101623 0%, #07090f 58%, #05060a 100%)',
      }}
    >
      {/* berkas cahaya diagonal halus */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            'linear-gradient(115deg, transparent 30%, rgba(255,122,61,0.05) 46%, rgba(126,150,200,0.06) 52%, transparent 68%)',
          animation: 'sk-sweep 5.2s ease-in-out infinite',
        }}
      />

      {/* Lockup logo dengan animasi masuk */}
      <div
        className="flex flex-col items-center"
        style={{ animation: 'sk-logo-in 1s cubic-bezier(0.2, 0.7, 0.2, 1) both' }}
      >
        <SerikaLockup markSize={132} />
      </div>

      {/* Bar progres */}
      <div className="mt-12 w-[min(320px,72vw)]">
        <div className="mb-2 flex items-baseline justify-between font-display text-[10px] font-semibold tracking-[0.32em] text-slate-400">
          <span>MEMUAT</span>
          <span className="tabular-nums text-amber-300/90">{Math.round(progress)}%</span>
        </div>
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-[width] duration-200 ease-out"
            style={{
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #f59e0b, #ff7a3d)',
              boxShadow: '0 0 12px rgba(255,122,61,0.55)',
            }}
          />
        </div>
      </div>

      {/* Tips balapan (gaya layar loading referensi) */}
      <div
        className="absolute bottom-10 left-0 right-0 flex justify-center"
        style={{ animation: 'sk-fade-in-title 0.9s 0.5s ease both' }}
      >
        <div className="flex w-[min(640px,86vw)] items-stretch gap-3">
          <span className="w-[3px] shrink-0 rounded bg-amber-400/80" />
          <p className="flex-1 text-left text-[13px] leading-relaxed text-slate-300">
            <span className="font-display font-semibold text-amber-300">TIPS&nbsp;—&nbsp;</span>
            {TIPS[tipIdx]}
          </p>
          <span className="w-[3px] shrink-0 rounded bg-amber-400/80" />
        </div>
      </div>
    </div>
  );
}
