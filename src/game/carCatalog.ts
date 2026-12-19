import type { CarModelKey, PaintFinish, RimFinish } from './carAssets';
import { getEngineSoundProfile, type EngineSoundProfile } from './engineSounds';

export type LuxuryCarCategory =
  | 'Hypercar'
  | 'Supercar'
  | 'Grand Tourer'
  | 'Track GT'
  | 'Executive'
  | 'Super SUV'
  | 'Roadster'
  | 'Widebody';

export const LUXURY_CAR_CATEGORIES: LuxuryCarCategory[] = [
  'Hypercar',
  'Supercar',
  'Grand Tourer',
  'Track GT',
  'Executive',
  'Super SUV',
  'Roadster',
  'Widebody',
];

export interface LuxuryCarSpec {
  id: string;
  number: number; // 1..100
  brand: string;
  name: string;
  category: LuxuryCarCategory;
  year: number;
  modelKey: CarModelKey;
  defaultColorHex: string;
  defaultAccentHex: string;
  finish: PaintFinish;
  rimFinish: RimFinish;
  topSpeedKmh: number;
  accelScore: number; // 1..100
  handlingScore: number; // 1..100
  nitroScore: number; // 1..100
  /** Real physics multipliers derived from car specs */
  topSpeedMult: number;
  accelMult: number;
  handlingMult: number;
  nitroMult: number;
  /** Authentic engine & exhaust Web Audio synthesis profile */
  engineSound: EngineSoundProfile;
}

type RawCarEntry = [
  brand: string,
  name: string,
  category: LuxuryCarCategory,
  year: number,
  modelKey: CarModelKey,
  color: string,
  accent: string,
  finish: PaintFinish,
  rim: RimFinish,
  topSpeedKmh: number,
  accel: number,
  handling: number,
  nitro: number,
];

