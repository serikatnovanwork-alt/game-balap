import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { headingToAngle } from './trackMath';
import type { TimeTheme, TrackData } from './types';
import { createSpectatorSystem } from './spectators';

export interface LoadedCircuitAssets {
  group: THREE.Group;
  applyTheme: (theme: TimeTheme) => void;
  update: (dt: number, timeSec: number) => void;
  dispose: () => void;
}

interface EmissiveTag {
  mat: THREE.MeshStandardMaterial;
  kind: 'glass' | 'floodlight' | 'gantryLamp' | 'vehicleLamp';
}

const ASSET_BASE = '/assets/models/circuit/';

/**
 * Checks that a world XZ point is safely clear of all track samples.
 */
function isClearOfTrack(track: TrackData, x: number, z: number, minDist: number): boolean {
  const minDistSq = minDist * minDist;
  for (let i = 0; i < track.samples.length; i += 2) {
    const s = track.samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}

/**
 * Repositions a cloned object inside a wrapper group so its bottom sits flush at Y = 0
 * and its X/Z center sits cleanly on the wrapper's local origin.
 */
function wrapGrounded(source: THREE.Object3D, centerXZ = true): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = source.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  if (!box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    clone.position.y -= box.min.y;
    if (centerXZ) {
      clone.position.x -= center.x;
      clone.position.z -= center.z;
    }
  }
  return wrapper;
}

/**
 * Tunes imported glTF materials to blend seamlessly with Apex Horizon's ACES Filmic
 * glare-free lighting and Bloom threshold (0.92). Clones materials per theme category
 * so night/sunset glass & floodlight glows stay crisp without blowing out to white.
 */
function tuneMaterials(
  root: THREE.Object3D,
  maxAnisotropy: number,
  emissiveTags: EmissiveTag[],
  castShadow = true,
  hideStaticGantryPod = false,
): void {
  const matCache = new Map<THREE.Material, THREE.Material>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;

    // Hide the static baked-in light pod on Start_Finish_Gantry so our animated 5-light F1 pod sits cleanly alone
    if (hideStaticGantryPod) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const isStaticPod = mats.some((m) => {
        const n = (m?.name || '').toLowerCase();
        return n.includes('pod_black') || n.includes('lamp_red_on') || n.includes('lamp_off');
      });
      if (isStaticPod) {
        mesh.visible = false;
        return;
      }
    }

    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;

    const processMat = (orig: THREE.Material): THREE.Material => {
      const cached = matCache.get(orig);
      if (cached) return cached;

      const mat = orig.clone();
      if (mat instanceof THREE.MeshStandardMaterial) {
        const name = (mat.name || '').toLowerCase();

        // Crisp mipmap/anisotropy sharpness on embedded PBR textures
        for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap]) {
          if (tex) tex.anisotropy = maxAnisotropy;
        }

        // Restrain bright white roofs/walls so UnrealBloomPass never white-outs
        if (name.includes('roof_white') || name.includes('st_roof') || name.includes('canopy_white') || name.includes('st_steel_white')) {
          mat.color.multiplyScalar(0.84);
          mat.roughness = Math.max(mat.roughness, 0.58);
          mat.envMapIntensity = 0.65;
        } else if (name.includes('concrete') || name.includes('pit_wall') || name.includes('wall_') || name.includes('dirt')) {
          mat.roughness = Math.max(mat.roughness, 0.82);
          mat.envMapIntensity = 0.5;
        } else if (name.includes('gantry_grey') || name.includes('post_grey') || name.includes('rail_silver')) {
          mat.envMapIntensity = 0.9;
        } else {
          mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.85);
        }

        // Tag glowing architectural glass, start lamps, and light mast floodlights
        if (name.includes('pit_glass')) {
          mat.roughness = 0.14;
          mat.metalness = 0.55;
          mat.envMapIntensity = 1.05;
          mat.emissive = new THREE.Color(0xdbeafe);
          mat.emissiveIntensity = 0.15;
          emissiveTags.push({ mat, kind: 'glass' });
        } else if (name.includes('st_glass')) {
          // Grandstand wind-screen stays subtle dark reflective glass, not a glowing wall at night
          mat.roughness = 0.1;
          mat.metalness = 0.25;
          mat.transparent = true;
          mat.opacity = 0.28;
          mat.envMapIntensity = 0.65;
          mat.emissive = new THREE.Color(0x000000);
          mat.emissiveIntensity = 0.0;
          mat.depthWrite = false;
        } else if (name.includes('lamp_red_on')) {
          mat.emissive = new THREE.Color(0xef4444);
          mat.emissiveIntensity = 0.45;
          emissiveTags.push({ mat, kind: 'gantryLamp' });
        } else if (name.includes('lamp') || name.includes('light_panel') || name.includes('flood')) {
          mat.emissive = new THREE.Color(0xfff0cc);
          mat.emissiveIntensity = 0.35;
          emissiveTags.push({ mat, kind: 'floodlight' });
        } else if (name.includes('head_light') || name.includes('rear_light')) {
          mat.emissiveIntensity = 0.25;
          emissiveTags.push({ mat, kind: 'vehicleLamp' });
        }
      }

      matCache.set(orig, mat);
      return mat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(processMat);
    } else if (mesh.material) {
      mesh.material = processMat(mesh.material);
    }
  });
}

