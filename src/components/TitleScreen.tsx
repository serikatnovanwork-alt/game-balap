import { Car, ChevronLeft, ChevronRight, Flame, MapPin, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getLuxuryCarById, LUXURY_CARS } from '../game/carCatalog';
import { CIRCUITS, getCircuitById } from '../game/circuits';
import { CAR_COLORS, type RaceConfig, type TimeTheme } from '../game/types';
import { SerikaCreditChip } from './SerikaLogo';

interface TitleScreenProps {
  config: RaceConfig;
  muted: boolean;
  onChangeConfig: (partial: Partial<RaceConfig>) => void;
  onStartRace: () => void;
  onStartStory: () => void;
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

/** Label seksi kecil konsisten (huruf kapital renggang, ikon amber). */
function SectionLabel({
  icon,
  label,
  value,
}: {
  icon?: React.ReactNode;
  label: string;
  value?: React.ReactNode;
}) {
  return (
    <div className="dash-section-label mb-2 flex items-center justify-between gap-2">
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">
        {icon}
        {label}
      </span>
      {value != null && (
        <span className="truncate pl-2 font-display text-[11px] font-semibold text-amber-300">{value}</span>
      )}
    </div>
  );
}

export function TitleScreen({
  config,
  muted,
  onChangeConfig,
  onStartRace,
  onStartStory,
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
    <div
      className="dash-wrap pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 lg:p-8"
      style={{ animation: 'sk-fade-in-title 0.55s ease both' }}
    >
      {/* Gradient scrim tipis agar teks terbaca tapi mobil 3D tetap tampil */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(8,11,18,0.84) 0%, rgba(8,11,18,0.46) 38%, rgba(8,11,18,0.0) 68%), linear-gradient(0deg, rgba(8,11,18,0.72) 0%, rgba(8,11,18,0.0) 24%)',
        }}
      />

      {/* Baris atas: lockup Apex Horizon + audio */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-w-md">
          <svg
            viewBox="0 0 380 86"
            className="dash-logo h-auto w-[220px] sm:w-[300px]"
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
          <div className="mt-2 flex items-center gap-2">
            <span className="h-px w-8 bg-amber-400/70" />
            <span className="font-display text-[9px] font-semibold tracking-[0.34em] text-slate-400">
              PRESENTED BY SERIKA GAME
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#0f131d]/85 text-slate-100 transition-all hover:scale-105 hover:border-amber-400/60 hover:text-amber-300"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Panel konfigurasi balapan — kartu kaca responsif */}
      <div className="flex max-h-full min-h-0 flex-col gap-3 lg:max-w-[386px] md:max-w-[360px] max-w-[400px]">
        <div className="dash-panel thin-scroll pointer-events-auto flex max-h-full min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-white/12 bg-[#0c1018]/92 p-4 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)] backdrop-blur-md">
          {/* Kartu mobil aktif */}
          <div>
            <SectionLabel
              icon={<Car className="h-3.5 w-3.5 text-amber-400" />}
              label="Mobil Mewah"
              value={`#${String(activeCar.number).padStart(3, '0')} / ${LUXURY_CARS.length}`}
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => cycleCar(-1)}
                aria-label="Mobil sebelumnya"
                className="flex h-11 w-8 shrink-0 items-center justify-center rounded-l-xl border border-white/12 bg-white/[0.06] text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                data-open-garage="true"
                onClick={onOpenGarage}
                className="group flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-white/12 bg-gradient-to-r from-white/[0.07] to-white/[0.03] px-3 py-2 text-left transition-colors hover:border-amber-400/60 hover:from-amber-400/10"
              >
                <div className="min-w-0">
                  <div className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-400/90">
                    {activeCar.brand}
                  </div>
                  <div className="truncate font-display text-sm font-bold text-white">{activeCar.name}</div>
                  <div className="truncate text-[11px] text-slate-400">
                    {activeCar.engineSound.engineLabel} · {activeCar.topSpeedKmh} km/j
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-1 font-display text-[10px] font-bold tracking-wider text-amber-300">
                  GARASI
                </span>
              </button>

