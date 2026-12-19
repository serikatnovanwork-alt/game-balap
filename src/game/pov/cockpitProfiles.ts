import type { LuxuryCarCategory, LuxuryCarSpec } from '../carCatalog';

export type CockpitArchetype =
  | 'formula-open'
  | 'lmp-prototype'
  | 'hypercar'
  | 'supercar'
  | 'track-gt'
  | 'grand-tourer'
  | 'executive'
  | 'super-suv'
  | 'roadster'
  | 'widebody';

export type SteeringWheelStyle =
  | 'f1-yoke'
  | 'gt-butterfly'
  | 'hex-hypercar'
  | 'flat-bottom-sport'
  | 'classic-luxury'
  | 'suv-chunky'
  | 'deep-dish-drift';

export type ClusterTheme =
  | 'f1-oled'
  | 'motec-race'
  | 'supercar-tach'
  | 'hypercar-digital'
  | 'ev-futuristic'
  | 'gt-dual-analog'
  | 'luxury-chronometer'
  | 'suv-widescreen'
  | 'tuner-boost';

export type DashTrimMaterial = 'carbon' | 'walnut' | 'brushed-aluminum' | 'piano-black' | 'forged-carbon';

export interface CockpitSuspensionTuning {
  /** Natural frequency omega_n (rad/s) for second-order head spring */
  omegaN: number;
  /** Damping ratio zeta (0.55..0.95) */
  dampingRatio: number;
  /** How strongly chassis roll tilts the cockpit relative to driver's stabilized eyes (0..1) */
  horizonLockRatio: number;
  /** Max lateral head displacement under cornering G-force (m) */
  maxLateralGShift: number;
  /** Longitudinal kick magnitude on gear shift / acceleration (m) */
  shiftKickStrength: number;
  /** Steering wheel & dash engine harmonic vibration scale (0 = silent EV) */
  engineVibration: number;
  /** Max look-to-apex yaw offset (radians) */
  maxApexYaw: number;
}

export interface CockpitProfile {
  archetype: CockpitArchetype;
  wheelStyle: SteeringWheelStyle;
  clusterTheme: ClusterTheme;
  trimMaterial: DashTrimMaterial;
  /** Primary interior cabin leather/alcantara color */
  leatherHex: string;
  /** Secondary upper dash / seat trim color */
  dashTopHex: string;
  /** Contrast stitching & ambient light accent */
  stitchHex: string;
  /** Gauge / tachometer signature highlight color */
  dialAccentHex: string;
  /** Driver eye lateral X offset (0 = center seat F1/LMP, -0.34 = LHD) */
  driverX: number;
  /** Driver eye height above road (m) */
  eyeHeight: number;
  /** Driver eye longitudinal Z offset relative to car origin */
  eyeForward: number;
  /** Base cockpit field of view (deg) */
  baseFov: number;
  /** Additional dynamic FOV stretch at top speed (deg) */
  speedFovBoost: number;
  /** Bonnet geometry proportions */
  hoodLength: number;
  hoodWidth: number;
  hoodHeight: number;
  hoodSlope: number;
  fenderPeakHeight: number;
  /** Structural identity flags */
  openTop: boolean;
  hasHalo: boolean;
  hasExposedFrontWheels: boolean;
  hasRollCage: boolean;
  hasWindowNet: boolean;
  hasPillarGauges: boolean;
  hasHoodOrnament: boolean;
  hasHoodLouvers: boolean;
  hasWindshieldGlare: boolean;
  hasRearViewMirror: boolean;
  hasCenterClock: boolean;
  isElectric: boolean;
  /** Windshield A-pillar rake angle (rad) — higher = sleeker supercar, lower = upright SUV */
  pillarRake: number;
  /** Roof height above road (m) */
  roofHeight: number;
  /** Max steering wheel visual rotation multiplier */
  wheelLockMult: number;
  /** Second-order spring-mass-damper head & vestibular tuning */
  suspension: CockpitSuspensionTuning;
}

const EV_MODEL_KEYS = new Set(['electric-hypercar', 'electric-super-gt']);

function isElectricCar(spec: LuxuryCarSpec): boolean {
  if (EV_MODEL_KEYS.has(spec.modelKey)) return true;
  if (
    spec.engineSound.architecture === 'ev-hypercar' ||
    spec.engineSound.architecture === 'ev-luxury-whisper'
  ) {
    return true;
  }
  const label = `${spec.brand} ${spec.name}`.toLowerCase();
  return /\b(ev|eletre|taycan|e-tron|nevera|evija|battista|sapphire|spectre)\b/.test(label);
}

