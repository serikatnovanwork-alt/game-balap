import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export interface SpectatorSystem {
  loadAndPopulate: (params: {
    grandstandWrappers: Array<{ wrapper: THREE.Group; density: number; seed: number }>;
    pitBlockWrappers: Array<{ wrapper: THREE.Group; index: number }>;
    tracksideGroup: THREE.Group;
  }) => Promise<void>;
  update: (dt: number, timeSec: number) => void;
  dispose: () => void;
}

interface CrowdMember {
  obj: THREE.Object3D;
  baseY: number;
  baseRotZ: number;
  phase: number;
  energy: number;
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
  0xe2e8f0, // Motorsport White
  0x1e293b, // Charcoal Teamwear
  0xe11d48, // Pit Crimson
  0x0284c7, // Sky Cyan
  0xf97316, // Papaya Orange
  0x7c3aed, // Track Purple
];

const IGNORE_TINT_REGEX = /skin|eye|hair|face|shoe|sole|sneaker|steel|strap/i;

function seededRand(seedObj: { v: number }): number {
  const x = Math.sin(seedObj.v++ * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Clones a rigged GLTF character safely via SkeletonUtils, tunes materials so they
 * never trigger white bloom blowouts, and optionally tints clothing to varied fan colors.
 */
function instantiateCharacter(
  loaded: LoadedModel,
  maxAnisotropy: number,
  options: {
    shirtTint?: number;
    castShadow?: boolean;
    matCache?: Map<string, THREE.Material>;
  },
): THREE.Group {
  const holder = new THREE.Group();
  const clone = SkeletonUtils.clone(loaded.scene);
  holder.add(clone);

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    mesh.castShadow = options.castShadow ?? false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;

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
        // Keep dark trousers dark-ish, tint vibrant tops/dresses/jackets cleanly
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

  return holder;
}

export function createSpectatorSystem(maxAnisotropy: number, isSoftwareGl: boolean): SpectatorSystem {
  const loader = new GLTFLoader();
  loader.setPath(SPEC_BASE);

  const mixers: THREE.AnimationMixer[] = [];
  const crowdMembers: CrowdMember[] = [];
  const disposedGroups: THREE.Group[] = [];
  let disposed = false;

  const loadOne = (file: string) =>
    new Promise<LoadedModel>((resolve, reject) => {
      loader.load(
        file,
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
        undefined,
        (err) => reject(err),
      );
    });

  const attachIdleMixer = (rootObj: THREE.Object3D, animations: THREE.AnimationClip[], timeOffset: number) => {
    if (animations.length === 0) return;
    const idleClip = animations.find((c) => /idle/i.test(c.name)) ?? animations[0];
    const mixer = new THREE.AnimationMixer(rootObj);
    const action = mixer.clipAction(idleClip);
    action.play();
    mixer.update(timeOffset);
    mixers.push(mixer);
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

    // 1. Packed 3D spectator crowd seated/cheering on EVERY red terraced grandstand row!
    // Exact ST_Seat_Red coordinates derived from covered-race-grandstand.glb (centered by Z - 10.8):
    //   row r=0..18 -> rawY = 1.83 + r*0.45, rawZ = 2.52 + r*0.80, x = -27..+27
    if (lowPolyModels.length > 0) {
      for (const { wrapper, density, seed } of grandstandWrappers) {
        const rng = { v: seed };
        const standCrowd = new THREE.Group();
        standCrowd.name = 'GrandstandSpectators';
        disposedGroups.push(standCrowd);

        // Place spectators across rows with natural spacing & slight organic gaps
        const rowStride = isSoftwareGl ? 3 : 2;
        for (let r = 0; r <= 17; r += rowStride) {
          const rawY = 1.83 + r * 0.45;
          const rawZ = 2.52 + r * 0.80;
          const localZ = rawZ - 10.8 - 0.28;
          const localY = rawY - 0.14;

          for (let x = -26.5; x <= 26.5; x += 3.3) {
            if (seededRand(rng) > density) continue;
            const model = lowPolyModels[Math.floor(seededRand(rng) * lowPolyModels.length)];
            const tint = FAN_SHIRT_PALETTE[Math.floor(seededRand(rng) * FAN_SHIRT_PALETTE.length)];
            const person = instantiateCharacter(model, maxAnisotropy, {
              shirtTint: tint,
              castShadow: false,
              matCache,
            });

            const jx = (seededRand(rng) - 0.5) * 0.9;
            const scale = 1.06 + seededRand(rng) * 0.16;
            person.scale.setScalar(scale);
            person.position.set(x + jx, localY, localZ);
            // Red seats face -Z inside Stand wrapper, so rotate PI so spectators watch the track!
            person.rotation.y = Math.PI + (seededRand(rng) - 0.5) * 0.32;

            standCrowd.add(person);
            crowdMembers.push({
              obj: person,
              baseY: localY,
              baseRotZ: 0,
              phase: seededRand(rng) * Math.PI * 2,
              energy: 0.4 + seededRand(rng) * 0.85,
            });
          }
        }
        wrapper.add(standCrowd);
      }
    }

    // 2. Hero animated 3D spectators standing on the Pit Garage VIP Balcony & Bay Apron!
    // Exact Pit_Garage_Block coordinates (centered by Z - 0.65):
    //   Balcony floor y=4.9, rail at rawZ=8.45 -> local z = 6.95 facing +Z onto main straight!
    const closeModels = heroModels.length > 0 ? heroModels : lowPolyModels;
    if (closeModels.length > 0) {
      for (const { wrapper, index } of pitBlockWrappers) {
        const pitFans = new THREE.Group();
        pitFans.name = `PitFans_${index}`;
        disposedGroups.push(pitFans);

        const balconyPositions: Array<[number, number, number]> = [
          [-8.5, 4.9, 6.95],
          [-2.8, 4.9, 6.95],
          [3.2, 4.9, 6.95],
          [8.6, 4.9, 6.95],
        ];
        balconyPositions.forEach(([bx, by, bz], idx) => {
          const m = closeModels[(idx + index) % closeModels.length];
          const person = instantiateCharacter(m, maxAnisotropy, {
            castShadow: !isSoftwareGl,
            matCache,
          });
          person.scale.setScalar(1.08);
          person.position.set(bx, by, bz);
          person.rotation.y = (idx % 2 === 0 ? 0.14 : -0.14); // Facing +Z out over the track
          pitFans.add(person);

          const charRoot = person.children[0];
          if (charRoot && m.animations.length > 0) {
            attachIdleMixer(charRoot, m.animations, (idx + index * 2) * 0.7);
          }
        });

        // Two fans/crew standing safely in the pit lane apron beside the parked pit cars
        const apronCoords: Array<[number, number, number, number]> = [
          [-5.4, 0, 8.1, -0.45],
          [6.8, 0, 8.0, 0.35],
        ];
        apronCoords.forEach(([ax, ay, az, yaw], idx) => {
          const m = closeModels[(idx + index + 1) % closeModels.length];
          const person = instantiateCharacter(m, maxAnisotropy, {
            castShadow: !isSoftwareGl,
            matCache,
          });
          person.scale.setScalar(1.05);
          person.position.set(ax, ay, az);
          person.rotation.y = yaw;
          pitFans.add(person);

          const charRoot = person.children[0];
          if (charRoot && m.animations.length > 0) {
            attachIdleMixer(charRoot, m.animations, idx * 1.15);
          }
        });

        wrapper.add(pitFans);
      }

      // 3. Trackside cheering fans safely behind the Start/Finish straight guardrails!
      const tracksideFans = new THREE.Group();
      tracksideFans.name = 'TracksideSpectators';
      disposedGroups.push(tracksideFans);

      const spotSpecs: Array<{ x: number; z: number; yaw: number }> = [
        // Left flank right behind guardrail near Start/Finish line
        { x: -19.8, z: -6, yaw: Math.PI / 2 },
        { x: -19.8, z: -12, yaw: Math.PI / 2 + 0.2 },
        { x: -19.8, z: -22, yaw: Math.PI / 2 - 0.15 },
        // Right flank near Race Control Tower & Pit entry
        { x: 20.6, z: -4, yaw: -Math.PI / 2 },
        { x: 20.6, z: -11, yaw: -Math.PI / 2 - 0.2 },
        { x: 21.0, z: -24, yaw: -Math.PI / 2 + 0.12 },
      ];
      spotSpecs.forEach((sp, idx) => {
        const m = closeModels[idx % closeModels.length];
        const person = instantiateCharacter(m, maxAnisotropy, {
          castShadow: !isSoftwareGl,
          matCache,
        });
        person.scale.setScalar(1.08);
        person.position.set(sp.x, 0, sp.z);
        person.rotation.y = sp.yaw;
        tracksideFans.add(person);

        const charRoot = person.children[0];
        if (charRoot && m.animations.length > 0) {
          attachIdleMixer(charRoot, m.animations, idx * 0.55);
        }
        crowdMembers.push({
          obj: person,
          baseY: 0,
          baseRotZ: 0,
          phase: idx * 1.4,
          energy: 0.6,
        });
      });

      tracksideGroup.add(tracksideFans);
    }
  };

  const update = (dt: number, timeSec: number) => {
    if (disposed) return;

    // Advance skeletal Idle animations on close-up hero spectators
    for (let i = 0; i < mixers.length; i++) {
      mixers[i].update(dt);
    }

    // Ultra-lightweight cheering wave across all 90+ grandstand spectators (zero GC!)
    for (let i = 0; i < crowdMembers.length; i++) {
      const m = crowdMembers[i];
      const wave = Math.sin(timeSec * 3.1 + m.phase);
      const cheer = wave > 0.25 ? (wave - 0.25) * 0.12 * m.energy : 0;
      m.obj.position.y = m.baseY + cheer;
      m.obj.rotation.z = m.baseRotZ + Math.sin(timeSec * 2.2 + m.phase * 1.3) * 0.045 * m.energy;
    }
  };

  const dispose = () => {
    disposed = true;
    mixers.forEach((mx) => mx.stopAllAction());
    mixers.length = 0;
    crowdMembers.length = 0;
    for (const g of disposedGroups) {
      g.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    }
    disposedGroups.length = 0;
  };

  return { loadAndPopulate, update, dispose };
}