              <button
                type="button"
                data-rev-car="true"
                onClick={() => onRevCar(activeCar.id)}
                title="Tes Suara Mesin"
                aria-label="Tes suara mesin mobil ini"
                className="flex h-11 w-9 shrink-0 items-center justify-center rounded-r-xl border border-amber-500/35 bg-amber-500/12 text-amber-300 transition-colors hover:bg-amber-500/25 hover:text-amber-200"
              >
                <Flame className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sirkuit */}
          <div>
            <SectionLabel
              icon={<MapPin className="h-3.5 w-3.5 text-amber-400" />}
              label={`Sirkuit (${CIRCUITS.length})`}
              value={activeCircuit.location}
            />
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
                    className={`truncate rounded-lg px-2 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-[0_4px_14px_-4px_rgba(245,158,11,0.55)]'
                        : 'bg-white/[0.07] text-slate-200 hover:bg-white/[0.13]'
                    }`}
                  >
                    {CIRCUIT_SHORT_LABELS[c.id] ?? c.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Warna cat */}
          <div>
            <SectionLabel label="Warna Cat" value={activeColorName} />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeConfig({ playerColorId: 'factory' })}
                aria-label="Pilih warna asli pabrik"
                aria-pressed={config.playerColorId === 'factory'}
                title="Warna Asli Pabrik"
                className={`relative h-8 w-8 rounded-full border-2 transition-transform ${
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
                    className={`h-8 w-8 rounded-full border-2 transition-transform ${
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

          {/* Lap & waktu */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <SectionLabel label="Jumlah Lap" />
              <div className="flex gap-1 rounded-xl bg-white/[0.06] p-1">
                {([3, 5] as const).map((lap) => (
                  <button
                    key={lap}
                    type="button"
                    onClick={() => onChangeConfig({ totalLaps: lap })}
                    aria-pressed={config.totalLaps === lap}
                    className={`flex-1 rounded-lg py-1.5 font-display text-sm font-semibold tabular-nums transition-all ${
                      config.totalLaps === lap
                        ? 'bg-white text-slate-950 shadow-[0_3px_10px_-3px_rgba(255,255,255,0.45)]'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {lap} Lap
                  </button>
                ))}
              </div>
            </div>

            <div>
              <SectionLabel label="Waktu" />
              <div className="flex gap-1 rounded-xl bg-white/[0.06] p-1">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeConfig({ theme: t.id })}
                    aria-pressed={config.theme === t.id}
                    className={`flex-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-semibold transition-all ${
                      config.theme === t.id
                        ? 'bg-white text-slate-950 shadow-[0_3px_10px_-3px_rgba(255,255,255,0.45)]'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Mode Cerita — sinematik ~15 menit sebelum balapan */}
          <button
            type="button"
            data-start-story="true"
            onClick={onStartStory}
            className="story-cta shine-sweep group flex w-full items-center justify-center gap-2.5 rounded-xl border border-amber-300/35 bg-gradient-to-r from-[#22160c] via-[#2c1c10] to-[#22160c] px-5 py-3 font-display text-sm font-bold tracking-[0.18em] text-amber-200 shadow-[0_10px_30px_-12px_rgba(255,170,80,0.45)] transition-all hover:border-amber-300/70 hover:text-amber-100 hover:shadow-[0_14px_38px_-10px_rgba(255,170,80,0.6)]"
          >
            <span className="text-base leading-none">🎬</span>
            MODE CERITA
            <span className="rounded-md border border-amber-300/30 px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-amber-200/80">
              ~15 MENIT
            </span>
          </button>

          {/* CTA utama + Pit AI */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              data-start="true"
              onClick={onStartRace}
              className="shine-sweep flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 via-red-500 to-orange-500 px-5 py-3.5 font-display text-base font-bold tracking-wider text-white shadow-[0_12px_34px_-10px_rgba(239,68,68,0.7)] transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <Play className="h-4 w-4 fill-current" />
              START RACE
            </button>
            <button
              type="button"
              onClick={onOpenPitStudio}
              aria-label="Buka Pit Studio AI"
              className="flex h-[52px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/18 bg-[#182030] px-3.5 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-400/70 hover:text-sky-300"
            >
              <Sparkles className="h-4 w-4 text-sky-400" />
              Pit AI
            </button>
          </div>
        </div>
      </div>

      {/* Baris bawah: hint kontrol + kredit studio */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-slate-200/90 hud-text-shadow">
        <p className="m-0">
          WASD / Panah Kemudi · Space Drift · Shift Nitro · C Kamera · B Lihat Belakang · R Reset · Esc Pause
        </p>
        <SerikaCreditChip />
      </div>
    </div>
  );
}
