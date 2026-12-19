import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
  yOffset: number;
  primaryPaintMat: string;
  accentPaintMat?: string;
  exhaustOffsets: [THREE.Vector3, THREE.Vector3];
  rearWheelOffsets: [THREE.Vector3, THREE.Vector3];
}

const CAR_SPECS: Record<CarModelKey, CarModelSpec> = {
  'ferrari-458': {
    url: '/assets/models/cars/ferrari-458.glb',
    facesPositiveZ: false,
    scale: 1.04,
    yOffset: 0.0,
    primaryPaintMat: 'body_color',
    exhaustOffsets: [new THREE.Vector3(-0.14, 0.34, 2.42), new THREE.Vector3(0.14, 0.34, 2.42)],
    rearWheelOffsets: [new THREE.Vector3(-0.88, 0.08, 1.54), new THREE.Vector3(0.88, 0.08, 1.54)],
  },
  'gt-race-supercar': {
    url: '/assets/models/cars/gt-race-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_race_white',
    accentPaintMat: 'paint_race_blue',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.32, 2.38), new THREE.Vector3(0.46, 0.32, 2.38)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'wedge-supercar': {
    url: '/assets/models/cars/wedge-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_silver',
    exhaustOffsets: [new THREE.Vector3(-0.36, 0.40, 2.28), new THREE.Vector3(0.36, 0.40, 2.28)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'electric-hypercar': {
    url: '/assets/models/cars/electric-hypercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_arctic',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.34, 2.26), new THREE.Vector3(0.42, 0.34, 2.26)],
    rearWheelOffsets: [new THREE.Vector3(-0.86, 0.08, 1.34), new THREE.Vector3(0.86, 0.08, 1.34)],
  },
  'v12-grand-tourer': {
    url: '/assets/models/cars/v12-grand-tourer.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_midnight',
    exhaustOffsets: [new THREE.Vector3(-0.48, 0.30, 2.36), new THREE.Vector3(0.48, 0.30, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'front-engine-track-supercar': {
    url: '/assets/models/cars/front-engine-track-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_acid',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.32, 2.38), new THREE.Vector3(0.46, 0.32, 2.38)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'american-v8-supercar': {
    url: '/assets/models/cars/american-v8-supercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_graphite',
    accentPaintMat: 'paint_stripe_yellow',
    exhaustOffsets: [new THREE.Vector3(-0.44, 0.32, 2.36), new THREE.Vector3(0.44, 0.32, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.34), new THREE.Vector3(0.82, 0.08, 1.34)],
  },
  'electric-super-gt': {
    url: '/assets/models/cars/electric-super-gt.glb',
    facesPositiveZ: true,
    scale: 0.98,
    yOffset: 0.0,
    primaryPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.30, 2.40), new THREE.Vector3(0.46, 0.30, 2.40)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.44), new THREE.Vector3(0.82, 0.08, 1.44)],
  },
  'four-door-super-saloon': {
    url: '/assets/models/cars/four-door-super-saloon.glb',
    facesPositiveZ: true,
    scale: 0.98,
    yOffset: 0.0,
    primaryPaintMat: 'paint_grey',
    accentPaintMat: 'paint_copper',
    exhaustOffsets: [new THREE.Vector3(-0.52, 0.30, 2.42), new THREE.Vector3(0.52, 0.30, 2.42)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.42), new THREE.Vector3(0.82, 0.08, 1.42)],
  },
  'super-suv': {
    url: '/assets/models/cars/super-suv.glb',
    facesPositiveZ: true,
    scale: 0.96,
    yOffset: 0.0,
    primaryPaintMat: 'paint_ruby',
    accentPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.54, 0.34, 2.36), new THREE.Vector3(0.54, 0.34, 2.36)],
    rearWheelOffsets: [new THREE.Vector3(-0.84, 0.08, 1.44), new THREE.Vector3(0.84, 0.08, 1.44)],
  },
  hypercar: {
    url: '/assets/models/cars/hypercar.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_lava',
    exhaustOffsets: [new THREE.Vector3(-0.34, 0.38, 2.30), new THREE.Vector3(0.34, 0.38, 2.30)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.34), new THREE.Vector3(0.85, 0.08, 1.34)],
  },
  'targa-sports-car': {
    url: '/assets/models/cars/targa-sports-car.glb',
    facesPositiveZ: true,
    scale: 1.02,
    yOffset: 0.0,
    primaryPaintMat: 'paint_silver',
    accentPaintMat: 'paint_black',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.30, 2.24), new THREE.Vector3(0.42, 0.30, 2.24)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.24), new THREE.Vector3(0.82, 0.08, 1.24)],
  },
  'track-day-coupe': {
    url: '/assets/models/cars/track-day-coupe.glb',
    facesPositiveZ: true,
    scale: 1.0,
    yOffset: 0.0,
    primaryPaintMat: 'paint_track_white',
    accentPaintMat: 'paint_track_orange',
    exhaustOffsets: [new THREE.Vector3(-0.42, 0.32, 2.32), new THREE.Vector3(0.42, 0.32, 2.32)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.34), new THREE.Vector3(0.85, 0.08, 1.34)],
  },
  'widebody-drift-coupe': {
    url: '/assets/models/cars/widebody-drift-coupe.glb',
    facesPositiveZ: true,
    scale: 1.02,
    yOffset: 0.0,
    primaryPaintMat: 'paint_drift_purple',
    exhaustOffsets: [new THREE.Vector3(-0.46, 0.30, 2.26), new THREE.Vector3(0.46, 0.30, 2.26)],
    rearWheelOffsets: [new THREE.Vector3(-0.85, 0.08, 1.24), new THREE.Vector3(0.85, 0.08, 1.24)],
  },
  'luxury-limousine': {
    url: '/assets/models/cars/luxury-limousine.glb',
    facesPositiveZ: true,
    scale: 0.92,
    yOffset: 0.0,
    primaryPaintMat: 'paint_maroon',
    accentPaintMat: 'paint_champagne',
    exhaustOffsets: [new THREE.Vector3(-0.54, 0.32, 2.52), new THREE.Vector3(0.54, 0.32, 2.52)],
    rearWheelOffsets: [new THREE.Vector3(-0.80, 0.08, 1.58), new THREE.Vector3(0.80, 0.08, 1.58)],
  },
  'rear-engine-sports-coupe': {
    url: '/assets/models/cars/rear-engine-sports-coupe.glb',
    facesPositiveZ: true,
    scale: 1.02,
    yOffset: 0.0,
    primaryPaintMat: 'paint_green',
    exhaustOffsets: [new THREE.Vector3(-0.40, 0.30, 2.24), new THREE.Vector3(0.40, 0.30, 2.24)],
    rearWheelOffsets: [new THREE.Vector3(-0.81, 0.08, 1.24), new THREE.Vector3(0.81, 0.08, 1.24)],
  },
  'endurance-prototype': {
    url: '/assets/models/cars/endurance-prototype.glb',
    facesPositiveZ: true,
    scale: 1.02,
    yOffset: 0.0,
    primaryPaintMat: 'paint_blue',
    accentPaintMat: 'paint_white',
    exhaustOffsets: [new THREE.Vector3(-0.28, 0.36, 2.40), new THREE.Vector3(0.28, 0.36, 2.40)],
    rearWheelOffsets: [new THREE.Vector3(-0.82, 0.08, 1.48), new THREE.Vector3(0.82, 0.08, 1.48)],
  },
  'formula-racer': {
    url: '/assets/models/cars/formula-racer.glb',
    facesPositiveZ: true,
    scale: 0.98,
    yOffset: 0.0,
    primaryPaintMat: 'paint_red',
    accentPaintMat: 'paint_white',
    exhaustOffsets: [new THREE.Vector3(-0.10, 0.38, 2.46), new THREE.Vector3(0.10, 0.38, 2.46)],
    rearWheelOffsets: [new THREE.Vector3(-0.78, 0.08, 1.80), new THREE.Vector3(0.78, 0.08, 1.80)],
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
  paintMaterials: THREE.MeshPhysicalMaterial[];
  accentMaterials: THREE.MeshPhysicalMaterial[];
  brakeLightMaterials: THREE.MeshStandardMaterial[];
  headlightMaterials: THREE.MeshStandardMaterial[];
  exhaustOffsets: [THREE.Vector3, THREE.Vector3];
  rearWheelOffsets: [THREE.Vector3, THREE.Vector3];
}

