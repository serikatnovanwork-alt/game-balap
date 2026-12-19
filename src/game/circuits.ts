import type { CircuitId } from './types';

export interface CircuitPoint2D {
  x: number;
  z: number;
}

export interface CircuitBiomeStyle {
  groundDayHex: number;
  groundSunsetHex: number;
  groundNightHex: number;
  runoffHex: number;
  mountainLowHex: number;
  mountainMidHex: number;
  mountainHighHex: number;
  hideProceduralTrees: boolean;
}

export interface CircuitDef {
  id: CircuitId;
  name: string;
  location: string;
  tag: string;
  description: string;
  accentHex: string;
  controlPoints: CircuitPoint2D[];
  biome: CircuitBiomeStyle;
}

export const CIRCUITS: CircuitDef[] = [
  {
    id: 'apex-gp',
    name: 'Apex Grand Prix',
    location: 'Sirkuit FIA Internasional',
    tag: 'GP Seimbang',
    description: 'Trek GP klasik dengan lintasan lurus panjang, hairpin tajam, chicane S, dan tribun penonton penuh.',
    accentHex: '#ef4444',
    controlPoints: [
      { x: 0, z: 0 },
      { x: 0, z: -130 },
      { x: 0, z: -260 },
      { x: 42, z: -342 },
      { x: 145, z: -356 },
      { x: 245, z: -320 },
      { x: 295, z: -235 },
      { x: 255, z: -168 },
      { x: 175, z: -176 },
      { x: 132, z: -120 },
      { x: 170, z: -55 },
      { x: 250, z: -10 },
      { x: 278, z: 95 },
      { x: 205, z: 182 },
      { x: 92, z: 196 },
      { x: 16, z: 138 },
      { x: 0, z: 72 },
    ],
    biome: {
      groundDayHex: 0xffffff,
      groundSunsetHex: 0xdcc7a4,
      groundNightHex: 0x435249,
      runoffHex: 0xd0c9bc,
      mountainLowHex: 0x2f4328,
      mountainMidHex: 0x4b4a43,
      mountainHighHex: 0x6f6860,
      hideProceduralTrees: false,
    },
  },
  {
    id: 'desert-canyon',
    name: 'Red Rock Canyon',
    location: 'Ngarai Gurun Arizona',
    tag: 'Kecepatan Tinggi',
    description: 'Sirkuit gurun berkecepatan tinggi melintasi gerbang batu merah raksasa dan tebing ngarai.',
    accentHex: '#f97316',
    controlPoints: [
      { x: 0, z: 0 },
      { x: 0, z: -145 },
      { x: 0, z: -285 },
      { x: 75, z: -378 },
      { x: 210, z: -385 },
      { x: 325, z: -298 },
      { x: 348, z: -150 },
      { x: 268, z: -38 },
      { x: 308, z: 92 },
      { x: 224, z: 205 },
      { x: 88, z: 202 },
      { x: 14, z: 136 },
      { x: 0, z: 72 },
    ],
    biome: {
      groundDayHex: 0xd99b66,
      groundSunsetHex: 0xc97b4b,
      groundNightHex: 0x4d3527,
      runoffHex: 0xc28658,
      mountainLowHex: 0x7c3e26,
      mountainMidHex: 0x9b5434,
      mountainHighHex: 0xb9764c,
      hideProceduralTrees: true,
    },
  },
  {
    id: 'drift-docks',
    name: 'Harbour Drift Docks',
    location: 'Dermaga Kontainer Pelabuhan',
    tag: 'Teknis Drift',
    description: 'Sirkuit jalanan pelabuhan penuh kontainer, jembatan gantung megah, dan tikungan drift 90 derajat.',
    accentHex: '#0ea5e9',
    controlPoints: [
      { x: 0, z: 0 },
      { x: 0, z: -125 },
      { x: 0, z: -240 },
      { x: 68, z: -292 },
      { x: 185, z: -290 },
      { x: 238, z: -225 },
      { x: 224, z: -122 },
      { x: 142, z: -98 },
      { x: 126, z: -24 },
      { x: 224, z: 22 },
      { x: 244, z: 128 },
      { x: 162, z: 184 },
      { x: 56, z: 174 },
      { x: 6, z: 120 },
      { x: 0, z: 68 },
    ],
    biome: {
      groundDayHex: 0x6f7c88,
      groundSunsetHex: 0x636b78,
      groundNightHex: 0x26313d,
      runoffHex: 0x868e96,
      mountainLowHex: 0x263445,
      mountainMidHex: 0x3b4a5c,
      mountainHighHex: 0x526478,
      hideProceduralTrees: true,
    },
  },
  {
    id: 'kyoto-alpine',
    name: 'Kyoto Mount Fuji',
    location: 'Pegunungan Touge Jepang',
    tag: 'Touge Pegunungan',
    description: 'Lintasan berliku di kaki gunung bersalju dengan pagoda 5 tingkat, gerbang kuil, dan hutan maple.',
    accentHex: '#e11d48',
    controlPoints: [
      { x: 0, z: 0 },
      { x: 0, z: -135 },
      { x: 0, z: -262 },
      { x: -58, z: -342 },
      { x: -176, z: -362 },
      { x: -272, z: -292 },
      { x: -258, z: -182 },
      { x: -165, z: -140 },
      { x: -148, z: -52 },
      { x: -238, z: 32 },
      { x: -252, z: 144 },
      { x: -158, z: 212 },
      { x: -48, z: 178 },
      { x: -4, z: 116 },
      { x: 0, z: 70 },
    ],
    biome: {
      groundDayHex: 0x89a874,
      groundSunsetHex: 0x998c68,
      groundNightHex: 0x2b3c33,
      runoffHex: 0xb8b2a6,
      mountainLowHex: 0x263f2b,
      mountainMidHex: 0x455159,
      mountainHighHex: 0xdbe4ee,
      hideProceduralTrees: true,
    },
  },
  {
    id: 'monaco-skyline',
    name: 'Marina Bay Skyline',
    location: 'Boulevard Pencakar Langit',
    tag: 'Kota Mewah',
    description: 'Sirkuit jalanan kota metropolis dikelilingi gedung pencakar langit, layar stadion, dan pohon palem.',
    accentHex: '#a855f7',
    controlPoints: [
      { x: 0, z: 0 },
      { x: 0, z: -152 },
      { x: 0, z: -306 },
      { x: 84, z: -366 },
      { x: 208, z: -350 },
      { x: 282, z: -266 },
      { x: 252, z: -162 },
      { x: 178, z: -112 },
      { x: 228, z: -18 },
      { x: 266, z: 86 },
      { x: 202, z: 174 },
      { x: 94, z: 178 },
      { x: 14, z: 128 },
      { x: 0, z: 72 },
    ],
    biome: {
      groundDayHex: 0x626b75,
      groundSunsetHex: 0x585b68,
      groundNightHex: 0x1e2533,
      runoffHex: 0x7c838d,
      mountainLowHex: 0x1f2736,
      mountainMidHex: 0x303b4f,
      mountainHighHex: 0x495770,
      hideProceduralTrees: true,
    },
  },
];

export function getCircuitById(id: CircuitId): CircuitDef {
  return CIRCUITS.find((c) => c.id === id) ?? CIRCUITS[0];
}
