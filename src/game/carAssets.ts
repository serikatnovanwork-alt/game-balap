import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchValidatedGlb } from './stability/engine/assetSentinel';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import type { ProceduralTextures } from './textures';

export type CarModelKey =
  | 'ferrari-458'
  | 'gt-race-supercar'
  | 'wedge-supercar'
  | 'electric-hypercar'
  | 'v12-grand-tourer'
  | 'front-engine-track-supercar'
  | 'american-v8-supercar'
  | 'electric-super-gt'
  | 'four-door-super-saloon'
  | 'super-suv'
  | 'hypercar'
  | 'targa-sports-car'
  | 'track-day-coupe'
  | 'widebody-drift-coupe'
  | 'luxury-limousine'
  | 'rear-engine-sports-coupe'
  | 'endurance-prototype'
  | 'formula-racer';

export type PaintFinish = 'gloss' | 'metallic' | 'satin' | 'matte' | 'pearl';
export type RimFinish = 'silver' | 'gold' | 'gunmetal' | 'black' | 'bronze';

interface CarModelSpec {
  url: string;
  facesPositiveZ: boolean;
  scale: number;
  primaryPaintMat: string;
  accentPaintMat?: string;
  exhaustOffsets: [THREE.Vector3, THREE.Vector3];
  rearWheelOffsets: [THREE.Vector3, THREE.Vector3];
}

const ASPHALT_TOP_Y = 0.04;