let sharedLoader: GLTFLoader | null = null;
const templatePromises = new Map<CarModelKey, Promise<THREE.Group>>();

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
  const promise = loader.loadAsync(spec.url).then((gltf) => {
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
} {
  switch (finish) {
    case 'matte':
      return { metalness: 0.22, roughness: 0.56, clearcoat: 0.08, clearcoatRoughness: 0.55 };
    case 'satin':
      return { metalness: 0.58, roughness: 0.34, clearcoat: 0.45, clearcoatRoughness: 0.28 };
    case 'pearl':
      return { metalness: 0.46, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04 };
    case 'gloss':
      return { metalness: 0.32, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05 };
    case 'metallic':
    default:
      return { metalness: 0.64, roughness: 0.21, clearcoat: 1.0, clearcoatRoughness: 0.06 };
  }
}

function getRimFinishStyle(rimFinish: RimFinish): {
  hex: number;
  metalness: number;
  roughness: number;
} {
  switch (rimFinish) {
    case 'gold':
      return { hex: 0xc8a452, metalness: 0.88, roughness: 0.22 };
    case 'bronze':
      return { hex: 0x8f6b49, metalness: 0.82, roughness: 0.28 };
    case 'gunmetal':
      return { hex: 0x5c6470, metalness: 0.86, roughness: 0.26 };
    case 'black':
      return { hex: 0x1c2026, metalness: 0.72, roughness: 0.30 };
    case 'silver':
    default:
      return { hex: 0xcfd6e0, metalness: 0.88, roughness: 0.22 };
  }
}

function isBrakeLightMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n === 'taillight_glass' ||
    n === 'led_red' ||
    n === 'lens_red' ||
    n === 'lamp_reddark'
  );
}

function isHeadlightMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return n === 'projector_glass' || n === 'projector' || n === 'led';
}

function isGlassMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return n === 'glass_gray' || n === 'glass';
}

function isRimMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n === 'metal_gray' ||
    n === 'metal_chrome' ||
    n === 'alloy' ||
    n === 'alloy_dark' ||
    n === 'alloy_gun' ||
    n === 'alloy_bronze' ||
    n === 'rim_black'
  );
}

export async function instantiateGlbCar(params: {
  modelKey: CarModelKey;
  color: string;
  accent: string;
  finish?: PaintFinish;
  rimFinish?: RimFinish;
  isPlayer: boolean;
  maxAnisotropy?: number;
}): Promise<LoadedGlbCarInstance> {
  const spec = CAR_SPECS[params.modelKey];
  const template = await loadCarTemplate(params.modelKey);
  const cloned = template.clone(true);

  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const accentMaterials: THREE.MeshPhysicalMaterial[] = [];
  const brakeLightMaterials: THREE.MeshStandardMaterial[] = [];
  const headlightMaterials: THREE.MeshStandardMaterial[] = [];
  const clonedMatCache = new Map<THREE.Material, THREE.Material>();

  const primaryColor = new THREE.Color(params.color);
  const accentColor = new THREE.Color(params.accent);
  const paintProps = getPaintMaterialParams(params.finish ?? 'metallic');
  const rimStyle = getRimFinishStyle(params.rimFinish ?? 'silver');
  const aniso = Math.min(params.maxAnisotropy ?? 4, 8);

  const convertMaterial = (orig: THREE.Material): THREE.Material => {
    const existing = clonedMatCache.get(orig);
    if (existing) return existing;

    const matName = orig.name || '';
    const lower = matName.toLowerCase();
    let next: THREE.Material;

    if (lower === spec.primaryPaintMat) {
      const phys = new THREE.MeshPhysicalMaterial({
        color: primaryColor.clone(),
        metalness: paintProps.metalness,
        roughness: paintProps.roughness,
        clearcoat: paintProps.clearcoat,
        clearcoatRoughness: paintProps.clearcoatRoughness,
        envMapIntensity: 1.15,
        name: matName,
      });
      paintMaterials.push(phys);
      next = phys;
    } else if (spec.accentPaintMat && lower === spec.accentPaintMat) {
      const phys = new THREE.MeshPhysicalMaterial({
        color: accentColor.clone(),
        metalness: 0.52,
        roughness: 0.24,
        clearcoat: 0.9,
        clearcoatRoughness: 0.09,
        envMapIntensity: 1.05,
        name: matName,
      });
      accentMaterials.push(phys);
      next = phys;
    } else if (isBrakeLightMaterial(matName)) {
      const std = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x520a0a),
        emissive: new THREE.Color(0xe61c1c),
        emissiveIntensity: 1.15,
        roughness: 0.16,
        metalness: 0.15,
        toneMapped: false,
        name: matName,
      });
      brakeLightMaterials.push(std);
      next = std;
    } else if (isHeadlightMaterial(matName)) {
      const std = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xf8fafc),
        emissive: new THREE.Color(0xfff4de),
        emissiveIntensity: 1.25,
        roughness: 0.12,
        metalness: 0.2,
        toneMapped: false,
        name: matName,
      });
      headlightMaterials.push(std);
      next = std;
    } else if (isGlassMaterial(matName)) {
      next = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(0x0c1422),
        metalness: 0.2,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.56,
        envMapIntensity: 1.3,
        depthWrite: false,
        name: matName,
      });
    } else if (isRimMaterial(matName)) {
      const dup = orig.clone();
      if (dup instanceof THREE.MeshStandardMaterial || dup instanceof THREE.MeshPhysicalMaterial) {
        dup.color.setHex(rimStyle.hex);
        dup.metalness = rimStyle.metalness;
        dup.roughness = rimStyle.roughness;
        dup.envMapIntensity = 1.22;
      }
      next = dup;
    } else {
      const dup = orig.clone();
      if (dup instanceof THREE.MeshStandardMaterial || dup instanceof THREE.MeshPhysicalMaterial) {
        dup.envMapIntensity = Math.min(dup.envMapIntensity || 1.0, 1.15);
        if (dup.emissiveIntensity > 0.45) {
          dup.emissiveIntensity = 0.45;
        }
        if (dup.map) {
          dup.map.anisotropy = aniso;
        }
      }
      next = dup;
    }

    clonedMatCache.set(orig, next);
    return next;
  };

  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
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
  bodyRoot.position.y = spec.yOffset;
  bodyRoot.scale.setScalar(spec.scale);
  if (spec.facesPositiveZ) {
    bodyRoot.rotation.y = Math.PI;
  }

  const wheelsRoot = new THREE.Group();
  wheelsRoot.position.y = spec.yOffset;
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
  };
}