function resolveArchetype(spec: LuxuryCarSpec): CockpitArchetype {
  if (spec.modelKey === 'formula-racer') return 'formula-open';
  if (spec.modelKey === 'endurance-prototype') return 'lmp-prototype';

  const catMap: Record<LuxuryCarCategory, CockpitArchetype> = {
    Hypercar: 'hypercar',
    Supercar: 'supercar',
    'Grand Tourer': 'grand-tourer',
    'Track GT': 'track-gt',
    Executive: 'executive',
    'Super SUV': 'super-suv',
    Roadster: 'roadster',
    Widebody: 'widebody',
  };
  return catMap[spec.category];
}

function getBrandInteriorFlavor(
  spec: LuxuryCarSpec,
  archetype: CockpitArchetype,
): {
  leatherHex: string;
  dashTopHex: string;
  stitchHex: string;
  dialAccentHex: string;
  trimMaterial: DashTrimMaterial;
} {
  const brand = spec.brand.toLowerCase();

  // Bespoke brand authenticity touches
  if (brand.includes('rolls-royce') || brand.includes('maybach')) {
    return {
      leatherHex: '#d9cbb8',
      dashTopHex: '#231c18',
      stitchHex: '#d4af37',
      dialAccentHex: '#e6d3a7',
      trimMaterial: 'walnut',
    };
  }
  if (brand.includes('bentley')) {
    return {
      leatherHex: '#6b3e26',
      dashTopHex: '#1c1714',
      stitchHex: '#d4af37',
      dialAccentHex: '#f5d07a',
      trimMaterial: 'walnut',
    };
  }
  if (brand.includes('pagani')) {
    return {
      leatherHex: '#7c4a2d',
      dashTopHex: '#1b1614',
      stitchHex: '#e2c08d',
      dialAccentHex: '#fbbf24',
      trimMaterial: 'brushed-aluminum',
    };
  }
  if (brand.includes('ferrari')) {
    return {
      leatherHex: archetype === 'grand-tourer' ? '#6d2d22' : '#18191e',
      dashTopHex: '#13151a',
      stitchHex: '#ef4444',
      dialAccentHex: '#facc15', // Iconic Giallo Modena central tachometer
      trimMaterial: archetype === 'grand-tourer' ? 'brushed-aluminum' : 'carbon',
    };
  }
  if (brand.includes('lamborghini')) {
    return {
      leatherHex: '#14171f',
      dashTopHex: '#101319',
      stitchHex: spec.defaultAccentHex === '#111827' ? '#f97316' : spec.defaultColorHex,
      dialAccentHex: '#f97316',
      trimMaterial: 'forged-carbon',
    };
  }
  if (brand.includes('porsche') || brand.includes('ruf') || brand.includes('singer')) {
    return {
      leatherHex: archetype === 'roadster' || brand.includes('singer') ? '#5a3622' : '#161920',
      dashTopHex: '#13161d',
      stitchHex: '#f59e0b',
      dialAccentHex: '#facc15',
      trimMaterial: archetype === 'track-gt' ? 'carbon' : 'brushed-aluminum',
    };
  }
  if (brand.includes('aston martin')) {
    return {
      leatherHex: '#25332b',
      dashTopHex: '#141c18',
      stitchHex: '#c8a452',
      dialAccentHex: '#a3e635',
      trimMaterial: archetype === 'grand-tourer' ? 'brushed-aluminum' : 'carbon',
    };
  }
  if (brand.includes('bugatti')) {
    return {
      leatherHex: '#1b283d',
      dashTopHex: '#111827',
      stitchHex: '#38bdf8',
      dialAccentHex: '#38bdf8',
      trimMaterial: 'brushed-aluminum',
    };
  }
  if (brand.includes('mclaren') || brand.includes('koenigsegg')) {
    return {
      leatherHex: '#151820',
      dashTopHex: '#10131a',
      stitchHex: '#f97316',
      dialAccentHex: '#fb923c',
      trimMaterial: 'carbon',
    };
  }
  if (brand.includes('rimac') || brand.includes('lucid') || brand.includes('polestar') || brand.includes('pininfarina')) {
    return {
      leatherHex: '#1b2230',
      dashTopHex: '#111620',
      stitchHex: '#38bdf8',
      dialAccentHex: '#38bdf8',
      trimMaterial: 'brushed-aluminum',
    };
  }

  // Category defaults
  switch (archetype) {
    case 'executive':
      return {
        leatherHex: '#2a2420',
        dashTopHex: '#171412',
        stitchHex: '#d4af37',
        dialAccentHex: '#cbd5e1',
        trimMaterial: 'piano-black',
      };
    case 'grand-tourer':
      return {
        leatherHex: '#592e22',
        dashTopHex: '#1a1514',
        stitchHex: '#e5b869',
        dialAccentHex: '#f59e0b',
        trimMaterial: 'brushed-aluminum',
      };
    case 'super-suv':
      return {
        leatherHex: '#1b1d24',
        dashTopHex: '#13151b',
        stitchHex: '#ef4444',
        dialAccentHex: '#f59e0b',
        trimMaterial: 'piano-black',
      };
    case 'roadster':
      return {
        leatherHex: '#633724',
        dashTopHex: '#1a1513',
        stitchHex: '#f59e0b',
        dialAccentHex: '#f59e0b',
        trimMaterial: 'brushed-aluminum',
      };
    case 'widebody':
      return {
        leatherHex: '#14171f',
        dashTopHex: '#10131a',
        stitchHex: '#ef4444',
        dialAccentHex: '#38bdf8',
        trimMaterial: 'carbon',
      };
    default:
      return {
        leatherHex: '#141821',
        dashTopHex: '#10141c',
        stitchHex: spec.defaultAccentHex,
        dialAccentHex: '#f59e0b',
        trimMaterial: 'carbon',
      };
  }
}

