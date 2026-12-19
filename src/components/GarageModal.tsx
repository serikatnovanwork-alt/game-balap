import { useMemo, useState } from 'react';
import { Car, Check, Flame, Gauge, Search, X } from 'lucide-react';
import {
  LUXURY_CAR_CATEGORIES,
  LUXURY_CARS,
  getLuxuryCarById,
  type LuxuryCarCategory,
} from '../game/carCatalog';

interface GarageModalProps {
  selectedCarId: string;
  onSelectCar: (carId: string) => void;
  onRevCar: (carId?: string) => void;
  onClose: () => void;
}

const FINISH_LABELS: Record<string, string> = {
  gloss: 'Gloss',
  metallic: 'Metalik',
  satin: 'Satin',
  matte: 'Matte',
  pearl: 'Pearl',
};

const RIM_LABELS: Record<string, string> = {
  silver: 'Velg Perak',
  gold: 'Velg Emas',
  gunmetal: 'Velg Gunmetal',
  black: 'Velg Hitam',
  bronze: 'Velg Perunggu',
};

export function GarageModal({ selectedCarId, onSelectCar, onRevCar, onClose }: GarageModalProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<LuxuryCarCategory | 'ALL'>('ALL');

  const activeCar = useMemo(() => getLuxuryCarById(selectedCarId), [selectedCarId]);

  const filteredCars = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LUXURY_CARS.filter((car) => {
      if (activeCategory !== 'ALL' && car.category !== activeCategory) return false;
      if (!q) return true;
      const numStr = String(car.number).padStart(3, '0');
      return (
        car.brand.toLowerCase().includes(q) ||
        car.name.toLowerCase().includes(q) ||
        car.category.toLowerCase().includes(q) ||
        car.engineSound.engineLabel.toLowerCase().includes(q) ||
        numStr.includes(q)
      );
    });
  }, [query, activeCategory]);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/30"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        aria-label="Garasi 100 Mobil Mewah"
        className="flex h-full w-full max-w-[540px] flex-col border-l border-white/15 bg-[#0b0f18]/95 text-slate-100 shadow-2xl backdrop-blur-md"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-wide text-white">
                GARASI MEWAH
              </h2>
              <p className="text-xs text-slate-400">
                {LUXURY_CARS.length} koleksi mobil 3D · klik untuk pratinjau langsung
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Garasi"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Selected Car Telemetry Banner */}
        <div className="border-b border-white/10 bg-[#101624] px-5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <span className="font-display font-bold tabular-nums">
                  #{String(activeCar.number).padStart(3, '0')}
                </span>
                <span className="text-slate-500">·</span>
                <span className="uppercase tracking-wider">{activeCar.category}</span>
                <span className="text-slate-500">·</span>
                <span className="tabular-nums text-slate-400">{activeCar.year}</span>
              </div>
              <div className="truncate font-display text-base font-bold text-white">
                {activeCar.brand} {activeCar.name}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-sky-300">
                <span>Mesin: {activeCar.engineSound.engineLabel}</span>
                <span className="text-slate-500">·</span>
                <span className="tabular-nums text-slate-300">
                  Redline {activeCar.engineSound.redlineRpm.toLocaleString('id-ID')} RPM
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-right">
              <button
                type="button"
                data-garage-rev="true"
                onClick={() => onRevCar(activeCar.id)}
                className="flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/18 px-2.5 py-1.5 font-display text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500/30"
              >
                <Flame className="h-3.5 w-3.5" />
                Tes Gas
              </button>
              <div>
                <div className="font-display text-sm font-bold tabular-nums text-amber-400">
                  {activeCar.topSpeedKmh} km/j
                </div>
                <div className="text-[11px] text-slate-400">
                  {FINISH_LABELS[activeCar.finish]} · {RIM_LABELS[activeCar.rimFinish]}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-3 text-[11px]">
            <StatBar label="Akselerasi" value={activeCar.accelScore} barClass="bg-amber-400" />
            <StatBar label="Handling" value={activeCar.handlingScore} barClass="bg-sky-400" />
            <StatBar label="Nitro" value={activeCar.nitroScore} barClass="bg-rose-500" />
          </div>
        </div>

        {/* Search + Category Filters */}
        <div className="space-y-2.5 border-b border-white/10 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari merek, model, atau nomor (mis. Ferrari, Bugatti, 042)..."
              className="w-full rounded-lg border border-white/12 bg-white/6 py-2 pr-3 pl-9 text-sm text-white placeholder:text-slate-400 focus:border-amber-400/70 focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setActiveCategory('ALL')}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                activeCategory === 'ALL'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/8 text-slate-300 hover:bg-white/14'
              }`}
            >
              Semua ({LUXURY_CARS.length})
            </button>
            {LUXURY_CAR_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activeCategory === cat
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-white/8 text-slate-300 hover:bg-white/14'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable 100-Car Grid */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {filteredCars.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Tidak ada mobil yang cocok dengan pencarian &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredCars.map((car) => {
                const isSelected = car.id === activeCar.id;
                return (
                  <button
                    key={car.id}
                    type="button"
                    data-car-id={car.id}
                    onClick={() => onSelectCar(car.id)}
                    aria-pressed={isSelected}
                    className={`group flex flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/14'
                        : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-display font-bold tabular-nums text-amber-300">
                            #{String(car.number).padStart(3, '0')}
                          </span>
                          <span className="truncate uppercase">{car.brand}</span>
                        </div>
                        <div className="truncate font-display text-sm font-bold text-white">
                          {car.name}
                        </div>
                      </div>
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/40"
                        style={{ backgroundColor: car.defaultColorHex }}
                      >
                        {isSelected && <Check className="h-3 w-3 text-white drop-shadow" />}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate">{car.engineSound.engineLabel}</span>
                      <span className="flex shrink-0 items-center gap-1 font-display font-semibold tabular-nums text-slate-200">
                        <Gauge className="h-3 w-3 text-amber-400" />
                        {car.topSpeedKmh} km/j
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Confirm */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#0d121d] px-5 py-3">
          <span className="text-xs text-slate-400">
            Menampilkan {filteredCars.length} dari {LUXURY_CARS.length} mobil
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-2 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Pakai Mobil Ini
          </button>
        </div>
      </aside>
    </div>
  );
}

function StatBar({ label, value, barClass }: { label: string; value: number; barClass: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-slate-300">
        <span>{label}</span>
        <span className="font-display font-semibold tabular-nums text-white">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/12">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
