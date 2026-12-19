import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export interface SpectatorSystem {
  loadAndPopulate: (params: {
    grandstandWrappers: Array<{ wrapper: THREE.Group; density: number; seed: number }>;
    pitBlockWrappers: Array<{ wrapper: THREE.Group; index: number }>;
    tracksideGroup: THREE.Group;
  }) => Promise<void>;
  update: (dt: number, timeSec: number, excitement?: number) => void;
  dispose: () => void;
}

type CheerStyle = 'double_cheer' | 'flag_waver' | 'mexican_wave' | 'clap_cheer' | 'fist_pump';

interface SpectatorBones {
  hips: THREE.Object3D | null;
  chest: THREE.Object3D | null;
  head: THREE.Object3D | null;
  upperArmL: THREE.Object3D | null;
  lowerArmL: THREE.Object3D | null;
  handL: THREE.Object3D | null;
  upperArmR: THREE.Object3D | null;
  lowerArmR: THREE.Object3D | null;
  handR: THREE.Object3D | null;
}

interface CrowdMember {
  obj: THREE.Object3D;
  bones: SpectatorBones;
  style: CheerStyle;
  baseY: number;
  baseYaw: number;
  wavePos: number; // longitudinal coordinate along stand for Mexican Wave
  phase: number;
  speedMult: number;
  energy: number;
  flagCloth: THREE.Mesh | null;
}

interface CameraFlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phase: number;
  period: number;
}

interface LoadedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const SPEC_BASE = '/assets/models/spectators/';

const LOW_POLY_FILES = ['lp-man.glb', 'lp-old-man.glb', 'lp-shopkeeper.glb', 'lp-woman.glb'];
const HERO_FILES = ['man-in-hoodie.glb', 'man-in-shorts-and-cap.glb', 'woman-in-tracksuit.glb'];

const FAN_SHIRT_PALETTE = [
  0xdc2626, // Corsa Red
  0x2563eb, // Cobalt Blue
  0xf59e0b, // Apex Amber
  0x16a34a, // Racing Green
  0xf1f5f9, // Motorsport White
  0x1e293b, // Charcoal Teamwear
  0xe11d48, // Pit Crimson
  0x0284c7, // Sky Cyan
  0xf97316, // Papaya Orange
  0x7c3aed, // Track Purple
  0xeab308, // Championship Yellow
];

const FLAG_COLORS = [0xdc2626, 0x2563eb, 0xf59e0b, 0xf97316, 0x10b981, 0x38bdf8];

const IGNORE_TINT_REGEX = /skin|eye|hair|face|shoe|sole|sneaker|steel|strap/i;

function seededRand(seedObj: { v: number }): number {
  const x = Math.sin(seedObj.v++ * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function createCheckeredFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  const sq = 16;
  for (let y = 0; y < 48; y += sq) {
    for (let x = 0; x < 64; x += sq) {
      ctx.fillStyle = (x / sq + y / sq) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCameraFlashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(240,248,255,0.75)');
  g.addColorStop(0.65, 'rgba(200,230,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function extractSpectatorBones(root: THREE.Object3D): SpectatorBones {
  const bones: SpectatorBones = {
    hips: null,
    chest: null,
    head: null,
    upperArmL: null,
    lowerArmL: null,
    handL: null,
    upperArmR: null,
    lowerArmR: null,
    handR: null,
  };
  root.traverse((obj) => {
    switch (obj.name) {
      case 'Hips':
        bones.hips = obj;
        break;
      case 'Chest':
        bones.chest = obj;
        break;
      case 'Head':
        bones.head = obj;
        break;
      case 'UpperArm_L':
        bones.upperArmL = obj;
        break;
      case 'LowerArm_L':
        bones.lowerArmL = obj;
        break;
      case 'Hand_L':
        bones.handL = obj;
        break;
      case 'UpperArm_R':
        bones.upperArmR = obj;
        break;
      case 'LowerArm_R':
        bones.lowerArmR = obj;
        break;
      case 'Hand_R':
        bones.handR = obj;
        break;
    }
  });
  return bones;
}

/**
 * Clones a rigged GLTF character safely via SkeletonUtils, tunes materials so they
 * never trigger white bloom blowouts, and tints clothing to vibrant motorsport fan colors.
 */
function instantiateCharacter(
  loaded: LoadedModel,
  maxAnisotropy: number,
  options: {
    shirtTint?: number;
    castShadow?: boolean;
    matCache?: Map<string, THREE.Material>;
  },
): { holder: THREE.Group; bones: SpectatorBones } {
  const holder = new THREE.Group();
  const clone = SkeletonUtils.clone(loaded.scene);
  holder.add(clone);

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    mesh.castShadow = options.castShadow ?? false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // animated skeleton limbs lift above rest bounding box!

    const processMat = (orig: THREE.Material): THREE.Material => {
      if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;
      const matName = orig.name || '';
      const shouldTint =
        options.shirtTint !== undefined &&
        !IGNORE_TINT_REGEX.test(matName) &&
        orig.map == null;
      const cacheKey = shouldTint ? `${orig.uuid}_${options.shirtTint}` : orig.uuid;

      if (options.matCache?.has(cacheKey)) {
        return options.matCache.get(cacheKey)!;
      }

      const mat = orig.clone();
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap]) {
        if (tex) tex.anisotropy = maxAnisotropy;
      }
      mat.roughness = Math.max(mat.roughness, 0.72);
      mat.metalness = Math.min(mat.metalness, 0.12);
      mat.envMapIntensity = 0.55;

      if (shouldTint && options.shirtTint !== undefined) {
        if (/charcoal|black/i.test(matName)) {
          mat.color.setHex(0x1f242e);
        } else {
          mat.color.setHex(options.shirtTint);
        }
      }

      options.matCache?.set(cacheKey, mat);
      return mat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(processMat);
    } else if (mesh.material) {
      mesh.material = processMat(mesh.material);
    }
  });

  // Ground feet cleanly at holder local Y = 0
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  if (!box.isEmpty()) {
    clone.position.y -= box.min.y;
  }

  const bones = extractSpectatorBones(clone);
  return { holder, bones };
}