const RAW_LUXURY_CARS: RawCarEntry[] = [
  // --- 1..15: HYPERCAR (15) ---
  ['Ferrari', '458 Spider Corsa', 'Supercar', 2024, 'ferrari-458', '#d92626', '#f59e0b', 'metallic', 'silver', 325, 92, 94, 90],
  ['Bugatti', 'Chiron Super Sport', 'Hypercar', 2025, 'hypercar', '#0f2d6b', '#38bdf8', 'metallic', 'silver', 352, 99, 91, 98],
  ['Koenigsegg', 'Jesko Absolut', 'Hypercar', 2025, 'hypercar', '#e5e7eb', '#f97316', 'pearl', 'black', 350, 98, 95, 97],
  ['Pagani', 'Utopia Roadster', 'Hypercar', 2025, 'hypercar', '#b89b6a', '#1f2937', 'metallic', 'gold', 344, 96, 97, 94],
  ['Rimac', 'Nevera R Apex', 'Hypercar', 2025, 'electric-hypercar', '#0891b2', '#e0f2fe', 'metallic', 'gunmetal', 348, 99, 94, 99],
  ['Lotus', 'Evija Carbon Edition', 'Hypercar', 2024, 'electric-hypercar', '#0d5e3c', '#eab308', 'metallic', 'gold', 345, 98, 96, 97],
  ['Pininfarina', 'Battista Anniversario', 'Hypercar', 2024, 'electric-hypercar', '#f1f5f9', '#1d4ed8', 'pearl', 'silver', 346, 98, 93, 96],
  ['McLaren', 'W1 Ultimate', 'Hypercar', 2025, 'hypercar', '#ea580c', '#111827', 'metallic', 'black', 349, 98, 98, 95],
  ['Aston Martin', 'Valkyrie AMR Pro', 'Hypercar', 2024, 'endurance-prototype', '#0b4f3a', '#a3e635', 'satin', 'black', 347, 97, 99, 96],
  ['Ferrari', 'F80 V6 Hybrid', 'Hypercar', 2025, 'hypercar', '#c81e1e', '#111827', 'gloss', 'gunmetal', 348, 98, 97, 96],
  ['Lamborghini', 'Revuelto Opera Unica', 'Hypercar', 2025, 'wedge-supercar', '#f97316', '#18181b', 'metallic', 'black', 345, 97, 94, 95],
  ['Bugatti', 'Tourbillon V16', 'Hypercar', 2026, 'hypercar', '#1e3a5f', '#cbd5e1', 'metallic', 'silver', 351, 99, 93, 97],
  ['Koenigsegg', 'Gemera HV8', 'Hypercar', 2025, 'electric-hypercar', '#475569', '#f59e0b', 'satin', 'bronze', 342, 97, 92, 96],
  ['Zenvo', 'Aurora Tur V12', 'Hypercar', 2025, 'hypercar', '#1e293b', '#38bdf8', 'matte', 'gunmetal', 346, 96, 95, 95],
  ['Hennessey', 'Venom F5 Revolution', 'Hypercar', 2025, 'hypercar', '#eab308', '#111827', 'gloss', 'black', 350, 98, 92, 97],
  ['Czinger', '21C Blackbird', 'Hypercar', 2024, 'electric-hypercar', '#18181b', '#ef4444', 'matte', 'black', 344, 98, 96, 96],

  // --- 17..36: SUPERCAR (20) ---
  ['Lamborghini', 'Aventador SVJ', 'Supercar', 2023, 'wedge-supercar', '#65a30d', '#111827', 'metallic', 'black', 338, 95, 93, 93],
  ['Lamborghini', 'Huracan Tecnica', 'Supercar', 2024, 'wedge-supercar', '#f59e0b', '#18181b', 'pearl', 'gunmetal', 332, 93, 95, 91],
  ['Lamborghini', 'Temerario V8', 'Supercar', 2025, 'wedge-supercar', '#0284c7', '#0f172a', 'metallic', 'silver', 336, 95, 95, 92],
  ['Ferrari', '296 GTB Assetto', 'Supercar', 2024, 'ferrari-458', '#b91c1c', '#facc15', 'metallic', 'gold', 334, 95, 96, 92],
  ['Ferrari', 'SF90 XX Stradale', 'Supercar', 2025, 'wedge-supercar', '#dc2626', '#f8fafc', 'gloss', 'black', 340, 97, 96, 94],
  ['Ferrari', '488 Pista Spider', 'Supercar', 2023, 'ferrari-458', '#1d4ed8', '#f8fafc', 'metallic', 'silver', 333, 94, 96, 91],
  ['McLaren', '750S Coupe', 'Supercar', 2024, 'wedge-supercar', '#fb923c', '#1f2937', 'metallic', 'gunmetal', 335, 95, 97, 92],
  ['McLaren', 'Artura Spider', 'Supercar', 2025, 'ferrari-458', '#0d9488', '#f8fafc', 'metallic', 'silver', 328, 92, 95, 90],
  ['Porsche', '911 Turbo S', 'Supercar', 2025, 'rear-engine-sports-coupe', '#cbd5e1', '#eab308', 'metallic', 'gunmetal', 332, 96, 96, 91],
  ['Porsche', '911 S/T Heritage', 'Supercar', 2024, 'rear-engine-sports-coupe', '#1e40af', '#f8fafc', 'gloss', 'silver', 324, 92, 97, 89],
  ['Maserati', 'MC20 Cielo', 'Supercar', 2024, 'ferrari-458', '#e2e8f0', '#0284c7', 'pearl', 'silver', 326, 91, 94, 89],
  ['Audi', 'R8 V10 GT RWD', 'Supercar', 2024, 'wedge-supercar', '#374151', '#ef4444', 'matte', 'black', 328, 92, 94, 90],
  ['Chevrolet', 'Corvette Z06 Z07', 'Supercar', 2025, 'american-v8-supercar', '#dc2626', '#facc15', 'gloss', 'black', 329, 93, 94, 91],
  ['Chevrolet', 'Corvette ZR1 Twin-Turbo', 'Supercar', 2025, 'american-v8-supercar', '#0f172a', '#f97316', 'metallic', 'bronze', 342, 97, 94, 94],
  ['Ford', 'GT Carbon Series', 'Supercar', 2023, 'american-v8-supercar', '#1d4ed8', '#f8fafc', 'metallic', 'gunmetal', 336, 94, 96, 92],
  ['Acura', 'NSX Type S', 'Supercar', 2023, 'electric-hypercar', '#991b1b', '#18181b', 'matte', 'gunmetal', 322, 92, 94, 91],
  ['Mercedes-AMG', 'GT 63 Pro', 'Supercar', 2025, 'front-engine-track-supercar', '#166534', '#facc15', 'metallic', 'gold', 326, 92, 94, 90],
  ['Aston Martin', 'Valhalla Hybrid', 'Supercar', 2025, 'wedge-supercar', '#065f46', '#84cc16', 'satin', 'black', 340, 96, 96, 93],
  ['Alfa Romeo', '33 Stradale', 'Supercar', 2025, 'hypercar', '#991b1b', '#d4af37', 'metallic', 'gold', 335, 94, 95, 92],
  ['Noble', 'M500 Carbon', 'Supercar', 2024, 'wedge-supercar', '#ca8a04', '#18181b', 'gloss', 'gunmetal', 325, 91, 94, 89],

  // --- 37..51: GRAND TOURER (15) ---
  ['Ferrari', '12Cilindri V12', 'Grand Tourer', 2025, 'v12-grand-tourer', '#991b1b', '#e2e8f0', 'metallic', 'silver', 336, 94, 93, 91],
  ['Ferrari', '812 Competizione', 'Grand Tourer', 2024, 'front-engine-track-supercar', '#64748b', '#facc15', 'satin', 'gunmetal', 339, 95, 95, 92],
  ['Ferrari', 'Roma Spider', 'Grand Tourer', 2024, 'ferrari-458', '#1e3a5f', '#d4af37', 'metallic', 'silver', 320, 90, 92, 88],
  ['Aston Martin', 'DBS 770 Ultimate', 'Grand Tourer', 2024, 'v12-grand-tourer', '#0f3d2e', '#c8a452', 'metallic', 'gold', 334, 93, 92, 90],
  ['Aston Martin', 'Vanquish V12', 'Grand Tourer', 2025, 'v12-grand-tourer', '#7f1d1d', '#cbd5e1', 'metallic', 'silver', 338, 94, 93, 91],
  ['Aston Martin', 'DB12 Volante', 'Grand Tourer', 2025, 'v12-grand-tourer', '#1d4ed8', '#e5e7eb', 'metallic', 'silver', 325, 91, 92, 89],
  ['Bentley', 'Continental GT Speed', 'Grand Tourer', 2025, 'v12-grand-tourer', '#064e3b', '#d4af37', 'metallic', 'bronze', 330, 93, 89, 90],
  ['Bentley', 'Batur Mulliner', 'Grand Tourer', 2024, 'v12-grand-tourer', '#4338ca', '#f59e0b', 'satin', 'gold', 332, 93, 90, 91],
  ['Maserati', 'GranTurismo Trofeo', 'Grand Tourer', 2025, 'v12-grand-tourer', '#334155', '#ef4444', 'metallic', 'silver', 320, 90, 91, 88],
  ['BMW', 'M8 Competition Coupe', 'Grand Tourer', 2024, 'front-engine-track-supercar', '#1e293b', '#38bdf8', 'satin', 'black', 316, 91, 90, 88],
  ['Lexus', 'LC 500 Bespoke V8', 'Grand Tourer', 2024, 'v12-grand-tourer', '#b91c1c', '#e5e7eb', 'pearl', 'silver', 302, 86, 90, 86],
  ['Mercedes-AMG', 'GT Black Series', 'Grand Tourer', 2024, 'front-engine-track-supercar', '#ea580c', '#18181b', 'metallic', 'black', 330, 94, 96, 91],
  ['Rolls-Royce', 'Spectre Coupe EV', 'Grand Tourer', 2025, 'electric-super-gt', '#312e81', '#e2e8f0', 'metallic', 'silver', 292, 87, 86, 88],
  ['Polestar', '6 LA Concept', 'Grand Tourer', 2025, 'electric-super-gt', '#94a3b8', '#f59e0b', 'metallic', 'gunmetal', 305, 91, 91, 92],
  ['Jaguar', 'F-Type R 75 Final', 'Grand Tourer', 2024, 'front-engine-track-supercar', '#14532d', '#cbd5e1', 'metallic', 'silver', 312, 89, 90, 87],

  // --- 52..66: TRACK GT & MOTORSPORT (15) ---
  ['Porsche', '911 GT3 RS Weissach', 'Track GT', 2025, 'track-day-coupe', '#f8fafc', '#ea580c', 'gloss', 'gold', 328, 94, 99, 92],
  ['Porsche', '911 GT2 RS Clubsport', 'Track GT', 2024, 'gt-race-supercar', '#e5e7eb', '#dc2626', 'gloss', 'black', 338, 96, 98, 93],
  ['Ferrari', '296 GT3 Factory', 'Track GT', 2025, 'gt-race-supercar', '#dc2626', '#facc15', 'gloss', 'black', 336, 95, 99, 93],
  ['Ferrari', '499P Le Mans LMH', 'Track GT', 2025, 'endurance-prototype', '#b91c1c', '#facc15', 'gloss', 'black', 345, 97, 99, 96],
  ['Porsche', '963 Penske LMDh', 'Track GT', 2025, 'endurance-prototype', '#f8fafc', '#dc2626', 'gloss', 'black', 344, 97, 99, 95],
  ['Cadillac', 'V-Series.R GTP', 'Track GT', 2025, 'endurance-prototype', '#eab308', '#111827', 'gloss', 'black', 343, 96, 98, 95],
  ['Apex F1', 'GP-26 Scuderia Spec', 'Track GT', 2026, 'formula-racer', '#dc2626', '#f8fafc', 'gloss', 'black', 352, 99, 99, 98],
  ['Apex F1', 'GP-26 Silver Arrow', 'Track GT', 2026, 'formula-racer', '#0f172a', '#14b8a6', 'satin', 'black', 351, 99, 99, 98],
  ['Apex F1', 'GP-26 Papaya Aero', 'Track GT', 2026, 'formula-racer', '#f97316', '#0f172a', 'gloss', 'black', 350, 98, 99, 98],
  ['Lamborghini', 'Huracan GT3 EVO2', 'Track GT', 2024, 'gt-race-supercar', '#16a34a', '#111827', 'gloss', 'black', 334, 94, 98, 92],
  ['Mercedes-AMG', 'GT3 Evo Motorsport', 'Track GT', 2024, 'gt-race-supercar', '#cbd5e1', '#14b8a6', 'metallic', 'black', 332, 94, 98, 92],
  ['BMW', 'M4 GT3 Evo', 'Track GT', 2025, 'track-day-coupe', '#f8fafc', '#1d4ed8', 'gloss', 'black', 330, 93, 97, 91],
  ['McLaren', '720S GT3X', 'Track GT', 2024, 'gt-race-supercar', '#0284c7', '#f97316', 'gloss', 'gunmetal', 338, 96, 98, 93],
  ['Aston Martin', 'Vantage GT3 AMR', 'Track GT', 2025, 'track-day-coupe', '#065f46', '#bef264', 'satin', 'black', 331, 94, 97, 91],
  ['Ford', 'Mustang GTD Track', 'Track GT', 2025, 'american-v8-supercar', '#334155', '#38bdf8', 'metallic', 'bronze', 328, 93, 96, 91],

  // --- 67..76: EXECUTIVE SUPER SALOON & LIMOUSINE (10) ---
  ['Rolls-Royce', 'Phantom VIII Extended', 'Executive', 2025, 'luxury-limousine', '#581c2c', '#d4c3a3', 'metallic', 'silver', 278, 82, 82, 84],
  ['Rolls-Royce', 'Ghost Black Badge', 'Executive', 2025, 'luxury-limousine', '#111827', '#38bdf8', 'gloss', 'black', 288, 86, 85, 86],
  ['Mercedes-Maybach', 'S680 Haute Voiture', 'Executive', 2025, 'luxury-limousine', '#1e3a5f', '#d4af37', 'metallic', 'silver', 286, 85, 84, 85],
  ['Bentley', 'Flying Spur Speed', 'Executive', 2025, 'four-door-super-saloon', '#0f3d2e', '#d4af37', 'metallic', 'bronze', 318, 91, 88, 89],
  ['Porsche', 'Panamera Turbo E-Hybrid', 'Executive', 2025, 'four-door-super-saloon', '#475569', '#c8a452', 'metallic', 'gold', 316, 92, 91, 90],
  ['Porsche', 'Taycan Turbo GT', 'Executive', 2025, 'electric-super-gt', '#581c87', '#e2e8f0', 'metallic', 'gunmetal', 326, 97, 93, 95],
  ['Audi', 'RS e-tron GT Performance', 'Executive', 2025, 'electric-super-gt', '#065f46', '#18181b', 'matte', 'bronze', 318, 95, 92, 94],
  ['Mercedes-AMG', 'GT 63 S E-Performance', 'Executive', 2025, 'four-door-super-saloon', '#1f2937', '#ef4444', 'satin', 'black', 320, 94, 90, 91],
  ['BMW', 'M5 CS Frozen', 'Executive', 2024, 'four-door-super-saloon', '#14532d', '#c8a452', 'matte', 'gold', 312, 92, 91, 89],
  ['Lucid', 'Air Sapphire Tri-Motor', 'Executive', 2025, 'electric-super-gt', '#1d4ed8', '#0f172a', 'metallic', 'black', 330, 98, 91, 96],

  // --- 77..86: SUPER SUV (10) ---
  ['Lamborghini', 'Urus SE Performante', 'Super SUV', 2025, 'super-suv', '#eab308', '#111827', 'gloss', 'black', 312, 91, 87, 89],
  ['Ferrari', 'Purosangue V12', 'Super SUV', 2025, 'super-suv', '#991b1b', '#18181b', 'metallic', 'silver', 316, 92, 90, 90],
  ['Aston Martin', 'DBX707 AMR24', 'Super SUV', 2025, 'super-suv', '#064e3b', '#a3e635', 'metallic', 'black', 314, 92, 89, 89],
  ['Porsche', 'Cayenne Turbo GT', 'Super SUV', 2025, 'super-suv', '#64748b', '#18181b', 'metallic', 'gold', 310, 92, 90, 89],
  ['Bentley', 'Bentayga Speed W12', 'Super SUV', 2024, 'super-suv', '#1e3a5f', '#18181b', 'metallic', 'silver', 306, 89, 85, 87],
  ['Rolls-Royce', 'Cullinan Black Badge', 'Super SUV', 2025, 'super-suv', '#111827', '#0f172a', 'satin', 'black', 284, 84, 82, 85],
  ['Mercedes-AMG', 'G63 Brabus 900', 'Super SUV', 2025, 'super-suv', '#1f2937', '#dc2626', 'matte', 'black', 296, 88, 83, 88],
  ['Range Rover', 'Sport SV Edition Two', 'Super SUV', 2025, 'super-suv', '#334155', '#18181b', 'satin', 'bronze', 298, 88, 86, 87],
  ['BMW', 'XM Label Red', 'Super SUV', 2025, 'super-suv', '#0f172a', '#ef4444', 'matte', 'black', 302, 89, 86, 88],
  ['Lotus', 'Eletre R Hyper-SUV', 'Super SUV', 2025, 'super-suv', '#f59e0b', '#111827', 'gloss', 'gunmetal', 304, 93, 88, 92],

  // --- 87..93: ROADSTER & TARGA (7) ---
  ['Porsche', '911 Targa 4 GTS', 'Roadster', 2025, 'targa-sports-car', '#cbd5e1', '#18181b', 'metallic', 'black', 318, 92, 95, 89],
  ['Porsche', '911 Heritage Targa', 'Roadster', 2024, 'targa-sports-car', '#7f1d1d', '#d4af37', 'metallic', 'gold', 314, 90, 94, 88],
  ['Ferrari', 'Monza SP2 Barchetta', 'Roadster', 2023, 'ferrari-458', '#18181b', '#ef4444', 'gloss', 'silver', 332, 94, 95, 91],
  ['McLaren', 'Elva Open Cockpit', 'Roadster', 2024, 'ferrari-458', '#0284c7', '#f8fafc', 'metallic', 'silver', 334, 95, 96, 92],
  ['Aston Martin', 'V12 Speedster', 'Roadster', 2024, 'targa-sports-car', '#475569', '#f8fafc', 'satin', 'gunmetal', 322, 91, 93, 89],
  ['Porsche', '718 Spyder RS', 'Roadster', 2025, 'targa-sports-car', '#facc15', '#111827', 'gloss', 'gunmetal', 316, 91, 97, 89],
  ['Mercedes-AMG', 'SL 63 Manufaktur', 'Roadster', 2025, 'ferrari-458', '#f1f5f9', '#b91c1c', 'pearl', 'silver', 315, 90, 92, 88],

  // --- 94..100: WIDEBODY STREET & DRIFT LUXURY (7) ---
  ['Nissan', 'GT-R NISMO Special', 'Widebody', 2024, 'widebody-drift-coupe', '#64748b', '#dc2626', 'satin', 'black', 324, 94, 94, 93],
  ['Liberty Walk', 'Widebody GT-R Midnight', 'Widebody', 2025, 'widebody-drift-coupe', '#581c87', '#c084fc', 'metallic', 'gold', 322, 93, 95, 95],
  ['RUF', 'CTR Anniversary', 'Widebody', 2024, 'rear-engine-sports-coupe', '#eab308', '#111827', 'gloss', 'silver', 336, 94, 96, 92],
  ['Singer', 'DLS Turbo Porsche', 'Widebody', 2025, 'rear-engine-sports-coupe', '#ea580c', '#18181b', 'metallic', 'bronze', 330, 94, 97, 92],
  ['Mansory', 'Carbonado Widebody', 'Widebody', 2025, 'widebody-drift-coupe', '#111827', '#f59e0b', 'matte', 'gold', 332, 95, 94, 94],
  ['Brabus', 'Rocket 1000 Widebody', 'Widebody', 2025, 'widebody-drift-coupe', '#1e293b', '#ef4444', 'satin', 'black', 334, 96, 93, 95],
  ['Rocket Bunny', 'Apex Drift V12', 'Widebody', 2025, 'widebody-drift-coupe', '#0d9488', '#facc15', 'pearl', 'bronze', 320, 92, 97, 96],
];