const CAR_SPECS: Record<CarModelKey, CarModelSpec> = {
  'ferrari-458': {
    url: '/assets/models/cars/ferrari-458.glb',
    facesPositiveZ: false,
    scale: 1.04,
    primaryPaintMat: 'body_color',
    exhaustOffsets: [new THREE.Vector3(-0.12, 0.36, 2.42), new THREE.Vector3(0.12, 0.36, 2.42)],
    rearWheelOffsets: [new THREE.Vector3(-0.88, 0.08, 1.54), new THREE.Vector3(0.88, 0.08, 1.54)],
  },
  'gt-race-supercar': {
    url: '/assets/models/cars/gt-race-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_race_white',
    accentPaintMat: 'paint_race_blue',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.34, 2.38), new THREE.Vector3(0.46, 0.34, 2.38)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'wedge-supercar': {
    url: '/assets/models/cars/wedge-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_silver',
    exhaustOffsets: [new THREE.Vector3(-0.36, 0.42, 2.28), new THREE.Vector3(0.36, 0.42, 2.28)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'electric-hypercar': {
    url: '/assets/models/cars/electric-hypercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_arctic',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.36, 2.26), new THREE.Vector3(0.42, 0.36, 2.26)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'v12-grand-tourer': {
    url: '/assets/models/cars/v12-grand-tourer.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_midnight',
    exhaustOffsets: [new THREE.Vector3(-0.48, 0.32, 2.36), new THREE.Vector3(0.48, 0.32, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'front-engine-track-supercar': {
    url: '/assets/models/cars/front-engine-track-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_acid',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.34, 2.38), new THREE.Vector3(0.46, 0.34, 2.38)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'american-v8-supercar': {
    url: '/assets/models/cars/american-v8-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_graphite',
    accentPaintMat: 'paint_stripe_yellow',
    exhaustOffsets: [new THREE.Vector3(-0.44, 0.34, 2.36), new THREE.Vector3(0.44, 0.34, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'electric-super-gt': {
    url: '/assets/models/cars/electric-super-gt.glb',
    facesPositiveZ: true,
    scale: 0.98,
    primaryPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.32, 2.4), new THREE.Vector3(0.46, 0.32, 2.4)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.44), new THREE.Vector3(0.82, 0.08, 1.44)],
  },
  'four-door-super-saloon': {
    url: '/assets/models/cars/four-door-super-saloon.glb',
    facesPositiveZ: true,
    scale: 0.98,
    primaryPaintMat: 'paint_grey',
    accentPaintMat: 'paint_copper',
    exhaustOffsets: [new THREE.Vector3(-0.52, 0.32, 2.42), new THREE.Vector3(0.52, 0.32, 2.42)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.42), new THREE.Vector3(0.82, 0.08, 1.42)],
  },
  'super-suv': {
    url: '/assets/models/cars/super-suv.glb',
    facesPositiveZ: true,
    scale: 0.96,
    primaryPaintMat: 'paint_ruby',
    accentPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.54, 0.36, 2.36), new THREE.Vector3(0.54, 0.36, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.84, 0.08, 1.44), new THREE.Vector3(0.84, 0.08, 1.44)],
  },
  hypercar: {
    url: '/assets/models/cars/hypercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_lava',
    exhaustOffsets: [new THREE.Vector3(-0.34, 0.4, 2.3), new THREE.Vector3(0.34, 0.4, 2.3)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.34), new THREE.Vector3(0.85, 0.08, 1.34)],
  },
  'targa-sports-car': {
    url: '/assets/models/cars/targa-sports-car.glb',
    facesPositiveZ: true,
    scale: 1.02,
    primaryPaintMat: 'paint_silver',
    accentPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.32, 2.24), new THREE.Vector3(0.42, 0.32, 2.24)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.24), new THREE.Vector3(0.82, 0.08, 1.24)],
  },
  'track-day-coupe': {
    url: '/assets/models/cars/track-day-coupe.glb',
    facesPositiveZ: true,
    scale: 1.0,
    primaryPaintMat: 'paint_track_white',
    accentPaintMat: 'paint_track_orange',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.34, 2.32), new THREE.Vector3(0.42, 0.34, 2.32)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.34), new THREE.Vector3(0.85, 0.08, 1.34)],
  },
  'widebody-drift-coupe': {
    url: '/assets/models/cars/widebody-drift-coupe.glb',
    facesPositiveZ: true,
    scale: 1.02,
    primaryPaintMat: 'paint_drift_purple',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.32, 2.26), new THREE.Vector3(0.46, 0.32, 2.26)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.24), new THREE.Vector3(0.85, 0.08, 1.24)],
  },
  'luxury-limousine': {
    url: '/assets/models/cars/luxury-limousine.glb',
    facesPositiveZ: true,
    scale: 0.92,
    primaryPaintMat: 'paint_maroon',
    accentPaintMat: 'paint_champagne',
    exhaustOffsets: [new THREE.Vector3(-0.54, 0.34, 2.52), new THREE.Vector3(0.54, 0.34, 2.52)],
    rearWheelOffsets: [new THREE.Vector3(-0.8, 0.08, 1.58), new THREE.Vector3(0.8, 0.08, 1.58)],
  },
  'rear-engine-sports-coupe': {
    url: '/assets/models/cars/rear-engine-sports-coupe.glb',
    facesPositiveZ: true,
    scale: 1.02,
    primaryPaintMat: 'paint_green',
    exhaustOffsets: [new THREE.Vector3(-0.4, 0.32, 2.24), new THREE.Vector3(0.4, 0.32, 2.24)],
    rearWheelOffsets: [new THREE.Vector3(-0.81, 0.08, 1.24), new THREE.Vector3(0.81, 0.08, 1.24)],
  },
  'endurance-prototype': {
    url: '/assets/models/cars/endurance-prototype.glb',
    facesPositiveZ: true,
    scale: 1.02,
    primaryPaintMat: 'paint_blue',
    accentPaintMat: 'paint_white',
    exhaustOffsets: [new THREE.Vector3(-0.28, 0.38, 2.4), new THREE.Vector3(0.28, 0.38, 2.4)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.48), new THREE.Vector3(0.82, 0.08, 1.48)],
  },
  'formula-racer': {
    url: '/assets/models/cars/formula-racer.glb',
    facesPositiveZ: true,
    scale: 0.98,
    primaryPaintMat: 'paint_red',
    accentPaintMat: 'paint_white',
    exhaustOffsets: [new THREE.Vector3(-0.08, 0.4, 2.46), new THREE.Vector3(0.08, 0.4, 2.46)],
    rearWheelOffsets: [new THREE.Vector3(-0.78, 0.08, 1.8), new THREE.Vector3(0.78, 0.08, 1.8)],
  },
};