/**
 * Data-driven factory deriving an authentic, biomechanically and visually distinct
 * cockpit profile for each of the 100 luxury cars in LUXURY_CARS.
 */
export function getCockpitProfile(spec: LuxuryCarSpec): CockpitProfile {
  const archetype = resolveArchetype(spec);
  const electric = isElectricCar(spec);
  const flavor = getBrandInteriorFlavor(spec, archetype);
  const nameLower = `${spec.brand} ${spec.name}`.toLowerCase();
  const isBoxySuv = archetype === 'super-suv' && /(g63|cullinan|range rover)/.test(nameLower);
  const isBarchetta = archetype === 'roadster' && /(monza|elva|speedster)/.test(nameLower);

  switch (archetype) {
    case 'formula-open':
      return {
        archetype,
        wheelStyle: 'f1-yoke',
        clusterTheme: 'f1-oled',
        trimMaterial: 'carbon',
        leatherHex: '#12151c',
        dashTopHex: '#101319',
        stitchHex: spec.defaultAccentHex,
        dialAccentHex: '#22c55e',
        driverX: 0,
        eyeHeight: 0.94,
        eyeForward: 0.1,
        baseFov: 78,
        speedFovBoost: 12,
        hoodLength: 1.95,
        hoodWidth: 0.56,
        hoodHeight: 0.64,
        hoodSlope: 0.16,
        fenderPeakHeight: 0,
        openTop: true,
        hasHalo: true,
        hasExposedFrontWheels: true,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: false,
        hasWindshieldGlare: false,
        hasRearViewMirror: false,
        hasCenterClock: false,
        isElectric: false,
        pillarRake: 0.9,
        roofHeight: 1.28,
        wheelLockMult: 1.65,
        suspension: {
          omegaN: 17.5,
          dampingRatio: 0.68,
          horizonLockRatio: 0.58,
          maxLateralGShift: 0.048,
          shiftKickStrength: 0.036,
          engineVibration: 0.0042,
          maxApexYaw: 0.16,
        },
      };

    case 'lmp-prototype':
      return {
        archetype,
        wheelStyle: 'gt-butterfly',
        clusterTheme: 'motec-race',
        trimMaterial: 'carbon',
        leatherHex: '#11141b',
        dashTopHex: '#0e1118',
        stitchHex: spec.defaultAccentHex,
        dialAccentHex: '#f59e0b',
        driverX: 0,
        eyeHeight: 0.96,
        eyeForward: 0.08,
        baseFov: 76,
        speedFovBoost: 11,
        hoodLength: 1.48,
        hoodWidth: 1.72,
        hoodHeight: 0.72,
        hoodSlope: 0.14,
        fenderPeakHeight: 0.115,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: true,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: false,
        isElectric: electric,
        pillarRake: 0.88,
        roofHeight: 1.29,
        wheelLockMult: 1.85,
        suspension: {
          omegaN: 16.5,
          dampingRatio: 0.7,
          horizonLockRatio: 0.52,
          maxLateralGShift: 0.052,
          shiftKickStrength: 0.032,
          engineVibration: electric ? 0.0005 : 0.0036,
          maxApexYaw: 0.15,
        },
      };

    case 'hypercar':
      return {
        archetype,
        wheelStyle: 'hex-hypercar',
        clusterTheme: electric ? 'ev-futuristic' : 'hypercar-digital',
        ...flavor,
        driverX: -0.32,
        eyeHeight: 1.0,
        eyeForward: 0.08,
        baseFov: 75,
        speedFovBoost: 11,
        hoodLength: 1.46,
        hoodWidth: 1.78,
        hoodHeight: 0.74,
        hoodSlope: 0.13,
        fenderPeakHeight: 0.085,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: flavor.trimMaterial === 'brushed-aluminum',
        isElectric: electric,
        pillarRake: 0.82,
        roofHeight: 1.35,
        wheelLockMult: 2.2,
        suspension: {
          omegaN: 15.0,
          dampingRatio: 0.72,
          horizonLockRatio: 0.48,
          maxLateralGShift: 0.058,
          shiftKickStrength: electric ? 0.012 : 0.028,
          engineVibration: electric ? 0.0003 : 0.0028,
          maxApexYaw: 0.14,
        },
      };

    case 'track-gt':
      return {
        archetype,
        wheelStyle: 'gt-butterfly',
        clusterTheme: 'motec-race',
        trimMaterial: 'carbon',
        leatherHex: '#13161e',
        dashTopHex: '#0f1219',
        stitchHex: spec.defaultAccentHex,
        dialAccentHex: '#ef4444',
        driverX: -0.34,
        eyeHeight: 1.05,
        eyeForward: 0.06,
        baseFov: 74,
        speedFovBoost: 10,
        hoodLength: 1.48,
        hoodWidth: 1.76,
        hoodHeight: 0.78,
        hoodSlope: 0.11,
        fenderPeakHeight: 0.078,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: true,
        hasWindowNet: true,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: false,
        isElectric: false,
        pillarRake: 0.74,
        roofHeight: 1.41,
        wheelLockMult: 2.0,
        suspension: {
          omegaN: 16.0,
          dampingRatio: 0.69,
          horizonLockRatio: 0.5,
          maxLateralGShift: 0.056,
          shiftKickStrength: 0.032,
          engineVibration: 0.0034,
          maxApexYaw: 0.145,
        },
      };

    case 'supercar':
      return {
        archetype,
        wheelStyle: 'flat-bottom-sport',
        clusterTheme: electric ? 'ev-futuristic' : 'supercar-tach',
        ...flavor,
        driverX: -0.34,
        eyeHeight: 1.05,
        eyeForward: 0.06,
        baseFov: 74,
        speedFovBoost: 10,
        hoodLength: 1.44,
        hoodWidth: 1.74,
        hoodHeight: 0.77,
        hoodSlope: 0.115,
        fenderPeakHeight: 0.072,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: spec.brand.toLowerCase().includes('porsche'),
        isElectric: electric,
        pillarRake: 0.76,
        roofHeight: 1.4,
        wheelLockMult: 2.35,
        suspension: {
          omegaN: 14.2,
          dampingRatio: 0.74,
          horizonLockRatio: 0.45,
          maxLateralGShift: 0.06,
          shiftKickStrength: 0.025,
          engineVibration: electric ? 0.0004 : 0.0026,
          maxApexYaw: 0.135,
        },
      };

    case 'grand-tourer':
      return {
        archetype,
        wheelStyle: 'flat-bottom-sport',
        clusterTheme: electric ? 'ev-futuristic' : 'gt-dual-analog',
        ...flavor,
        driverX: -0.35,
        eyeHeight: 1.1,
        eyeForward: 0.02,
        baseFov: 72,
        speedFovBoost: 9,
        hoodLength: 1.76,
        hoodWidth: 1.76,
        hoodHeight: 0.83,
        hoodSlope: 0.075,
        fenderPeakHeight: 0.056,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: true,
        isElectric: electric,
        pillarRake: 0.68,
        roofHeight: 1.46,
        wheelLockMult: 2.55,
        suspension: {
          omegaN: 11.8,
          dampingRatio: 0.82,
          horizonLockRatio: 0.38,
          maxLateralGShift: 0.064,
          shiftKickStrength: electric ? 0.01 : 0.018,
          engineVibration: electric ? 0.0002 : 0.0018,
          maxApexYaw: 0.12,
        },
      };

    case 'executive':
      return {
        archetype,
        wheelStyle: 'classic-luxury',
        clusterTheme: electric ? 'ev-futuristic' : 'luxury-chronometer',
        ...flavor,
        driverX: -0.37,
        eyeHeight: 1.19,
        eyeForward: 0.0,
        baseFov: 70,
        speedFovBoost: 7.5,
        hoodLength: 1.92,
        hoodWidth: 1.82,
        hoodHeight: 0.96,
        hoodSlope: 0.028,
        fenderPeakHeight: 0.032,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: /(rolls-royce|maybach|bentley)/.test(nameLower),
        hasHoodLouvers: false,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: true,
        isElectric: electric,
        pillarRake: 0.58,
        roofHeight: 1.56,
        wheelLockMult: 2.75,
        suspension: {
          omegaN: 8.8,
          dampingRatio: 0.92,
          horizonLockRatio: 0.3,
          maxLateralGShift: 0.068,
          shiftKickStrength: 0.009,
          engineVibration: electric ? 0.0001 : 0.0008,
          maxApexYaw: 0.1,
        },
      };

    case 'super-suv':
      return {
        archetype,
        wheelStyle: 'suv-chunky',
        clusterTheme: electric ? 'ev-futuristic' : 'suv-widescreen',
        ...flavor,
        driverX: -0.39,
        eyeHeight: isBoxySuv ? 1.4 : 1.34,
        eyeForward: 0.02,
        baseFov: 72,
        speedFovBoost: 8,
        hoodLength: isBoxySuv ? 1.66 : 1.62,
        hoodWidth: 1.92,
        hoodHeight: isBoxySuv ? 1.12 : 1.04,
        hoodSlope: isBoxySuv ? 0.02 : 0.06,
        fenderPeakHeight: isBoxySuv ? 0.036 : 0.048,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: nameLower.includes('cullinan'),
        hasHoodLouvers: !isBoxySuv,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: /(bentayga|cullinan|cayenne|dbx)/.test(nameLower),
        isElectric: electric,
        pillarRake: isBoxySuv ? 0.36 : 0.54,
        roofHeight: isBoxySuv ? 1.78 : 1.7,
        wheelLockMult: 2.7,
        suspension: {
          omegaN: 9.8,
          dampingRatio: 0.86,
          horizonLockRatio: 0.34,
          maxLateralGShift: 0.075,
          shiftKickStrength: electric ? 0.01 : 0.015,
          engineVibration: electric ? 0.0002 : 0.0014,
          maxApexYaw: 0.11,
        },
      };

    case 'roadster':
      return {
        archetype,
        wheelStyle: 'flat-bottom-sport',
        clusterTheme: 'gt-dual-analog',
        ...flavor,
        driverX: -0.34,
        eyeHeight: isBarchetta ? 1.04 : 1.07,
        eyeForward: 0.05,
        baseFov: 76,
        speedFovBoost: 11,
        hoodLength: 1.56,
        hoodWidth: 1.74,
        hoodHeight: 0.79,
        hoodSlope: 0.095,
        fenderPeakHeight: 0.07,
        openTop: true,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: false,
        hasWindowNet: false,
        hasPillarGauges: false,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: !isBarchetta,
        hasRearViewMirror: !isBarchetta,
        hasCenterClock: true,
        isElectric: false,
        pillarRake: isBarchetta ? 0.96 : 0.74,
        roofHeight: isBarchetta ? 1.08 : 1.38,
        wheelLockMult: 2.4,
        suspension: {
          omegaN: 13.6,
          dampingRatio: 0.75,
          horizonLockRatio: 0.44,
          maxLateralGShift: 0.06,
          shiftKickStrength: 0.024,
          engineVibration: 0.0026,
          maxApexYaw: 0.135,
        },
      };

    case 'widebody':
      return {
        archetype,
        wheelStyle: 'deep-dish-drift',
        clusterTheme: 'tuner-boost',
        ...flavor,
        driverX: -0.34,
        eyeHeight: 1.08,
        eyeForward: 0.05,
        baseFov: 75,
        speedFovBoost: 11,
        hoodLength: 1.54,
        hoodWidth: 1.92,
        hoodHeight: 0.81,
        hoodSlope: 0.09,
        fenderPeakHeight: 0.092,
        openTop: false,
        hasHalo: false,
        hasExposedFrontWheels: false,
        hasRollCage: true,
        hasWindowNet: false,
        hasPillarGauges: true,
        hasHoodOrnament: false,
        hasHoodLouvers: true,
        hasWindshieldGlare: true,
        hasRearViewMirror: true,
        hasCenterClock: false,
        isElectric: false,
        pillarRake: 0.7,
        roofHeight: 1.44,
        wheelLockMult: 2.65,
        suspension: {
          omegaN: 15.2,
          dampingRatio: 0.68,
          horizonLockRatio: 0.48,
          maxLateralGShift: 0.068,
          shiftKickStrength: 0.03,
          engineVibration: 0.0032,
          maxApexYaw: 0.16,
        },
      };
  }
}