export const LUXURY_CARS: LuxuryCarSpec[] = RAW_LUXURY_CARS.map((entry, idx) => {
  const [
    brand,
    name,
    category,
    year,
    modelKey,
    defaultColorHex,
    defaultAccentHex,
    finish,
    rimFinish,
    topSpeedKmh,
    accelScore,
    handlingScore,
    nitroScore,
  ] = entry;

  return {
    id: `car-${String(idx + 1).padStart(3, '0')}`,
    number: idx + 1,
    brand,
    name,
    category,
    year,
    modelKey,
    defaultColorHex,
    defaultAccentHex,
    finish,
    rimFinish,
    topSpeedKmh,
    accelScore,
    handlingScore,
    nitroScore,
    topSpeedMult: +(topSpeedKmh / 315).toFixed(3),
    accelMult: +(0.86 + (accelScore / 100) * 0.28).toFixed(3),
    handlingMult: +(0.86 + (handlingScore / 100) * 0.28).toFixed(3),
    nitroMult: +(0.88 + (nitroScore / 100) * 0.24).toFixed(3),
    engineSound: getEngineSoundProfile(idx + 1),
  };
});

export function getLuxuryCarById(id: string): LuxuryCarSpec {
  return LUXURY_CARS.find((c) => c.id === id) ?? LUXURY_CARS[0];
}