export interface LoadedGlbCarInstance {
  bodyRoot: THREE.Group;
  wheelsRoot: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheelsSpin: THREE.Group[];
  steeringWheel: THREE.Object3D | null;
  steeringWheelBaseQuat: THREE.Quaternion | null;
  steeringSpinAxis: 'z' | 'y';
  paintMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  brakeLightMaterials: THREE.MeshStandardMaterial[];
  headlightMaterials: THREE.MeshStandardMaterial[];
  exhaustOffsets: [THREE.Vector3, THREE.Vector3];
  rearWheelOffsets: [THREE.Vector3, THREE.Vector3];
  footprintWidth: number;
  footprintLength: number;
}

let sharedLoader: GLTFLoader | null = null;
const templatePromises = new Map<CarModelKey, Promise<THREE.Group>>();
let sharedCarShadowHullGeo: THREE.BufferGeometry | null = null;

/**
 * Shared 24-triangle unit Shadow Proxy Hull (sculpted lower chassis + cabin greenhouse).
 * Casts an accurate crisp car shadow into the directional shadow map at 0.01% of the
 * vertex cost of rendering a 110k–358k-triangle GLB car mesh into the shadow pass!
 */
function getSharedCarShadowHullGeo(): THREE.BufferGeometry {
  if (sharedCarShadowHullGeo) return sharedCarShadowHullGeo;
  const lower = new THREE.BoxGeometry(0.92, 0.44, 0.96).toNonIndexed();
  lower.translate(0, 0.34, 0);
  const cabin = new THREE.BoxGeometry(0.76, 0.42, 0.52).toNonIndexed();
  cabin.translate(0, 0.72, 0.04);
  sharedCarShadowHullGeo = BufferGeometryUtils.mergeGeometries([lower, cabin], false)!;
  lower.dispose();
  cabin.dispose();
  return sharedCarShadowHullGeo;
}

const RIVAL_INTERIOR_MAT_REGEX = /^(seat|carpet|headliner|interior|screens?|dash|pedal|steering|belt|trim_int|floor_mat)/i;

function getCarLoader(): GLTFLoader {
  if (!sharedLoader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/assets/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    sharedLoader = loader;
  }
  return sharedLoader;
}

function loadCarTemplate(key: CarModelKey): Promise<THREE.Group> {
  const cached = templatePromises.get(key);
  if (cached) return cached;

  const spec = CAR_SPECS[key];
  const loader = getCarLoader();
  // Pipeline ter-diagnosis (stability/): byte mentah → validasi wadah glTF → parse.
  // Byte tergadai (race I/O / unduhan putus) DITOLAK dengan jelas, bukan di-parse
  // menjadi mesh sampah yang bisa menyembunyikan mobil.
  const promise = fetchValidatedGlb(spec.url)
    .then((buf) => loader.parseAsync(buf, ''))
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      return gltf.scene;
    });
  templatePromises.set(key, promise);
  return promise;
}

function getPaintMaterialParams(finish: PaintFinish): {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
  ior: number;
} {
  switch (finish) {
    case 'matte':
      return { metalness: 0.24, roughness: 0.56, clearcoat: 0.06, clearcoatRoughness: 0.55, iridescence: 0, ior: 1.45 };
    case 'satin':
      return { metalness: 0.6, roughness: 0.32, clearcoat: 0.52, clearcoatRoughness: 0.24, iridescence: 0, ior: 1.5 };
    case 'pearl':
      return { metalness: 0.48, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.035, iridescence: 0.34, ior: 1.54 };
    case 'gloss':
      return { metalness: 0.34, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04, iridescence: 0, ior: 1.52 };
    case 'metallic':
    default:
      return { metalness: 0.68, roughness: 0.19, clearcoat: 1.0, clearcoatRoughness: 0.045, iridescence: 0.08, ior: 1.52 };
  }
}

