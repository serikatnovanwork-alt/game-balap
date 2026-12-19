import { Car, ChevronLeft, ChevronRight, Flame, MapPin, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getLuxuryCarById, LUXURY_CARS } from '../game/carCatalog';
import { CIRCUITS, getCircuitById } from '../game/circuits';
import { CAR_COLORS, type RaceConfig, type TimeTheme } from '../game/types';

interface TitleScreenProps {
  config: RaceConfig;
  muted: boolean;
  onChangeConfig: (partial: Partial<RaceConfig>) => void;
  onStartRace: () => void;
  onToggleMute: () => void;
  onRevCar: (carId?: string) => void;
  onOpenGarage: () => void;
  onOpenPitStudio: () => void;
}

const THEMES: Array<{ id: TimeTheme; label: string }> = [
  { id: 'sunset', label: 'Sunset' },
  { id: 'day', label: 'Siang' },
  { id: 'night', label: 'Malam' },
];

const CIRCUIT_SHORT_LABELS: Record<string, string> = {
  'apex-gp': 'Apex GP',
  'desert-canyon': 'Red Rock',
  'drift-docks': 'Drift Docks',
  'kyoto-alpine': 'Kyoto Fuji',
  'monaco-skyline': 'Marina Bay',
};

export function TitleScreen({
  config,
  muted,
  onChangeConfig,
  onStartRace,
  onToggleMute,
  onRevCar,
  onOpenGarage,
  onOpenPitStudio,
}: TitleScreenProps) {
  const activeCar = getLuxuryCarById(config.playerCarId);
  const activeCircuit = getCircuitById(config.circuitId);

  const cycleCar = (delta: number) => {
    const idx = LUXURY_CARS.findIndex((c) => c.id === activeCar.id);
    const nextIdx = (idx + delta + LUXURY_CARS.length) % LUXURY_CARS.length;
    const nextId = LUXURY_CARS[nextIdx].id;
    onChangeConfig({
      playerCarId: nextId,
      playerColorId: 'factory',
    });
    onRevCar(nextId);
  };

  const activeColorName =
    config.playerColorId === 'factory'
      ? 'Cat Pabrik'
      : CAR_COLORS.find((c) => c.id === config.playerColorId)?.name ?? 'Cat Pabrik';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
      {/* Subtle directional gradient scrim only behind left/bottom text so the live 3D car & circuit shine unobstructed */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(8,11,18,0.84) 0%, rgba(8,11,18,0.46) 38%, rgba(8,11,18,0.0) 68%), linear-gradient(0deg, rgba(8,11,18,0.72) 0%, rgba(8,11,18,0.0) 24%)',
        }}
      />

      {/* Top Row: Bespoke SVG Motorsport Title Lockup + Audio Toggle */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-w-md">
          <svg
            viewBox="0 0 380 86"
            className="h-auto w-[240px] sm:w-[320px]"
            aria-label="Apex Horizon"
            role="img"
          >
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

      {/* Left-Third Compact Garage & Circuit Controls (keeps center 3D car showcase unobstructed) */}
      <div className="flex flex-col gap-4 sm:max-w-[368px]">
        <div className="pointer-events-auto flex flex-col gap-3.5 rounded-xl border border-white/12 bg-[#0c1018]/88 p-4 shadow-2xl">
          {/* Active Luxury Car Picker + 100-Car Garage Button */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="flex items-center gap-1.5">
                <Car className="h-3.5 w-3.5 text-amber-400" />
                Mobil Mewah
              </span>
              <span className="font-display font-bold tabular-nums text-amber-300">
                #{String(activeCar.number).padStart(3, '0')} / {LUXURY_CARS.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => cycleCar(-1)}
                aria-label="Mobil sebelumnya"
                className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/6 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                data-open-garage="true"
                onClick={onOpenGarage}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-white/12 bg-white/[0.06] px-3 py-1.5 text-left transition-colors hover:border-amber-400/60 hover:bg-white/[0.1]"
              >
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-bold text-white">
                    {activeCar.brand} {activeCar.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {activeCar.engineSound.engineLabel} · {activeCar.topSpeedKmh} km/j
                  </div>
                </div>
                <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 font-display text-[11px] font-bold text-amber-300">
                  Garasi
                </span>
              </button>

              <button
                type="button"
                data-rev-car="true"
                onClick={() => onRevCar(activeCar.id)}
                title="Tes Suara Mesin"
                aria-label="Tes suara mesin mobil ini"
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/12 text-amber-300 transition-colors hover:bg-amber-500/25 hover:text-amber-200"
              >
                <Flame className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => cycleCar(1)}
                aria-label="Mobil berikutnya"
                className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/6 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 5 Switchable 3D Circuits */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-amber-400" />
                Sirkuit ({CIRCUITS.length})
              </span>
              <span className="truncate pl-2 text-[11px] text-amber-300">{activeCircuit.location}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {CIRCUITS.map((c) => {
                const active = config.circuitId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-circuit-id={c.id}
                    onClick={() => onChangeConfig({ circuitId: c.id })}
                    aria-pressed={active}
                    className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors truncate ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/8 text-slate-200 hover:bg-white/14'
                    }`}
                  >
                    {CIRCUIT_SHORT_LABELS[c.id] ?? c.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Paint Swatches (Factory + 6 Custom Paints) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-300">
              <span>Warna Cat</span>
              <span className="text-amber-300">{activeColorName}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeConfig({ playerColorId: 'factory' })}
                aria-label="Pilih warna asli pabrik"
                aria-pressed={config.playerColorId === 'factory'}
                title="Warna Asli Pabrik"
                className={`relative h-7 w-7 rounded-full border-2 transition-transform ${
                  config.playerColorId === 'factory'
                    ? 'scale-110 border-white ring-2 ring-amber-400'
                    : 'border-white/30 hover:scale-105'
                }`}
                style={{ backgroundColor: activeCar.defaultColorHex }}
              >
                <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-white drop-shadow">
                  OE
                </span>
              </button>

              {CAR_COLORS.map((c) => {
                const active = config.playerColorId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangeConfig({ playerColorId: c.id })}
                    aria-label={`Pilih warna ${c.swatchLabel}`}
                    aria-pressed={active}
                    className={`h-7 w-7 rounded-full border-2 transition-transform ${
                      active
                        ? 'scale-110 border-white ring-2 ring-amber-400'
                        : 'border-white/25 hover:scale-105'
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
          <div className="flex items-center gap-2 pt-0.5">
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