export function createSpectatorSystem(maxAnisotropy: number, isSoftwareGl: boolean): SpectatorSystem {
  const loader = new GLTFLoader();
  loader.setPath(SPEC_BASE);

  const crowdMembers: CrowdMember[] = [];
  const cameraFlashes: CameraFlash[] = [];
  const disposedGroups: THREE.Group[] = [];
  const sharedGeos: THREE.BufferGeometry[] = [];
  const sharedMats: THREE.Material[] = [];
  const sharedTexs: THREE.Texture[] = [];
  let disposed = false;

  const checkeredTex = createCheckeredFlagTexture();
  const flashTex = createCameraFlashTexture();
  sharedTexs.push(checkeredTex, flashTex);

  // Reusable 3D cheering flag / pennant geometries
  const poleGeo = new THREE.CylinderGeometry(0.015, 0.018, 1.22, 6);
  poleGeo.translate(0, 0.52, 0);
  const flagGeo = new THREE.PlaneGeometry(0.72, 0.44);
  flagGeo.translate(0.37, 0.9, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.35 });
  const checkeredFlagMat = new THREE.MeshStandardMaterial({
    map: checkeredTex,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const teamFlagMats = FLAG_COLORS.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.14,
        roughness: 0.62,
        side: THREE.DoubleSide,
      }),
  );
  const flashGeo = new THREE.PlaneGeometry(0.85, 0.85);

  sharedGeos.push(poleGeo, flagGeo, flashGeo);
  sharedMats.push(poleMat, checkeredFlagMat, ...teamFlagMats);

  const attachFlagToHand = (
    handBone: THREE.Object3D | null,
    isCheckered: boolean,
    colorIdx: number,
  ): THREE.Mesh | null => {
    if (!handBone) return null;
    const flagGroup = new THREE.Group();
    // Hand bone extends outward/downward in rest pose; align pole cleanly upward when arm is lifted!
    flagGroup.rotation.set(0.1, 0, -Math.PI * 0.38);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    const cloth = new THREE.Mesh(
      flagGeo,
      isCheckered ? checkeredFlagMat : teamFlagMats[colorIdx % teamFlagMats.length],
    );
    flagGroup.add(pole, cloth);
    handBone.add(flagGroup);
    return cloth;
  };

  const loadOne = (file: string) =>
    new Promise<LoadedModel>((resolve, reject) => {
      loader.load(
        file,
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
        undefined,
        (err) => reject(err),
      );
    });

  const pickStyle = (r: number): CheerStyle => {
    if (r < 0.28) return 'double_cheer';
    if (r < 0.54) return 'mexican_wave';
    if (r < 0.74) return 'flag_waver';
    if (r < 0.88) return 'clap_cheer';
    return 'fist_pump';
  };

  const loadAndPopulate: SpectatorSystem['loadAndPopulate'] = async ({
    grandstandWrappers,
    pitBlockWrappers,
    tracksideGroup,
  }) => {
    const [lpResults, heroResults] = await Promise.all([
      Promise.allSettled(LOW_POLY_FILES.map(loadOne)),
      Promise.allSettled(HERO_FILES.map(loadOne)),
    ]);
    if (disposed) return;

    const lowPolyModels = lpResults
      .filter((r): r is PromiseFulfilledResult<LoadedModel> => r.status === 'fulfilled')
      .map((r) => r.value);
    const heroModels = heroResults
      .filter((r): r is PromiseFulfilledResult<LoadedModel> => r.status === 'fulfilled')
      .map((r) => r.value);

    const matCache = new Map<string, THREE.Material>();

    // 1. Packed, Lively 3D Cheering Crowd across EVERY Grandstand Tier + Camera Flashes!
    if (lowPolyModels.length > 0) {
      for (const { wrapper, density, seed } of grandstandWrappers) {
        const rng = { v: seed };
        const standCrowd = new THREE.Group();
        standCrowd.name = 'GrandstandSpectators';
        disposedGroups.push(standCrowd);

        const rowStride = isSoftwareGl ? 3 : 2;
        const xSpacing = isSoftwareGl ? 2.85 : 2.35;
        for (let r = 0; r <= 17; r += rowStride) {
          const rawY = 1.83 + r * 0.45;
          const rawZ = 2.52 + r * 0.8;
          const localZ = rawZ - 10.8 - 0.28;
          const localY = rawY - 0.14;

          for (let x = -26.5; x <= 26.5; x += xSpacing) {
            if (seededRand(rng) > Math.min(0.95, density + 0.1)) continue;
            const model = lowPolyModels[Math.floor(seededRand(rng) * lowPolyModels.length)];
            const tint = FAN_SHIRT_PALETTE[Math.floor(seededRand(rng) * FAN_SHIRT_PALETTE.length)];
            const { holder: person, bones } = instantiateCharacter(model, maxAnisotropy, {
              shirtTint: tint,
              castShadow: false,
              matCache,
            });

            const jx = (seededRand(rng) - 0.5) * 0.72;
            const scale = 1.08 + seededRand(rng) * 0.16;
            person.scale.setScalar(scale);
            person.position.set(x + jx, localY, localZ);
            const baseYaw = Math.PI + (seededRand(rng) - 0.5) * 0.34;
            person.rotation.y = baseYaw;

            const style = pickStyle(seededRand(rng));
            let flagCloth: THREE.Mesh | null = null;
            if (style === 'flag_waver') {
              const isCheckered = seededRand(rng) < 0.42;
              flagCloth = attachFlagToHand(bones.handR, isCheckered, Math.floor(seededRand(rng) * 12));
            }

            standCrowd.add(person);
            crowdMembers.push({
              obj: person,
              bones,
              style,
              baseY: localY,
              baseYaw,
              wavePos: x * 0.18 + r * 0.08,
              phase: seededRand(rng) * Math.PI * 2,
              speedMult: 0.85 + seededRand(rng) * 0.45,
              energy: 0.65 + seededRand(rng) * 0.55,
              flagCloth,
            });
          }
        }

        // Stadium photography camera flashes sparkling organically across the stands
        const flashCount = isSoftwareGl ? 6 : 12;
        for (let f = 0; f < flashCount; f++) {
          const rRow = Math.floor(seededRand(rng) * 16);
          const fx = (seededRand(rng) - 0.5) * 50;
          const fy = 2.9 + rRow * 0.45;
          const fz = 2.52 + rRow * 0.8 - 10.8 - 0.55;
          const fMat = new THREE.MeshBasicMaterial({
            map: flashTex,
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          sharedMats.push(fMat);
          const fMesh = new THREE.Mesh(flashGeo, fMat);
          fMesh.position.set(fx, fy, fz);
          fMesh.rotation.y = Math.PI;
          standCrowd.add(fMesh);
          cameraFlashes.push({
            mesh: fMesh,
            mat: fMat,
            phase: seededRand(rng) * 10,
            period: 1.9 + seededRand(rng) * 3.4,
          });
        }

        wrapper.add(standCrowd);
      }
    }

    // 2. Hero Animated Cheering Spectators on Pit Garage VIP Balcony & Bay Apron!
    const closeModels = heroModels.length > 0 ? heroModels : lowPolyModels;
    if (closeModels.length > 0) {
      for (const { wrapper, index } of pitBlockWrappers) {
        const pitFans = new THREE.Group();
        pitFans.name = `PitFans_${index}`;
        disposedGroups.push(pitFans);

        const balconyPositions: Array<[number, number, number]> = [
          [-9.2, 4.9, 6.95],
          [-5.0, 4.9, 6.95],
          [-0.8, 4.9, 6.95],
          [3.6, 4.9, 6.95],
          [8.4, 4.9, 6.95],
        ];
        balconyPositions.forEach(([bx, by, bz], idx) => {
          const m = closeModels[(idx + index) % closeModels.length];
          const { holder: person, bones } = instantiateCharacter(m, maxAnisotropy, {
            castShadow: !isSoftwareGl,
            matCache,
          });
          person.scale.setScalar(1.08);
          person.position.set(bx, by, bz);
          const baseYaw = idx % 2 === 0 ? 0.14 : -0.14;
          person.rotation.y = baseYaw;
          pitFans.add(person);

          const style: CheerStyle =
            idx % 3 === 0 ? 'flag_waver' : idx % 3 === 1 ? 'double_cheer' : 'fist_pump';
          const flagCloth =
            style === 'flag_waver' ? attachFlagToHand(bones.handR, idx === 0, idx + index) : null;

          crowdMembers.push({
            obj: person,
            bones,
            style,
            baseY: by,
            baseYaw,
            wavePos: bx * 0.2,
            phase: (idx + index * 1.7) * 1.1,
            speedMult: 0.95 + (idx % 3) * 0.15,
            energy: 0.85,
            flagCloth,
          });
        });

        const apronCoords: Array<[number, number, number, number]> = [
          [-5.4, 0, 8.1, -0.35],
          [6.8, 0, 8.0, 0.3],
        ];
        apronCoords.forEach(([ax, ay, az, yaw], idx) => {
          const m = closeModels[(idx + index + 1) % closeModels.length];
          const { holder: person, bones } = instantiateCharacter(m, maxAnisotropy, {
            castShadow: !isSoftwareGl,
            matCache,
          });
          person.scale.setScalar(1.06);
          person.position.set(ax, ay, az);
          person.rotation.y = yaw;
          pitFans.add(person);

          const style: CheerStyle = idx === 0 ? 'fist_pump' : 'clap_cheer';
          crowdMembers.push({
            obj: person,
            bones,
            style,
            baseY: ay,
            baseYaw: yaw,
            wavePos: ax * 0.2,
            phase: idx * 2.1 + index,
            speedMult: 1.0,
            energy: 0.78,
            flagCloth: null,
          });
        });

        wrapper.add(pitFans);
      }

      // 3. Lively Trackside Cheering Fans right behind Start/Finish Straight Guardrails!
      const tracksideFans = new THREE.Group();
      tracksideFans.name = 'TracksideSpectators';
      disposedGroups.push(tracksideFans);

      const spotSpecs: Array<{ x: number; z: number; yaw: number; style: CheerStyle; checkered?: boolean }> = [
        // Left flank behind guardrail near Start/Finish line & down the main straight
        { x: -19.8, z: -2, yaw: Math.PI / 2, style: 'flag_waver', checkered: true },
        { x: -19.8, z: -7, yaw: Math.PI / 2 + 0.18, style: 'double_cheer' },
        { x: -19.8, z: -13, yaw: Math.PI / 2 - 0.12, style: 'clap_cheer' },
        { x: -19.8, z: -19, yaw: Math.PI / 2 + 0.1, style: 'flag_waver' },
        { x: -19.8, z: -26, yaw: Math.PI / 2 - 0.16, style: 'fist_pump' },
        { x: -19.8, z: -38, yaw: Math.PI / 2 + 0.14, style: 'flag_waver', checkered: true },
        { x: -19.8, z: -50, yaw: Math.PI / 2 - 0.1, style: 'double_cheer' },
        { x: -19.8, z: -64, yaw: Math.PI / 2 + 0.12, style: 'flag_waver' },
        // Right flank near Race Control Tower & Pit wall straight
        { x: 20.6, z: -2, yaw: -Math.PI / 2, style: 'flag_waver', checkered: true },
        { x: 20.6, z: -8, yaw: -Math.PI / 2 - 0.18, style: 'double_cheer' },
        { x: 20.6, z: -15, yaw: -Math.PI / 2 + 0.12, style: 'fist_pump' },
        { x: 20.6, z: -22, yaw: -Math.PI / 2 - 0.1, style: 'flag_waver' },
        { x: 21.0, z: -29, yaw: -Math.PI / 2 + 0.15, style: 'clap_cheer' },
        { x: 20.6, z: -42, yaw: -Math.PI / 2 - 0.12, style: 'flag_waver', checkered: true },
        { x: 20.6, z: -56, yaw: -Math.PI / 2 + 0.14, style: 'double_cheer' },
        { x: 20.6, z: -70, yaw: -Math.PI / 2 - 0.1, style: 'flag_waver' },
      ];
      spotSpecs.forEach((sp, idx) => {
        const m = closeModels[idx % closeModels.length];
        const { holder: person, bones } = instantiateCharacter(m, maxAnisotropy, {
          castShadow: !isSoftwareGl,
          matCache,
        });
        person.scale.setScalar(1.08);
        person.position.set(sp.x, 0, sp.z);
        person.rotation.y = sp.yaw;
        tracksideFans.add(person);

        const flagCloth =
          sp.style === 'flag_waver' ? attachFlagToHand(bones.handR, !!sp.checkered, idx) : null;

        crowdMembers.push({
          obj: person,
          bones,
          style: sp.style,
          baseY: 0,
          baseYaw: sp.yaw,
          wavePos: sp.z * 0.18,
          phase: idx * 1.35,
          speedMult: 1.0 + (idx % 3) * 0.14,
          energy: 0.92,
          flagCloth,
        });
      });

      tracksideGroup.add(tracksideFans);
    }
  };

  const update = (_dt: number, timeSec: number, excitement = 0.55) => {
    if (disposed) return;

    // Excitement scales cheer height, arm pumping vigor, and speed cleanly (0.45 .. 1.35)
    const hype = 0.55 + Math.max(0, Math.min(1, excitement)) * 0.8;
    const tempo = 1.0 + Math.max(0, Math.min(1, excitement)) * 0.35;

    for (let i = 0; i < crowdMembers.length; i++) {
      const m = crowdMembers[i];
      const t = timeSec * m.speedMult * tempo + m.phase;
      const b = m.bones;

      let jump = 0;
      let swayZ = 0;
      let headNod = 0;
      let headTurn = Math.sin(t * 0.9) * 0.22;

      if (m.style === 'double_cheer') {
        // Energetic two-arm V-cheer pumping fists + rhythmic jumping!
        const pump = Math.sin(t * 6.2);
        const hop = Math.max(0, Math.sin(t * 6.2 - 0.35));
        jump = hop * hop * 0.28 * m.energy * hype;
        swayZ = Math.sin(t * 3.1) * 0.08 * m.energy;
        headNod = -0.1 + pump * 0.12;

        if (b.upperArmL) {
          b.upperArmL.rotation.z = 1.82 + pump * 0.34 * hype;
          b.upperArmL.rotation.x = -0.32 + Math.cos(t * 3.1) * 0.12;
        }
        if (b.lowerArmL) {
          b.lowerArmL.rotation.z = 0.38 + pump * 0.22;
        }
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -(1.82 + Math.sin(t * 6.2 + 0.35) * 0.34 * hype);
          b.upperArmR.rotation.x = -0.32 - Math.cos(t * 3.1) * 0.12;
        }
        if (b.lowerArmR) {
          b.lowerArmR.rotation.z = -(0.38 + Math.sin(t * 6.2 + 0.35) * 0.22);
        }
      } else if (m.style === 'mexican_wave') {
        // Rolling stadium Mexican Wave sweeping horizontally down the entire grandstand!
        const waveArg = timeSec * 2.4 - m.wavePos;
        const rawWave = Math.sin(waveArg);
        const crest = rawWave > 0.15 ? Math.pow((rawWave - 0.15) / 0.85, 1.35) : 0;
        const idleBounce = Math.max(0, Math.sin(t * 4.4)) * 0.06;
        jump = (idleBounce + crest * 0.34 * hype) * m.energy;
        swayZ = Math.sin(t * 2.4) * 0.06;
        headNod = -0.15 * crest;

        const armLift = 0.75 + crest * 1.45;
        if (b.upperArmL) {
          b.upperArmL.rotation.z = armLift + Math.sin(t * 5.0) * 0.12;
          b.upperArmL.rotation.x = -0.28;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.3 * (1 - crest * 0.5);
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -(armLift + Math.cos(t * 5.0) * 0.12);
          b.upperArmR.rotation.x = -0.28;
        }
        if (b.lowerArmR) b.lowerArmR.rotation.z = -0.3 * (1 - crest * 0.5);
      } else if (m.style === 'flag_waver') {
        // High sweeping checkered / team racing flag wave in Right Hand + fist cheer in Left Hand!
        const wave = Math.sin(t * 5.4);
        const hop = Math.max(0, Math.sin(t * 5.4 + 0.5));
        jump = hop * 0.2 * m.energy * hype;
        swayZ = wave * 0.09;
        headNod = -0.08 + wave * 0.08;

        if (b.upperArmR) {
          b.upperArmR.rotation.z = -1.92 + wave * 0.44 * hype;
          b.upperArmR.rotation.x = -0.38 + Math.cos(t * 5.4) * 0.22;
        }
        if (b.lowerArmR) {
          b.lowerArmR.rotation.z = -0.25 + wave * 0.26;
        }
        if (b.upperArmL) {
          b.upperArmL.rotation.z = 1.45 + Math.sin(t * 5.4 + 1.2) * 0.28;
          b.upperArmL.rotation.x = -0.35;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.5;
        if (m.flagCloth) {
          m.flagCloth.rotation.y = Math.sin(t * 11.5) * 0.38;
        }
      } else if (m.style === 'clap_cheer') {
        // Enthusiastic overhead clapping with lively bounce!
        const clap = Math.abs(Math.sin(t * 6.8));
        jump = Math.max(0, Math.sin(t * 3.4)) * 0.18 * m.energy * hype;
        swayZ = Math.sin(t * 3.4) * 0.05;
        headNod = clap * 0.12;

        if (b.upperArmL) {
          b.upperArmL.rotation.z = 1.38 + clap * 0.22;
          b.upperArmL.rotation.x = -0.78;
        }
        if (b.lowerArmL) {
          b.lowerArmL.rotation.y = -0.65 - (1 - clap) * 0.55;
          b.lowerArmL.rotation.z = 0.55;
        }
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -(1.38 + clap * 0.22);
          b.upperArmR.rotation.x = -0.78;
        }
        if (b.lowerArmR) {
          b.lowerArmR.rotation.y = 0.65 + (1 - clap) * 0.55;
          b.lowerArmR.rotation.z = -0.55;
        }
      } else {
        // 'fist_pump' — leaning forward pumping right fist into the sky!
        const pump = Math.sin(t * 6.8);
        jump = Math.max(0, pump) * 0.22 * m.energy * hype;
        swayZ = Math.sin(t * 3.4) * 0.07;

        if (b.upperArmR) {
          b.upperArmR.rotation.z = -1.78 - pump * 0.36 * hype;
          b.upperArmR.rotation.x = -0.45;
        }
        if (b.lowerArmR) {
          b.lowerArmR.rotation.z = -0.52 - pump * 0.28;
        }
        if (b.upperArmL) {
          b.upperArmL.rotation.z = 0.52 + Math.sin(t * 3.4) * 0.16;
          b.upperArmL.rotation.x = -0.25;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.35;
      }

      m.obj.position.y = m.baseY + jump;
      m.obj.rotation.z = swayZ;
      m.obj.rotation.y = m.baseYaw + Math.sin(t * 1.4) * 0.08;
      if (b.chest) {
        b.chest.rotation.x = 0.08 + jump * 0.25;
      }
      if (b.head) {
        b.head.rotation.x = headNod;
        b.head.rotation.y = headTurn;
      }
    }

    // Pop stadium photography camera flashes sharply & briefly across the grandstands
    for (let i = 0; i < cameraFlashes.length; i++) {
      const cf = cameraFlashes[i];
      const period = cf.period / (0.85 + excitement * 0.9);
      const localT = (timeSec + cf.phase) % period;
      if (localT < 0.085) {
        const pulse = Math.sin((localT / 0.085) * Math.PI);
        cf.mat.opacity = pulse * (0.65 + excitement * 0.35);
        cf.mesh.visible = true;
      } else {
        cf.mesh.visible = false;
      }
    }
  };

  const dispose = () => {
    disposed = true;
    crowdMembers.length = 0;
    cameraFlashes.length = 0;
    for (const g of disposedGroups) {
      g.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (!sharedGeos.includes(m.geometry)) {
            m.geometry.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mm) => {
            if (mm && !sharedMats.includes(mm)) mm.dispose();
          });
        }
      });
    }
    disposedGroups.length = 0;
    sharedGeos.forEach((g) => g.dispose());
    sharedMats.forEach((m) => m.dispose());
    sharedTexs.forEach((t) => t.dispose());
  };

  return { loadAndPopulate, update, dispose };
}