function getRimFinishStyle(rimFinish: RimFinish): {
  hex: number;
  metalness: number;
  roughness: number;
} {
  switch (rimFinish) {
    case 'gold':
      return { hex: 0xcfa954, metalness: 0.92, roughness: 0.2 };
    case 'bronze':
      return { hex: 0x9c724d, metalness: 0.88, roughness: 0.24 };
    case 'gunmetal':
      return { hex: 0x626c7a, metalness: 0.9, roughness: 0.22 };
    case 'black':
      return { hex: 0x222730, metalness: 0.78, roughness: 0.26 };
    case 'silver':
    default:
      return { hex: 0xd8dfe8, metalness: 0.92, roughness: 0.18 };
  }
}

function isBrakeLightMaterial(lower: string): boolean {
  return (
    lower === 'taillight_glass' ||
    lower === 'led_red' ||
    lower === 'lens_red' ||
    lower === 'lens_smoke' ||
    lower === 'lamp_reddark' ||
    lower === 'lamp_red'
  );
}

function isHeadlightMaterial(lower: string): boolean {
  return (
    lower === 'projector_glass' ||
    lower === 'projector' ||
    lower === 'led' ||
    lower === 'lamp' ||
    lower === 'reflector'
  );
}

function isAmberLampMaterial(lower: string): boolean {
  return lower === 'lamp_amber' || lower === 'turn_signal_led';
}

function isGlassMaterial(lower: string): boolean {
  return lower === 'glass_gray' || lower === 'glass' || lower === 'glass_dark';
}

function isRimMaterial(lower: string): boolean {
  return (
    lower === 'metal_gray' ||
    lower === 'metal_chrome' ||
    lower === 'alloy' ||
    lower === 'alloy_dark' ||
    lower === 'alloy_black' ||
    lower === 'alloy_gun' ||
    lower === 'alloy_bronze' ||
    lower === 'rim_black'
  );
}

function isCarbonMaterial(lower: string): boolean {
  return lower === 'carbon' || lower === 'carbon_fiber';
}

function isTireMaterial(lower: string): boolean {
  return (
    lower === 'tyre' ||
    lower === 'tires' ||
    lower === 'tread_sport' ||
    lower === 'tread_car' ||
    lower === 'sidewall'
  );
}

function isBrakeDiscMaterial(lower: string): boolean {
  return lower === 'disc' || lower === 'carbon_disc' || lower === 'disc_hat';
}

function isCaliperMaterial(lower: string): boolean {
  return lower.startsWith('caliper');
}

function isChromeTrimMaterial(lower: string): boolean {
  return lower === 'chrome' || lower === 'alu' || lower === 'steel' || lower === 'mesh_chrome' || lower === 'bolt';
}

