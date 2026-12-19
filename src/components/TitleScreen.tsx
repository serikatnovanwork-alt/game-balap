import { Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { CAR_COLORS, type RaceConfig, type TimeTheme } from '../game/types';

interface TitleScreenProps {
  config: RaceConfig;
  muted: boolean;
  onChangeConfig: (partial: Partial<RaceConfig>) => void;
  onStartRace: () => void;
  onToggleMute: () => void;
  onOpenPitStudio: () => void;
}

const THEMES: Array<{ id: TimeTheme; label: string }> = [
  { id: 'sunset', label: 'Sunset' },
  { id: 'day', label: 'Siang' },
  { id: 'night', label: 'Malam' },
];

export function TitleScreen({
  config,
  muted,
  onChangeConfig,
  onStartRace,
  onToggleMute,
  onOpenPitStudio,
}: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
      {/* Subtle directional gradient scrim only behind left/bottom text so the live 3D car & sunset shine unobstructed */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(8,11,18,0.82) 0%, rgba(8,11,18,0.44) 36%, rgba(8,11,18,0.0) 68%), linear-gradient(0deg, rgba(8,11,18,0.72) 0%, rgba(8,11,18,0.0) 24%)',
        }}
      />

      {/* Top Row: Bespoke SVG Motorsport Title Lockup + Audio Toggle */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-w-md">
          <svg
            viewBox="0 0 380 86"
            className="h-auto w-[260px] sm:w-[340px]"
            aria-label="Apex Horizon"
            role="img"
          >
            {/* Dynamic speed chevron emblem */}
            <path d="M6 68 L28 16 L46 16 L24 68 Z" fill="#ef4444" />
            <path d="M30 68 L52 16 L60 16 L38 68 Z" fill="#f59e0b" />
            <text
              x="66"
              y="44"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="40"
              letterSpacing="2"
              style={{ paintOrder: 'stroke fill' }}
              stroke="rgba(0,0,0,0.65)"
              strokeWidth="4"
            >
              APEX
            </text>
            <text
              x="68"
              y="74"
              fill="#f59e0b"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="26"
              letterSpacing="7"
              style={{ paintOrder: 'stroke fill' }}
              stroke="rgba(0,0,0,0.75)"
              strokeWidth="3"
            >
              HORIZON
            </text>
            <rect x="66" y="80" width="248" height="3" fill="rgba(248,250,252,0.28)" />
            <rect x="66" y="80" width="94" height="3" fill="#ef4444" />
          </svg>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#0f131d]/85 text-slate-100 transition-colors hover:border-amber-400/60 hover:text-amber-300"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Left-Third Compact Garage Controls & Start CTA (keeps center 3D car showcase clean) */}
      <div className="flex flex-col gap-5 sm:max-w-[340px]">
        <div className="pointer-events-auto flex flex-col gap-4 rounded-xl border border-white/12 bg-[#0c1018]/86 p-4 shadow-2xl">
          {/* Paint Swatches */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-300">
              <span>Warna Mobil</span>
              <span className="text-amber-300">
                {CAR_COLORS.find((c) => c.id === config.playerColorId)?.name}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              {CAR_COLORS.map((c) => {
                const active = config.playerColorId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangeConfig({ playerColorId: c.id })}
                    aria-label={`Pilih warna ${c.swatchLabel}`}
                    aria-pressed={active}
                    className={`h-8 w-8 rounded-full border-2 transition-transform ${
                      active ? 'scale-110 border-white ring-2 ring-amber-400' : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          <div className="h-px bg-white/10" />

          {/* Laps & Lighting Theme */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-300">Jumlah Lap</div>
              <div className="flex gap-1 rounded-lg bg-white/8 p-1">
                {([3, 5] as const).map((lap) => (
                  <button
                    key={lap}
                    type="button"
                    onClick={() => onChangeConfig({ totalLaps: lap })}
                    aria-pressed={config.totalLaps === lap}
                    className={`flex-1 rounded-md py-1.5 font-display text-sm font-semibold tabular-nums transition-colors ${
                      config.totalLaps === lap
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {lap} Lap
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-300">Waktu</div>
              <div className="flex gap-1 rounded-lg bg-white/8 p-1">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeConfig({ theme: t.id })}
                    aria-pressed={config.theme === t.id}
                    className={`flex-1 rounded-md px-1 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      config.theme === t.id
                        ? 'bg-white text-slate-950'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary Action CTA + Secondary AI Pit Studio */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStartRace}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-3 font-display text-base font-bold tracking-wider text-white transition-colors hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              START RACE
            </button>
            <button
              type="button"
              onClick={onOpenPitStudio}
              aria-label="Buka Pit Studio AI"
              className="flex h-[48px] items-center justify-center gap-1.5 rounded-lg border border-white/18 bg-[#182030] px-3.5 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-400/70 hover:text-sky-300 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-sky-400" />
              Pit AI
            </button>
          </div>
        </div>
      </div>

      {/* Flat Borderless Single-Line Control Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-200/90 hud-text-shadow">
        <p className="m-0">
          WASD / Panah Kemudi · Space Drift · Shift Nitro · C Kamera · B Lihat Belakang · R Reset · Esc Pause
        </p>
      </div>
    </div>
  );
}
