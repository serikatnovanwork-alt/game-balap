export type GamePhase = 'title' | 'countdown' | 'playing' | 'paused' | 'finished';

export type TimeTheme = 'sunset' | 'day' | 'night';

export type CameraMode = 'chase_close' | 'cockpit' | 'chase_far' | 'hood';

export interface CarColorOption {
  id: string;
  name: string;
  hex: string;
  accentHex: string;
  swatchLabel: string;
}

export const CAR_COLORS: CarColorOption[] = [
  { id: 'crimson', name: 'Merah Corsa', hex: '#d92626', accentHex: '#f59e0b', swatchLabel: 'Merah Corsa' },
  { id: 'cobalt', name: 'Biru Cobalt', hex: '#1d4ed8', accentHex: '#38bdf8', swatchLabel: 'Biru Cobalt' },
  { id: 'amber', name: 'Kuning Apex', hex: '#e59200', accentHex: '#fde047', swatchLabel: 'Kuning Apex' },
  { id: 'emerald', name: 'Hijau Racing', hex: '#0d7a4f', accentHex: '#4ade80', swatchLabel: 'Hijau Racing' },
  { id: 'pearl', name: 'Putih Mutiara', hex: '#e8edf2', accentHex: '#ef4444', swatchLabel: 'Putih Mutiara' },
  { id: 'graphite', name: 'Hitam Titanium', hex: '#1f2937', accentHex: '#06b6d4', swatchLabel: 'Hitam Titanium' },
];

export const AI_ROSTER = [
  { id: 'ai-1', name: 'K. Vance', color: '#1d4ed8', accent: '#38bdf8', skill: 0.99 },
  { id: 'ai-2', name: 'M. Sato', color: '#e59200', accent: '#fde047', skill: 0.96 },
  { id: 'ai-3', name: 'L. Rossi', color: '#0d7a4f', accent: '#4ade80', skill: 0.94 },
  { id: 'ai-4', name: 'A. Lindholm', color: '#7c3aed', accent: '#c084fc', skill: 0.91 },
  { id: 'ai-5', name: 'D. Morales', color: '#e8edf2', accent: '#f97316', skill: 0.88 },
];

export type SurfaceType = 'asphalt' | 'kerb' | 'grass';

export interface MinimapDot {
  x: number;
  z: number;
  heading: number;
  color: string;
  isPlayer: boolean;
}

export interface RaceStanding {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  position: number;
  totalTimeMs: number | null;
  bestLapMs: number | null;
  finished: boolean;
  lap: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  countdownStep: number; // 0 = hidden, 1..5 red lights on, 6 = GO!
  speedKmh: number;
  rpm: number; // 0..9000
  maxRpm: number;
  gear: string; // 'R', '1'..'6'
  nitro: number; // 0..100
  nitroActive: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  wrongWay: boolean;
  drifting: boolean;
  driftScore: number;
  driftAngleDeg: number;
  surface: SurfaceType;
  bannerText: string | null;
  bannerKind: 'info' | 'warning' | 'best' | 'drift' | null;
  cameraMode: CameraMode;
  muted: boolean;
  minimapCars: MinimapDot[];
  standings: RaceStanding[];
  speedLinesIntensity: number; // 0..1
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  handbrake: boolean;
  nitro: boolean;
  lookBack: boolean;
}

export type CircuitId =
  | 'apex-gp'
  | 'desert-canyon'
  | 'drift-docks'
  | 'kyoto-alpine'
  | 'monaco-skyline';

export interface RaceConfig {
  playerCarId: string;
  playerColorId: string; // 'factory' or one of CAR_COLORS ids
  circuitId: CircuitId;
  totalLaps: 3 | 5;
  theme: TimeTheme;
}

export interface TrackPointSample {
  t: number; // 0..1 normalized parameter
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  nx: number; // unit right normal X
  nz: number; // unit right normal Z
  curvature: number; // signed curvature (rad/m)
  distFromStart: number; // cumulative arc length (m)
  hasKerbLeft: boolean;
  hasKerbRight: boolean;
  hasTireBarrierLeft: boolean;
  hasTireBarrierRight: boolean;
}

export interface BrakeMarkerDef {
  sampleIndex: number;
  side: -1 | 1; // -1 left, +1 right
  distanceLabel: 150 | 100 | 50;
}

export interface TrackData {
  samples: TrackPointSample[];
  totalLength: number;
  roadHalfWidth: number;
  kerbWidth: number;
  barrierOffset: number;
  checkpointIndices: number[]; // indices along samples array for anti-cheat
  brakeMarkers: BrakeMarkerDef[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