export async function instantiateGlbCar(params: {
  modelKey: CarModelKey;
  color: string;
  accent: string;
  finish?: PaintFinish;
  rimFinish?: RimFinish;
  isPlayer: boolean;
  maxAnisotropy?: number;
  textures?: ProceduralTextures;
}): Promise<LoadedGlbCarInstance> {
  const spec = CAR_SPECS[params.modelKey];
  const template = await loadCarTemplate(params.modelKey);
  const cloned = template.clone(true);

  const paintMaterials: THREE.MeshStandardMaterial[] = [];
  const accentMaterials: THREE.MeshStandardMaterial[] = [];
  const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
  const headlightMaterials: THREE.MeshStandardMaterial[] = [];
  const clonedMatCache = new Map<THREE.Material, THREE.Material>();

  const primaryColor = new THREE.Color(params.color);
  const accentColor = new THREE.Color(params.accent);
  const paintProps = getPaintMaterialParams(params.finish ?? 'metallic');
  const rimStyle = getRimFinishStyle(params.rimFinish ?? 'silver');
  const aniso = Math.min(params.maxAnisotropy ?? 4, 4);
  const tex = params.textures;

  const convertMaterial = (orig: THREE.Material): THREE.Material => {
    const existing = clonedMatCache.get(orig);
    if (existing) return existing;

    const matName = orig.name || '';
    const lower = matName.toLowerCase();
    let next: THREE.Material;

    if (lower === spec.primaryPaintMat) {
      const paintMat = params.isPlayer
        ? new THREE.MeshPhysicalMaterial({
            color: primaryColor.clone(),
            metalness: paintProps.metalness,
            roughness: paintProps.roughness,
            clearcoat: paintProps.clearcoat,
            clearcoatRoughness: paintProps.clearcoatRoughness,
            iridescence: paintProps.iridescence,
            iridescenceIOR: 1.35,
            ior: paintProps.ior,
            envMapIntensity: 1.25,
            name: matName,
          })
        : new THREE.MeshStandardMaterial({
            color: primaryColor.clone(),
            metalness: Math.min(0.75, paintProps.metalness + 0.08),
            roughness: Math.max(0.14, paintProps.roughness),
            envMapIntensity: 1.2,
            name: matName,
          });
      paintMaterials.push(paintMat);
      next = paintMat;
    } else if (spec.accentPaintMat && lower === spec.accentPaintMat) {
      const accMat = params.isPlayer
        ? new THREE.MeshPhysicalMaterial({
            color: accentColor.clone(),
            metalness: 0.56,
            roughness: 0.22,
            clearcoat: 0.95,
            clearcoatRoughness: 0.07,
            envMapIntensity: 1.15,
            name: matName,
          })
        : new THREE.MeshStandardMaterial({
            color: accentColor.clone(),
            metalness: 0.6,
            roughness: 0.2,
            envMapIntensity: 1.1,
            name: matName,
          });
      accentMaterials.push(accMat);
      next = accMat;
    } else if (isBrakeLightMaterial(lower)) {
      const std = new THREE.MeshStandardMaterial({
        color: new THREE.Color(lower === 'lens_smoke' ? 0x2d090b : 0x5c0a0a),
        emissive: new THREE.Color(0xef1e1e),
        emissiveIntensity: 1.15,
        roughness: 0.14,
        metalness: 0.18,
        toneMapped: false,
        name: matName,
      });
      brakeLightMaterials.push(std);
      next = std;
    } else if (isHeadlightMaterial(lower)) {
      const isReflector = lower === 'reflector';
      const std = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xf8fafc),
        emissive: new THREE.Color(0xfff5e0),
        emissiveIntensity: isReflector ? 0.65 : 1.35,
        roughness: 0.1,
        metalness: isReflector ? 0.85 : 0.18,
        toneMapped: false,
        name: matName,
      });
      if (!isReflector) headlightMaterials.push(std);
      next = std;
    } else if (isAmberLampMaterial(lower)) {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xf59e0b),
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.15,
        name: matName,
      });
    } else if (lower === 'lens') {
      // Crystal-clear outer headlight cover glass
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xeef6ff),
        metalness: 0.14,
        roughness: 0.06,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        envMapIntensity: 1.35,
        name: matName,
      });
    } else if (isGlassMaterial(lower)) {
      const isDarkTint = lower === 'glass_dark';
      next = params.isPlayer
        ? new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(isDarkTint ? 0x060b14 : 0x0d1726),
            metalness: 0.18,
            roughness: 0.07,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            transparent: true,
            opacity: isDarkTint ? 0.72 : 0.56,
            envMapIntensity: 1.45,
            depthWrite: false,
            name: matName,
          })
        : new THREE.MeshStandardMaterial({
            color: new THREE.Color(isDarkTint ? 0x060b14 : 0x0d1726),
            metalness: 0.28,
            roughness: 0.08,
            transparent: true,
            opacity: isDarkTint ? 0.78 : 0.64,
            envMapIntensity: 1.35,
            depthWrite: false,
            name: matName,
          });
    } else if (lower === 'mirror') {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xe2e8f0),
        metalness: 0.96,
        roughness: 0.07,
        envMapIntensity: 1.55,
        name: matName,
      });
    } else if (isCarbonMaterial(lower)) {
      next = new THREE.MeshStandardMaterial({
        map: tex?.carbonMap ?? null,
        bumpMap: params.isPlayer ? (tex?.carbonBump ?? null) : null,
        bumpScale: 0.02,
        color: new THREE.Color(tex?.carbonMap ? 0xd8dee6 : 0x1b2028),
        metalness: 0.42,
        roughness: 0.24,
        envMapIntensity: 1.05,
        name: matName,
      });
    } else if (lower === 'mesh_hex') {
      next = new THREE.MeshStandardMaterial({
        map: tex?.honeycombMap ?? null,
        color: new THREE.Color(tex?.honeycombMap ? 0xd0d6e0 : 0x14181f),
        roughness: 0.64,
        metalness: 0.35,
        envMapIntensity: 0.7,
        name: matName,
      });
    } else if (lower === 'exhaust') {
      next = new THREE.MeshStandardMaterial({
        map: tex?.titaniumMap ?? null,
        color: new THREE.Color(tex?.titaniumMap ? 0xffffff : 0xb8c2cf),
        metalness: 0.94,
        roughness: 0.18,
        envMapIntensity: 1.35,
        name: matName,
      });
    } else if (isRimMaterial(lower)) {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(rimStyle.hex),
        metalness: rimStyle.metalness,
        roughness: rimStyle.roughness,
        envMapIntensity: 1.32,
        name: matName,
      });
    } else if (isBrakeDiscMaterial(lower)) {
      const isCeramic = lower === 'carbon_disc';
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isCeramic ? 0x3b4048 : 0x9aa3b0),
        metalness: isCeramic ? 0.55 : 0.9,
        roughness: isCeramic ? 0.42 : 0.28,
        envMapIntensity: 1.15,
        name: matName,
      });
    } else if (isCaliperMaterial(lower)) {
      const calColor =
        lower.includes('yellow')
          ? 0xeab308
          : lower.includes('gold')
            ? 0xd4af37
            : lower.includes('blue')
              ? 0x0284c7
              : lower.includes('lime')
                ? 0x84cc16
                : lower.includes('grey')
                  ? 0x64748b
                  : 0xdc2626;
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(calColor),
        metalness: 0.38,
        roughness: 0.22,
        envMapIntensity: 1.0,
        name: matName,
      });
    } else if (isTireMaterial(lower)) {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(lower === 'sidewall' ? 0x16181d : 0x1a1d22),
        metalness: 0.02,
        roughness: 0.9,
        envMapIntensity: 0.32,
        name: matName,
      });
    } else if (lower === 'tyre_mark_yellow') {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xfacc15),
        metalness: 0.04,
        roughness: 0.72,
        envMapIntensity: 0.4,
        name: matName,
      });
    } else if (isChromeTrimMaterial(lower)) {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(lower === 'mesh_chrome' ? 0xcfd6df : 0xe5eaf0),
        metalness: 0.95,
        roughness: 0.14,
        envMapIntensity: 1.4,
        name: matName,
      });
    } else if (lower === 'piano') {
      next = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(0x0b0e14),
        metalness: 0.25,
        roughness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.2,
        name: matName,
      });
    } else if (lower === 'screens') {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x0c192c),
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.42,
        roughness: 0.2,
        name: matName,
      });
    } else if (lower === 'interior_light') {
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x282d36),
        metalness: 0.38,
        roughness: 0.44,
        envMapIntensity: 0.72,
        name: matName,
      });
    } else if (lower === 'plate') {
      next = new THREE.MeshStandardMaterial({
        map: tex?.plateMap ?? null,
        color: new THREE.Color(0xf1f5f9),
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex?.plateMap ?? null,
        emissiveIntensity: 0.18,
        roughness: 0.36,
        metalness: 0.25,
        name: matName,
      });
    } else if (lower.includes('dodgerblue') || lower.includes('wheel_well') || lower.includes('underbody')) {
      // Matte dark composite wheel-well liner & underbody tray (eliminates stray SketchUp placeholder blue on Ferrari 458)
      next = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x14171d),
        metalness: 0.06,
        roughness: 0.88,
        envMapIntensity: 0.3,
        name: matName,
      });
    } else if (lower === 'ferrari_yellow') {
      next = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(0xfacc15),
        metalness: 0.34,
        roughness: 0.2,
        clearcoat: 0.96,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.15,
        name: matName,
      });
    } else {
      const dup = orig.clone();
      if (dup instanceof THREE.MeshStandardMaterial || dup instanceof THREE.MeshPhysicalMaterial) {
        dup.roughness = Math.max(dup.roughness, 0.08);
        dup.envMapIntensity = Math.min(dup.envMapIntensity || 1.0, 1.05);
        if (dup.emissiveIntensity > 0.4) {
          dup.emissiveIntensity = 0.4;
        }
        if (dup.map) {
          dup.map.anisotropy = aniso;
        }
        // Keep interior leather/plastic/carpet realistically matte
        if (/seat|carpet|skin|headliner|plastic|seal|under|arch|gap|dark|trim|pad/i.test(lower)) {
          dup.roughness = Math.max(dup.roughness, 0.74);
          dup.metalness = Math.min(dup.metalness, 0.14);
          dup.envMapIntensity = Math.min(dup.envMapIntensity, 0.55);
        }
      }
      next = dup;
    }

    clonedMatCache.set(orig, next);
    return next;
  };

  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // High-poly GLB sub-meshes never cast into the shadow map directly — a 24-tri Shadow Proxy Hull casts crisp shadows instead!
      obj.castShadow = false;
      obj.receiveShadow = true;

      // On AI rival cars, hide unseen cabin-interior meshes (seats, carpets, screens) to save draw calls & vertex work
      if (!params.isPlayer) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.length > 0 && mats.every((m) => RIVAL_INTERIOR_MAT_REGEX.test(m?.name || ''))) {
          obj.visible = false;
          return;
        }
      }

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(convertMaterial);
      } else if (obj.material) {
        obj.material = convertMaterial(obj.material);
      }
    }
  });

  const findByNameCI = (rootObj: THREE.Object3D, target: string): THREE.Object3D | null => {
    let found: THREE.Object3D | null = null;
    const lower = target.toLowerCase();
    rootObj.traverse((child) => {
      if (!found && child.name.toLowerCase() === lower) {
        found = child;
      }
    });
    return found;
  };

  const wheelFlNode = findByNameCI(cloned, 'wheel_fl');
  const wheelFrNode = findByNameCI(cloned, 'wheel_fr');
  const wheelRlNode = findByNameCI(cloned, 'wheel_rl');
  const wheelRrNode = findByNameCI(cloned, 'wheel_rr');
  const steeringWheel = findByNameCI(cloned, 'steering_wheel');

  const bodyRoot = new THREE.Group();
  bodyRoot.scale.setScalar(spec.scale);
  if (spec.facesPositiveZ) {
    bodyRoot.rotation.y = Math.PI;
  }

  const wheelsRoot = new THREE.Group();
  wheelsRoot.scale.setScalar(spec.scale);

  const frontLeftPivot = new THREE.Group();
  const frontRightPivot = new THREE.Group();
  const rearLeftMount = new THREE.Group();
  const rearRightMount = new THREE.Group();
  const wheelsSpin: THREE.Group[] = [];

  const mountWheel = (wheelNode: THREE.Object3D | null, pivotGroup: THREE.Group) => {
    if (!wheelNode) return;
    cloned.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    wheelNode.getWorldPosition(pos);
    cloned.worldToLocal(pos);

    if (spec.facesPositiveZ) {
      pivotGroup.position.set(-pos.x, pos.y, -pos.z);
    } else {
      pivotGroup.position.copy(pos);
    }

    wheelNode.parent?.remove(wheelNode);
    wheelNode.position.set(0, 0, 0);

    const spinGroup = new THREE.Group();
    if (spec.facesPositiveZ) {
      const facingFix = new THREE.Group();
      facingFix.rotation.y = Math.PI;
      facingFix.add(wheelNode);
      spinGroup.add(facingFix);
    } else {
      spinGroup.add(wheelNode);
    }
    pivotGroup.add(spinGroup);
    wheelsRoot.add(pivotGroup);
    wheelsSpin.push(spinGroup);
  };

  mountWheel(wheelFlNode, frontLeftPivot);
  mountWheel(wheelFrNode, frontRightPivot);
  mountWheel(wheelRlNode, rearLeftMount);
  mountWheel(wheelRrNode, rearRightMount);

  bodyRoot.add(cloned);

  // Precision auto-grounding: measure exact tire & chassis bottom and place tires FLUSH on asphalt (y = 0.04)!
  const measureGroup = new THREE.Group();
  measureGroup.add(bodyRoot, wheelsRoot);
  measureGroup.updateMatrixWorld(true);
  const wheelBox = new THREE.Box3().setFromObject(wheelsRoot);
  const fullBox = new THREE.Box3().setFromObject(measureGroup);
  const bottomY = !wheelBox.isEmpty() ? wheelBox.min.y : fullBox.min.y;
  const groundLiftY = Number.isFinite(bottomY) ? ASPHALT_TOP_Y - bottomY : ASPHALT_TOP_Y;
  bodyRoot.position.y = groundLiftY;
  wheelsRoot.position.y = groundLiftY;
  measureGroup.remove(bodyRoot, wheelsRoot);

  const footprintWidth = fullBox.isEmpty() ? 2.1 : Math.max(1.8, fullBox.max.x - fullBox.min.x);
  const footprintLength = fullBox.isEmpty() ? 4.6 : Math.max(4.0, fullBox.max.z - fullBox.min.z);
  const bodyHeight = fullBox.isEmpty() ? 1.25 : Math.max(0.95, Math.min(1.85, fullBox.max.y - fullBox.min.y));

  // Mount invisible 24-triangle Shadow Proxy Hull directly on bodyRoot (world-scaled, casts crisp real-time shadow!)
  const shadowProxyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const shadowProxy = new THREE.Mesh(getSharedCarShadowHullGeo(), shadowProxyMat);
  shadowProxy.name = 'CarShadowProxyHull';
  shadowProxy.castShadow = true;
  shadowProxy.receiveShadow = false;
  shadowProxy.renderOrder = -10;
  // Counteract bodyRoot.scale so proxy matches exact world footprint dimensions
  const invScale = 1 / Math.max(0.01, spec.scale);
  shadowProxy.scale.set(footprintWidth * invScale, bodyHeight * invScale, footprintLength * invScale);
  shadowProxy.position.set(0, -groundLiftY * invScale + 0.04 * invScale, 0);
  bodyRoot.add(shadowProxy);

  const steeringWheelBaseQuat = steeringWheel ? steeringWheel.quaternion.clone() : null;
  const steeringSpinAxis: 'z' | 'y' = params.modelKey === 'ferrari-458' ? 'y' : 'z';

  return {
    bodyRoot,
    wheelsRoot,
    frontLeftPivot,
    frontRightPivot,
    wheelsSpin,
    steeringWheel,
    steeringWheelBaseQuat,
    steeringSpinAxis,
    paintMaterials,
    accentMaterials,
    brakeLightMaterials,
    headlightMaterials,
    exhaustOffsets: [spec.exhaustOffsets[0].clone(), spec.exhaustOffsets[1].clone()],
    rearWheelOffsets: [spec.rearWheelOffsets[0].clone(), spec.rearWheelOffsets[1].clone()],
    footprintWidth,
    footprintLength,
  };
}
