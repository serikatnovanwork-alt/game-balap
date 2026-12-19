import { Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { HudSnapshot, InputState, TrackData } from '../game/types';

interface RaceHUDProps {
  hud: HudSnapshot;
  track: TrackData;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onResetTrack: () => void;
  onCycleCamera: () => void;
  onTouchInput: (partial: Partial<InputState>) => void;
}

export function formatRaceTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.--';
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((totalSec - Math.floor(totalSec)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function getOrdinalSuffix(pos: number): string {
  if (pos === 1) return 'st';
  if (pos === 2) return 'nd';
  if (pos === 3) return 'rd';
  return 'th';
}

const CAMERA_LABELS: Record<HudSnapshot['cameraMode'], string> = {
  chase_close: 'CHASE',
  cockpit: 'POV PEMBALAP',
  chase_far: 'WIDE',
  hood: 'HOOD',
};

export function RaceHUD({
  hud,
  track,
  onToggleMute,
  onTogglePause,
  onResetTrack,
  onCycleCamera,
  onTouchInput,
}: RaceHUDProps) {
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const hasTouch =
      window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setIsTouchDevice(Boolean(hasTouch));
  }, []);

  // Build SVG minimap path once per track (memoized so 14Hz HUD updates don't recompute geometry)
  const { bounds, samples } = track;
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxZ - bounds.minZ);
  const pad = 10;
  const mapW = 148;
  const mapH = 124;
  const scale = Math.min((mapW - pad * 2) / bw, (mapH - pad * 2) / bh);
  const offX = (mapW - bw * scale) * 0.5;
  const offY = (mapH - bh * scale) * 0.5;

  const toMapX = (wx: number) => offX + (wx - bounds.minX) * scale;
  const toMapY = (wz: number) => offY + (wz - bounds.minZ) * scale;

  const trackPath = useMemo(() => {
    if (samples.length === 0) return '';
    return (
      samples
        .filter((_, idx) => idx % 3 === 0)
        .map((s, i) => `${i === 0 ? 'M' : 'L'}${(offX + (s.x - bounds.minX) * scale).toFixed(1)},${(offY + (s.z - bounds.minZ) * scale).toFixed(1)}`)
        .join(' ') + ' Z'
    );
  }, [samples, bounds.minX, bounds.minZ, offX, offY, scale]);

  // RPM Arc math (220° sweep from bottom-left to bottom-right)
  const rpmRatio = Math.max(0, Math.min(1, hud.rpm / Math.max(1, hud.maxRpm)));
  const startAngle = (140 * Math.PI) / 180;
  const totalSweep = (260 * Math.PI) / 180;
  const radius = 58;
  const cx = 74;
  const cy = 74;

  const describeArc = (r: number, fracStart: number, fracEnd: number) => {
    const a1 = startAngle + totalSweep * fracStart;
    const a2 = startAngle + totalSweep * fracEnd;
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    const largeArc = Math.abs(a2 - a1) > Math.PI ? 1 : 0;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };

  const nitroReady = hud.nitro >= 99;
  const showSpeedLines = hud.speedLinesIntensity > 0.08;

  const touchBtn = (label: string, field: keyof InputState, className: string) => (
    <button
      type="button"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        onTouchInput({ [field]: true });
      }}
      onPointerUp={() => onTouchInput({ [field]: false })}
      onPointerCancel={() => onTouchInput({ [field]: false })}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={label}
      className={`pointer-events-auto select-none rounded-xl border border-white/20 bg-[#0d121d]/75 font-display text-sm font-bold text-white active:bg-amber-500 active:text-slate-950 ${className}`}
    >
      {label}
    </button>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Peripheral Speed Lines Overlay (high speed / Nitro) */}
      {showSpeedLines && (
        <div
          className="pointer-events-none fixed inset-0 speed-line-active"
          style={{
            opacity: Math.min(0.85, hud.speedLinesIntensity * 0.72),
            background:
              'radial-gradient(ellipse at center, transparent 52%, rgba(56,189,248,0.18) 84%, rgba(255,255,255,0.28) 100%)',
          }}
        />
      )}

      {/* TOP-LEFT: Position, Lap, Race Time, Best Lap */}
      <div className="fixed left-3 top-3 flex flex-col gap-1.5 sm:left-6 sm:top-5 sm:gap-2">
        <div className="flex items-baseline gap-2.5 rounded-xl border border-white/12 bg-[#0c1018]/84 px-2.5 py-1.5 sm:gap-4 sm:px-4 sm:py-2.5">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-widest text-slate-400 sm:text-[10px]">POS</div>
            <div className="font-display text-xl font-bold leading-none text-white tabular-nums hud-text-shadow sm:text-3xl">
              {hud.position}
              <span className="text-xs font-semibold text-amber-400 sm:text-base">{getOrdinalSuffix(hud.position)}</span>
              <span className="ml-0.5 text-[11px] font-medium text-slate-400 sm:ml-1 sm:text-sm">/{hud.totalRacers}</span>
            </div>
          </div>
          <div className="h-6 w-px bg-white/15 sm:h-8" />
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-widest text-slate-400 sm:text-[10px]">LAP</div>
            <div className="font-display text-xl font-bold leading-none text-white tabular-nums hud-text-shadow sm:text-3xl">
              {hud.lap}
              <span className="ml-0.5 text-[11px] font-medium text-slate-400 sm:ml-1 sm:text-sm">/{hud.totalLaps}</span>
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-3 rounded-lg border border-white/10 bg-[#0c1018]/78 px-3.5 py-1.5 font-telemetry text-xs text-slate-100 sm:flex">
          <div>
            <span className="mr-1.5 text-slate-400">TIME</span>
            <span className="font-bold text-white">{formatRaceTime(hud.raceTimeMs)}</span>
          </div>
          <span className="text-white/25">·</span>
          <div>
            <span className="mr-1.5 text-slate-400">BEST</span>
            <span className="font-bold text-amber-300">{formatRaceTime(hud.bestLapMs)}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0c1018]/78 px-2.5 py-1 font-telemetry text-[10px] text-slate-100 sm:hidden">
          <span className="font-bold text-white">{formatRaceTime(hud.raceTimeMs)}</span>
        </div>
      </div>

      {/* TOP-RIGHT: Live 2D Minimap + Utility Buttons */}
      <div className="fixed right-3 top-3 flex flex-col items-end gap-2 sm:right-6 sm:top-5">
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            aria-label="Ganti kamera"
            className="flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-[#0c1018]/85 px-2 text-[11px] font-semibold text-slate-100 transition-colors hover:border-amber-400/60 sm:h-9 sm:gap-1.5 sm:px-2.5"
          >
            <Camera className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">{CAMERA_LABELS[hud.cameraMode]}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onResetTrack();
            }}
            aria-label="Reset mobil ke tengah lintasan"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0c1018]/85 text-slate-100 transition-colors hover:border-amber-400/60 sm:h-9 sm:w-9"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Nyalakan suara' : 'Bisukan suara'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0c1018]/85 text-slate-100 transition-colors hover:border-amber-400/60 sm:h-9 sm:w-9"
          >
            {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label="Pause balapan"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0c1018]/85 text-slate-100 transition-colors hover:border-amber-400/60 sm:h-9 sm:w-9"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Live 2D Circuit Minimap */}
        <div className="hidden rounded-xl border border-white/12 bg-[#0c1018]/82 p-1.5 sm:block">
          <svg width={mapW} height={mapH} viewBox={`0 0 ${mapW} ${mapH}`} aria-label="Peta Sirkuit">
            <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="7" strokeLinejoin="round" />
            <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.68)" strokeWidth="2.5" strokeLinejoin="round" />
            {/* Start/finish line dot */}
            <circle
              cx={toMapX(samples[0].x)}
              cy={toMapY(samples[0].z)}
              r="3.2"
              fill="#f59e0b"
            />
            {/* AI Dots */}
            {hud.minimapCars
              .filter((c) => !c.isPlayer)
              .map((car, idx) => (
                <circle
                  key={idx}
                  cx={toMapX(car.x)}
                  cy={toMapY(car.z)}
                  r="3.4"
                  fill={car.color}
                  stroke="#0b0d12"
                  strokeWidth="1"
                />
              ))}
            {/* Player directional triangle */}
            {hud.minimapCars
              .filter((c) => c.isPlayer)
              .map((car, idx) => {
                const mx = toMapX(car.x);
                const my = toMapY(car.z);
                // heading yaw=0 points -Z (up on minimap)
                const rotDeg = (-car.heading * 180) / Math.PI;
                return (
                  <g key={idx} transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${rotDeg.toFixed(1)})`}>
                    <polygon points="0,-6.5 4.8,5 -4.8,5" fill="#ffffff" stroke="#ef4444" strokeWidth="1.4" />
                  </g>
                );
              })}
          </svg>
        </div>
      </div>

      {/* CENTER-TOP: F1 5-Light Countdown Bar & Dynamic Race Alerts */}
      <div className="fixed left-1/2 top-28 flex -translate-x-1/2 flex-col items-center gap-3 sm:top-20">
        {hud.phase === 'countdown' && hud.countdownStep >= 1 && hud.countdownStep <= 5 && (
          <div className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#090c12]/92 px-5 py-3 shadow-xl">
            {[1, 2, 3, 4, 5].map((n) => {
              const lit = hud.countdownStep >= n;
              return (
                <div
                  key={n}
                  className="h-6 w-6 rounded-full border border-white/20 transition-colors"
                  style={{
                    backgroundColor: lit ? '#ef4444' : '#2a1215',
                    boxShadow: lit ? '0 0 14px rgba(239,68,68,0.85)' : 'none',
                  }}
                />
              );
            })}
          </div>
        )}

        {hud.wrongWay && (
          <div className="wrong-way-flash rounded-lg border border-red-400 bg-red-600/92 px-5 py-1.5 font-display text-2xl font-bold tracking-wider text-white shadow-lg">
            WRONG WAY!
          </div>
        )}

        {hud.bannerText && !hud.wrongWay && (
          <div
            className={`rounded-lg border px-5 py-1.5 font-display text-xl font-bold tracking-wider shadow-lg ${
              hud.bannerKind === 'warning'
                ? 'border-amber-300 bg-red-600/92 text-white'
                : hud.bannerKind === 'best'
                  ? 'border-amber-300 bg-[#0f172a]/92 text-amber-300'
                  : hud.bannerKind === 'drift'
                    ? 'border-sky-400 bg-[#0c1a2c]/92 text-sky-300'
                    : 'border-white/20 bg-[#0c1018]/90 text-white'
            }`}
          >
            {hud.bannerText}
          </div>
        )}

        {hud.drifting && hud.driftScore > 0 && (
          <div className="font-display text-sm font-bold tracking-wide text-amber-300 hud-text-shadow tabular-nums">
            DRIFT {hud.driftAngleDeg}° · +{hud.driftScore}
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT: Speedometer, Tachometer SVG Arc, Gear & Nitro Bar */}
      <div className="fixed bottom-4 right-3 flex items-end gap-2 sm:bottom-6 sm:right-6 sm:gap-3">
        <div className="flex flex-col items-end gap-2">
          {/* Nitro Bar */}
          <div className="flex flex-col items-end gap-1 rounded-lg border border-white/12 bg-[#0c1018]/84 px-2.5 py-1.5 sm:px-3 sm:py-2">
            <div className="flex w-24 items-center justify-between text-[9px] font-semibold tracking-wider text-slate-300 sm:w-36 sm:text-[10px]">
              <span className={hud.nitroActive ? 'text-sky-300' : nitroReady ? 'text-amber-300' : ''}>
                {hud.nitroActive ? 'NITRO AKTIF' : nitroReady ? 'NITRO PENUH' : 'NITRO'}
              </span>
              <span className="font-telemetry tabular-nums">{hud.nitro}%</span>
            </div>
            <div
              className={`h-2 w-24 overflow-hidden rounded-full bg-white/12 sm:h-2.5 sm:w-36 ${
                nitroReady ? 'nitro-full-bar' : ''
              }`}
            >
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${hud.nitro}%`,
                  background: hud.nitroActive
                    ? '#38bdf8'
                    : nitroReady
                      ? '#22d3ee'
                      : '#0ea5e9',
                }}
              />
            </div>
          </div>
        </div>

        {/* Tachometer Gauge + Large KM/H + Gear */}
        <div className="relative flex h-[116px] w-[116px] items-center justify-center rounded-full border border-white/14 bg-[#0a0d14]/88 shadow-2xl sm:h-[148px] sm:w-[148px]">
          <svg viewBox="0 0 148 148" className="absolute inset-0 h-full w-full">
            {/* Background track arc */}
            <path
              d={describeArc(radius, 0, 1)}
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            {/* Redline zone indicator */}
            <path
              d={describeArc(radius, 0.82, 1)}
              fill="none"
              stroke="rgba(239,68,68,0.42)"
              strokeWidth="10"
              strokeLinecap="butt"
            />
            {/* Live RPM arc */}
            <path
              d={describeArc(radius, 0, Math.max(0.01, rpmRatio))}
              fill="none"
              stroke={rpmRatio > 0.82 ? '#ef4444' : rpmRatio > 0.65 ? '#f59e0b' : '#38bdf8'}
              strokeWidth="10"
              strokeLinecap="round"
            />
          </svg>

          <div className="flex flex-col items-center justify-center pt-1 text-center">
            <span className="font-display text-[32px] font-bold leading-none text-white tabular-nums hud-text-shadow sm:text-[44px]">
              {hud.speedKmh}
            </span>
            <span className="text-[9px] font-semibold tracking-widest text-slate-400 sm:text-[10px]">KM/H</span>
            <div className="mt-1 flex h-5 min-w-[26px] items-center justify-center rounded border border-amber-400/60 bg-amber-500/18 px-1.5 font-display text-xs font-bold text-amber-300 tabular-nums sm:mt-1.5 sm:h-6 sm:min-w-[30px] sm:px-2 sm:text-sm">
              {hud.gear}
            </div>
          </div>
        </div>
      </div>

      {/* Auto-detected Touch Controls (only shown on touch-capable devices) */}
      {isTouchDevice && hud.phase !== 'paused' && hud.phase !== 'finished' && (
        <div className="fixed bottom-4 left-4 right-4 flex items-end justify-between sm:hidden">
          <div className="flex gap-2">
            {touchBtn('◀', 'steerLeft', 'h-14 w-14 text-lg')}
            {touchBtn('▶', 'steerRight', 'h-14 w-14 text-lg')}
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex gap-2">
              {touchBtn('DRIFT', 'handbrake', 'h-11 px-3 text-xs')}
              {touchBtn('NITRO', 'nitro', 'h-11 px-3 text-xs border-sky-400/50 text-sky-300')}
            </div>
            <div className="flex gap-2">
              {touchBtn('REM', 'brake', 'h-14 w-14 text-xs')}
              {touchBtn('GAS', 'throttle', 'h-14 w-16 text-xs border-emerald-400/50 text-emerald-300')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