function findNode(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}

/**
 * Loads locally stored CC BY 4.0 3D racing circuit assets (.glb) from /assets/models/circuit/,
 * aligns them flush to our trackMath.ts spline, and gracefully hides procedural fallbacks once ready.
 */
export function loadCircuitGlbAssets(params: {
  sceneGroup: THREE.Group;
  fallbackGroup: THREE.Group;
  track: TrackData;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  initialTheme: TimeTheme;
}): LoadedCircuitAssets {
  const { sceneGroup, fallbackGroup, track, maxAnisotropy, isSoftwareGl } = params;
  const assetGroup = new THREE.Group();
  assetGroup.name = 'ImportedCircuitAssets';
  sceneGroup.add(assetGroup);

  const spectators = createSpectatorSystem(maxAnisotropy, isSoftwareGl);
  const emissiveTags: EmissiveTag[] = [];
  let currentTheme: TimeTheme = params.initialTheme;
  let disposed = false;

  const applyTheme = (theme: TimeTheme) => {
    currentTheme = theme;
    for (const tag of emissiveTags) {
      if (tag.kind === 'glass') {
        tag.mat.emissive.setHex(theme === 'night' ? 0xf5d6a6 : theme === 'sunset' ? 0xf4c496 : 0xcbdfff);
        tag.mat.emissiveIntensity = theme === 'night' ? 0.58 : theme === 'sunset' ? 0.22 : 0.08;
      } else if (tag.kind === 'floodlight') {
        tag.mat.emissiveIntensity = theme === 'night' ? 1.8 : theme === 'sunset' ? 0.55 : 0.08;
      } else if (tag.kind === 'gantryLamp') {
        // Keep gantry red LED subtle so our 5 animated countdown pods remain the hero signal
        tag.mat.emissiveIntensity = theme === 'night' ? 0.55 : 0.22;
      } else if (tag.kind === 'vehicleLamp') {
        tag.mat.emissiveIntensity = theme === 'night' ? 0.9 : 0.12;
      }
    }
  };

  const loader = new GLTFLoader();
  loader.setPath(ASSET_BASE);

  const loadOne = (file: string) =>
    new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        file,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => reject(err),
      );
    });

  let mountedAnyHero = false;

  Promise.allSettled([
    loadOne('start-finish-gantry.glb'),
    loadOne('covered-race-grandstand.glb'),
    loadOne('pit-garage-block.glb'),
    loadOne('race-control-tower.glb'),
    loadOne('race-circuit-pit-lane.glb'),
  ]).then(([gantryRes, standRes, pitRes, towerRes, fullRes]) => {
    if (disposed) return;

    const s0 = track.samples[0];
    const startYaw = headingToAngle(s0.tx, s0.tz);

    // 1. Start / Finish Steel Truss Gantry (spans cleanly outside 21m road, footings at +-14.6m)
    if (gantryRes.status === 'fulfilled') {
      const node = findNode(gantryRes.value, 'Gantry');
      if (node) {
        const g = wrapGrounded(node, true);
        // Native size: [15.6, 7.2, 1.2] -> scale to span 29.3m wide x 9.95m tall
        g.scale.set(1.88, 1.38, 1.55);
        g.position.set(s0.x, 0, s0.z);
        g.rotation.y = startYaw;
        tuneMaterials(g, maxAnisotropy, emissiveTags, true, true);
        assetGroup.add(g);
        mountedAnyHero = true;
      }
    }

    // 2. Cable-Stayed Covered Red Race Grandstands (red terraced seats face +X onto main straight!)
    const grandstandWrappers: Array<{ wrapper: THREE.Group; density: number; seed: number }> = [];
    if (standRes.status === 'fulfilled') {
      const node = findNode(standRes.value, 'Stand');
      if (node) {
        const standPlacements = [
          { x: -34, z: -42, yaw: -Math.PI / 2, scale: 0.94, density: 0.72, seed: 101 },
          { x: -34, z: -112, yaw: -Math.PI / 2, scale: 0.94, density: 0.65, seed: 202 },
          // Additional spectator grandstand overlooking the wide Drift Bowl exit
          { x: 306, z: 98, yaw: Math.PI / 2, scale: 0.72, density: 0.52, seed: 303 },
        ];
        for (const p of standPlacements) {
          if (p.x > 50 && !isClearOfTrack(track, p.x, p.z, track.barrierOffset + 6)) continue;
          const stand = wrapGrounded(node, true);
          stand.scale.setScalar(p.scale);
          stand.position.set(p.x, 0, p.z);
          stand.rotation.y = p.yaw;
          tuneMaterials(stand, maxAnisotropy, emissiveTags, true);
          assetGroup.add(stand);
          grandstandWrappers.push({ wrapper: stand, density: p.density, seed: p.seed });
        }
        mountedAnyHero = true;
      }
    }

    // 3. Modern 2-Story Pit Garage Complex (right flank facing -X onto main straight)
    const pitBlockWrappers: Array<{ wrapper: THREE.Group; index: number }> = [];
    if (pitRes.status === 'fulfilled') {
      const pitsNode = findNode(pitRes.value, 'Pits');
      if (pitsNode) {
        const carANode = findNode(pitRes.value, 'CarA');
        const carBNode = findNode(pitRes.value, 'CarB');
        const tyresANode = findNode(pitRes.value, 'TyresA');
        const tyresBNode = findNode(pitRes.value, 'TyresB');

        [-46, -80].forEach((gz, pitIdx) => {
          const pitBlock = new THREE.Group();
          const pits = wrapGrounded(pitsNode, true);
          pitBlock.add(pits);

          // Include parked pit-lane cars & tire stacks flush in front of the open garage bays (+Z side)
          if (carANode) {
            const c = wrapGrounded(carANode, true);
            c.position.set(-7.5, 0, 7.6);
            pitBlock.add(c);
          }
          if (carBNode) {
            const c = wrapGrounded(carBNode, true);
            c.position.set(4.5, 0, 7.6);
            pitBlock.add(c);
          }
          if (tyresANode) {
            const t = wrapGrounded(tyresANode, true);
            t.position.set(-4.2, 0, 6.2);
            pitBlock.add(t);
          }
          if (tyresBNode) {
            const t = wrapGrounded(tyresBNode, true);
            t.position.set(7.6, 0, 6.2);
            pitBlock.add(t);
          }

          pitBlock.scale.setScalar(1.22);
          pitBlock.position.set(35.5, 0, gz);
          pitBlock.rotation.y = -Math.PI / 2; // Open garage bays face -X (toward track!)
          tuneMaterials(pitBlock, maxAnisotropy, emissiveTags, true);
          assetGroup.add(pitBlock);
          pitBlockWrappers.push({ wrapper: pitBlock, index: pitIdx });
        });
        mountedAnyHero = true;
      }
    }

    // 4. Panoramic Race Control Tower (beside start/finish line on the right flank)
    if (towerRes.status === 'fulfilled') {
      const towerNode = findNode(towerRes.value, 'Tower');
      if (towerNode) {
        const tower = wrapGrounded(towerNode, true);
        tower.scale.setScalar(1.38);
        tower.position.set(31.5, 0, -14);
        tower.rotation.y = -Math.PI / 2;
        tuneMaterials(tower, maxAnisotropy, emissiveTags, true);
        assetGroup.add(tower);
        mountedAnyHero = true;
      }
      const coneNode = findNode(towerRes.value, 'Cone');
      if (coneNode) {
        const coneCoords: Array<[number, number]> = [
          [22.5, -6], [22.5, -18], [22.5, -30], [22.5, -94],
        ];
        for (const [cx, cz] of coneCoords) {
          const cone = wrapGrounded(coneNode, true);
          cone.scale.setScalar(1.25);
          cone.position.set(cx, 0, cz);
          tuneMaterials(cone, maxAnisotropy, emissiveTags, false);
          assetGroup.add(cone);
        }
      }
    }

    // 5. Paddock Village, Corner Marshal Posts, & Floodlight Masts from full circuit GLB
    if (fullRes.status === 'fulfilled') {
      const fullScene = fullRes.value;

      // 5a. Corner Marshal Observation Posts placed safely behind guardrails at key turns
      const marshalProto = findNode(fullScene, 'Marshal_Post_4');
      if (marshalProto) {
        const marshalRatios = [0.16, 0.30, 0.48, 0.65, 0.84];
        marshalRatios.forEach((ratio, idx) => {
          const s = track.samples[Math.floor(track.samples.length * ratio)];
          const side = s.curvature >= 0 ? -1 : 1; // outside of corner
          const mx = s.x + s.nx * (side * (track.barrierOffset + 5.2));
          const mz = s.z + s.nz * (side * (track.barrierOffset + 5.2));
          const post = wrapGrounded(marshalProto, true);
          post.scale.setScalar(1.32);
          post.position.set(mx, 0, mz);
          // Orient booth window toward track centerline
          post.rotation.y = Math.atan2(s.x - mx, s.z - mz);
          post.name = `MarshalPost_${idx}`;
          tuneMaterials(post, maxAnisotropy, emissiveTags, true);
          assetGroup.add(post);
        });
      }

      // 5b. Tall Stadium Floodlight Masts framing main straight & major sectors
      const mastProto = findNode(fullScene, 'Light_Mast_9');
      if (mastProto) {
        const mastSpecs: Array<{ ratio: number; side: -1 | 1; distExtra: number }> = [
          { ratio: 0.03, side: -1, distExtra: 26 },
          { ratio: 0.09, side: 1, distExtra: 32 },
          { ratio: 0.21, side: -1, distExtra: 9 },
          { ratio: 0.36, side: 1, distExtra: 9 },
          { ratio: 0.56, side: -1, distExtra: 9 },
          { ratio: 0.74, side: 1, distExtra: 9 },
        ];
        mastSpecs.forEach((ms, idx) => {
          const s = track.samples[Math.floor(track.samples.length * ms.ratio)];
          const mx = s.x + s.nx * (ms.side * (track.barrierOffset + ms.distExtra));
          const mz = s.z + s.nz * (ms.side * (track.barrierOffset + ms.distExtra));
          if (!isClearOfTrack(track, mx, mz, track.barrierOffset + 4)) return;
          const mast = wrapGrounded(mastProto, true);
          mast.scale.setScalar(1.18);
          mast.position.set(mx, 0, mz);
          // Aim floodlight rack inward toward the track
          mast.rotation.y = Math.atan2(s.x - mx, s.z - mz);
          mast.name = `FloodlightMast_${idx}`;
          tuneMaterials(mast, maxAnisotropy, emissiveTags, true);
          assetGroup.add(mast);
        });
      }

      // 5c. Paddock Village directly behind the Pit Garage complex (team trucks, vans, gazebos, cabins)
      const paddockItems: Array<{ node: string; x: number; z: number; yaw: number; scale: number }> = [
        { node: 'Team_Truck_37', x: 58, z: -26, yaw: Math.PI / 2, scale: 1.35 },
        { node: 'Team_Truck_38', x: 58, z: -42, yaw: Math.PI / 2, scale: 1.35 },
        { node: 'Team_Truck_41', x: 58, z: -74, yaw: Math.PI / 2, scale: 1.35 },
        { node: 'Team_Truck_43', x: 58, z: -90, yaw: Math.PI / 2, scale: 1.35 },
        { node: 'Team_Van_39', x: 57, z: -56, yaw: Math.PI / 2, scale: 1.32 },
        { node: 'Team_Van_40', x: 57, z: -64, yaw: Math.PI / 2, scale: 1.32 },
        { node: 'Team_Van_42', x: 57, z: -104, yaw: Math.PI / 2, scale: 1.32 },
        { node: 'Gazebo_44', x: 49, z: -32, yaw: 0, scale: 1.35 },
        { node: 'Gazebo_45', x: 49, z: -48, yaw: 0.1, scale: 1.35 },
        { node: 'Gazebo_46', x: 49, z: -62, yaw: -0.1, scale: 1.35 },
        { node: 'Gazebo_47', x: 49, z: -78, yaw: 0, scale: 1.35 },
        { node: 'Gazebo_48', x: 49, z: -94, yaw: 0.08, scale: 1.35 },
        { node: 'Cabin_49', x: 68, z: -50, yaw: Math.PI / 2, scale: 1.45 },
        { node: 'Cabin_50', x: 68, z: -86, yaw: Math.PI / 2, scale: 1.45 },
      ];
      for (const item of paddockItems) {
        if (!isClearOfTrack(track, item.x, item.z, track.barrierOffset + 6)) continue;
        const src = findNode(fullScene, item.node);
        if (!src) continue;
        const obj = wrapGrounded(src, true);
        obj.scale.setScalar(item.scale);
        obj.position.set(item.x, 0, item.z);
        obj.rotation.y = item.yaw;
        tuneMaterials(obj, maxAnisotropy, emissiveTags, true);
        assetGroup.add(obj);
      }

      // 5d. Extra tire stacks flanking the paddock entrance & garages
      const tyreNames = ['Tyres_31', 'Tyres_32', 'Tyres_33', 'Tyres_34', 'Tyres_35', 'Tyres_36'];
      tyreNames.forEach((name, idx) => {
        const src = findNode(fullScene, name);
        if (!src) return;
        const obj = wrapGrounded(src, true);
        obj.scale.setScalar(1.3);
        obj.position.set(45.5 + (idx % 2) * 1.6, 0, -24 - idx * 14);
        obj.rotation.y = idx * 0.7;
        tuneMaterials(obj, maxAnisotropy, emissiveTags, false);
        assetGroup.add(obj);
      });
    }

    // Hide the boxy procedural fallback structures once real GLB hero assets are mounted!
    if (mountedAnyHero) {
      fallbackGroup.visible = false;
    }

    applyTheme(currentTheme);

    // Populate real 3D spectators onto the newly mounted grandstands, pit balconies & start straight!
    void spectators.loadAndPopulate({
      grandstandWrappers,
      pitBlockWrappers,
      tracksideGroup: assetGroup,
    });
  });

  return {
    group: assetGroup,
    applyTheme,
    update: (dt: number, timeSec: number) => spectators.update(dt, timeSec),
    dispose: () => {
      disposed = true;
      spectators.dispose();
      assetGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}
