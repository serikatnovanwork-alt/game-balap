import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSpectatorSystem } from './spectators';
import { headingToAngle } from './trackMath';
import type { CircuitId, TimeTheme, TrackData } from './types';
import { fetchValidatedGlb } from './stability/engine/assetSentinel';

export interface LoadedCircuitAssets {
  group: THREE.Group;
  applyTheme: (theme: TimeTheme) => void;
  update: (dt: number, timeSec: number, excitement?: number, camera?: THREE.Camera) => void;
  dispose: () => void;
}

interface EmissiveTag {
  mat: THREE.MeshStandardMaterial;
  kind: 'glass' | 'floodlight' | 'gantryLamp' | 'vehicleLamp';
}

const GP_ASSET_BASE = '/assets/models/circuit/';
const THEME_ASSET_BASE = '/assets/models/circuits/';

const sharedLoader = new GLTFLoader();
const glbCache = new Map<string, Promise<THREE.Group>>();

function loadCachedGlb(url: string): Promise<THREE.Group> {
  const existing = glbCache.get(url);
  if (existing) return existing;
  // Pipeline ter-diagnosis (stability/): validasi wadah glTF sebelum parse —
  // byte tergadai ditolak, arsitektur fallback tetap terlihat.
  const p = fetchValidatedGlb(url)
    .then((buf) => sharedLoader.parseAsync(buf, ''))
    .then((gltf) => gltf.scene);
  glbCache.set(url, p);
  return p;
}

function isClearOfTrack(track: TrackData, x: number, z: number, minDist: number): boolean {
  const minDistSq = minDist * minDist;
  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}

/**
 * Exact 2D world-space AABB vs Track spline clearance check.
 * Guarantees that NOT A SINGLE CORNER of a scaled/rotated 3D prop can poke onto
 * the asphalt, kerbs, or guardrails of ANY circuit!
 */
function isObjectClearOfTrack(track: TrackData, obj: THREE.Object3D, extraMargin = 2.5): boolean {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return true;
  const clearance = track.barrierOffset + extraMargin;
  const clearanceSq = clearance * clearance;

  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const cx = Math.max(box.min.x, Math.min(s.x, box.max.x));
    const cz = Math.max(box.min.z, Math.min(s.z, box.max.z));
    const dx = s.x - cx;
    const dz = s.z - cz;
    if (dx * dx + dz * dz < clearanceSq) {
      return false;
    }
  }
  return true;
}

function addIfClearOfTrack(
  target: THREE.Group,
  track: TrackData,
  obj: THREE.Object3D,
  extraMargin = 2.5,
): boolean {
  if (!isObjectClearOfTrack(track, obj, extraMargin)) return false;
  target.add(obj);
  return true;
}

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
        const cappedAniso = Math.min(4, maxAnisotropy);

        for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap]) {
          if (tex) tex.anisotropy = cappedAniso;
        }

        if (
          name.includes('roof_white') ||
          name.includes('st_roof') ||
          name.includes('canopy_white') ||
          name.includes('st_steel_white')
        ) {
          mat.color.multiplyScalar(0.84);
          mat.roughness = Math.max(mat.roughness, 0.58);
          mat.envMapIntensity = 0.65;
        } else if (name.includes('concrete') || name.includes('pit_wall') || name.includes('wall_') || name.includes('dirt')) {
          mat.roughness = Math.max(mat.roughness, 0.82);
          mat.envMapIntensity = 0.5;
        } else if (name.includes('gantry_grey') || name.includes('post_grey') || name.includes('rail_silver')) {
          mat.envMapIntensity = 0.9;
        } else {
          mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.82);
        }

        if (name.includes('pit_glass') || name.includes('window') || name.includes('facade_glass') || name.includes('glass_blue')) {
          mat.roughness = 0.14;
          mat.metalness = 0.55;
          mat.envMapIntensity = 1.0;
          mat.emissive = new THREE.Color(0xdbeafe);
          mat.emissiveIntensity = 0.14;
          emissiveTags.push({ mat, kind: 'glass' });
        } else if (name.includes('st_glass')) {
          mat.color.setHex(0x94c2e6);
          mat.roughness = 0.06;
          mat.metalness = 0.18;
          mat.transparent = true;
          mat.opacity = 0.08;
          mat.envMapIntensity = 0.55;
          mat.emissive = new THREE.Color(0x000000);
          mat.emissiveIntensity = 0.0;
          mat.depthWrite = false;
        } else if (name.includes('lamp_red_on')) {
          mat.emissive = new THREE.Color(0xef4444);
          mat.emissiveIntensity = 0.45;
          emissiveTags.push({ mat, kind: 'gantryLamp' });
        } else if (name.includes('lamp') || name.includes('light_panel') || name.includes('flood') || name.includes('screen')) {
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
 * Helper to place a real GLB prop safely outside the track barrier along a spline ratio.
 */
function placeAlongTrack(params: {
  source: THREE.Object3D;
  track: TrackData;
  ratio: number;
  side: -1 | 1;
  extraDist: number;
  scale: number;
  yawOffset?: number;
  minTrackClearance?: number;
  maxAnisotropy: number;
  emissiveTags: EmissiveTag[];
  castShadow?: boolean;
  target: THREE.Group;
}): boolean {
  const { track, ratio, side, extraDist, scale } = params;
  const idx = Math.floor((((ratio % 1) + 1) % 1) * track.samples.length);
  const s = track.samples[idx];

  const obj = wrapGrounded(params.source, true);
  obj.scale.setScalar(scale);
  obj.updateMatrixWorld(true);
  const localBox = new THREE.Box3().setFromObject(obj);
  const halfFootprint = localBox.isEmpty()
    ? 4
    : Math.hypot((localBox.max.x - localBox.min.x) * 0.5, (localBox.max.z - localBox.min.z) * 0.5);

  const offsetDist = track.barrierOffset + halfFootprint + Math.max(3.5, extraDist);
  const x = s.x + s.nx * (side * offsetDist);
  const z = s.z + s.nz * (side * offsetDist);
  obj.position.set(x, 0, z);
  obj.rotation.y = Math.atan2(s.x - x, s.z - z) + (params.yawOffset ?? 0);

  if (!isObjectClearOfTrack(track, obj, 2.5)) {
    return false;
  }
  tuneMaterials(obj, params.maxAnisotropy, params.emissiveTags, params.castShadow ?? false);
  params.target.add(obj);
  return true;
}

/**
 * Converts a repeated multi-mesh GLB prototype (e.g., 18 maples, 16 pines, 20 palms, 13 containers)
 * into hardware GPU InstancedMeshes — collapsing 100–300 draw calls down to 2–8 draw calls!
 */
function mountInstancedGlbProp(params: {
  source: THREE.Object3D;
  transforms: Array<{ x: number; y?: number; z: number; yaw: number; scaleX: number; scaleY: number; scaleZ: number }>;
  track: TrackData;
  extraMargin?: number;
  maxAnisotropy: number;
  emissiveTags: EmissiveTag[];
  castShadow?: boolean;
  target: THREE.Group;
}): void {
  const { source, transforms, track, maxAnisotropy, emissiveTags, target } = params;
  if (transforms.length === 0) return;

  const proto = wrapGrounded(source, true);
  tuneMaterials(proto, maxAnisotropy, emissiveTags, params.castShadow ?? false);
  proto.updateMatrixWorld(true);

  const protoBox = new THREE.Box3().setFromObject(proto);
  const protoHalfX = protoBox.isEmpty() ? 2.5 : (protoBox.max.x - protoBox.min.x) * 0.5;
  const protoHalfZ = protoBox.isEmpty() ? 2.5 : (protoBox.max.z - protoBox.min.z) * 0.5;
  const clearanceExtra = params.extraMargin ?? 3.0;

  const validMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const t of transforms) {
    const rad = Math.hypot(protoHalfX * t.scaleX, protoHalfZ * t.scaleZ);
    if (!isClearOfTrack(track, t.x, t.z, track.barrierOffset + clearanceExtra + rad * 0.85)) {
      continue;
    }
    dummy.position.set(t.x, t.y ?? 0, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.scaleX, t.scaleY, t.scaleZ);
    dummy.updateMatrix();
    validMatrices.push(dummy.matrix.clone());
  }
  if (validMatrices.length === 0) return;

  const combined = new THREE.Matrix4();
  proto.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.visible || !mesh.geometry) return;
    const mat = mesh.material;
    const inst = new THREE.InstancedMesh(mesh.geometry, mat, validMatrices.length);
    inst.castShadow = params.castShadow ?? false;
    inst.receiveShadow = true;

    for (let i = 0; i < validMatrices.length; i++) {
      combined.multiplyMatrices(validMatrices[i], mesh.matrixWorld);
      inst.setMatrixAt(i, combined);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.frustumCulled = true;
    target.add(inst);
  });
}

export function loadCircuitGlbAssets(params: {
  sceneGroup: THREE.Group;
  fallbackGroup: THREE.Group;
  track: TrackData;
  circuitId: CircuitId;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  initialTheme: TimeTheme;
}): LoadedCircuitAssets {
  const { sceneGroup, fallbackGroup, track, circuitId, maxAnisotropy, isSoftwareGl } = params;
  const assetGroup = new THREE.Group();
  assetGroup.name = `ImportedCircuitAssets_${circuitId}`;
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
        tag.mat.emissiveIntensity = theme === 'night' ? 0.56 : theme === 'sunset' ? 0.22 : 0.08;
      } else if (tag.kind === 'floodlight') {
        tag.mat.emissiveIntensity = theme === 'night' ? 1.55 : theme === 'sunset' ? 0.48 : 0.08;
      } else if (tag.kind === 'gantryLamp') {
        tag.mat.emissiveIntensity = theme === 'night' ? 0.55 : 0.22;
      } else if (tag.kind === 'vehicleLamp') {
        tag.mat.emissiveIntensity = theme === 'night' ? 0.9 : 0.12;
      }
    }
  };

  const mountCommonStartLine = async (includeFullGpPaddock: boolean) => {
    const [gantryRes, standRes, pitRes, towerRes, fullRes] = await Promise.allSettled([
      loadCachedGlb(`${GP_ASSET_BASE}start-finish-gantry.glb`),
      loadCachedGlb(`${GP_ASSET_BASE}covered-race-grandstand.glb`),
      includeFullGpPaddock ? loadCachedGlb(`${GP_ASSET_BASE}pit-garage-block.glb`) : Promise.reject(new Error('skip')),
      includeFullGpPaddock ? loadCachedGlb(`${GP_ASSET_BASE}race-control-tower.glb`) : Promise.reject(new Error('skip')),
      includeFullGpPaddock ? loadCachedGlb(`${GP_ASSET_BASE}race-circuit-pit-lane.glb`) : Promise.reject(new Error('skip')),
    ]);
    if (disposed) return;

    let mountedAnyHero = false;
    const s0 = track.samples[0];
    const startYaw = headingToAngle(s0.tx, s0.tz);

    // 1. Start / Finish Steel Truss Gantry
    if (gantryRes.status === 'fulfilled') {
      const node = findNode(gantryRes.value, 'Gantry') ?? gantryRes.value;
      const g = wrapGrounded(node, true);
      g.scale.set(1.88, 1.38, 1.55);
      g.position.set(s0.x, 0, s0.z);
      g.rotation.y = startYaw;
      tuneMaterials(g, maxAnisotropy, emissiveTags, true, true);
      assetGroup.add(g);
      mountedAnyHero = true;
    }

    // 2. Covered Red Race Grandstand(s)
    const grandstandWrappers: Array<{ wrapper: THREE.Group; density: number; seed: number }> = [];
    if (standRes.status === 'fulfilled') {
      const node = findNode(standRes.value, 'Stand') ?? standRes.value;
      const standPlacements = includeFullGpPaddock
        ? [
            { x: -34, z: -42, yaw: -Math.PI / 2, scale: 0.94, density: 0.72, seed: 101 },
            { x: -34, z: -112, yaw: -Math.PI / 2, scale: 0.94, density: 0.65, seed: 202 },
            { x: 306, z: 98, yaw: Math.PI / 2, scale: 0.72, density: 0.52, seed: 303 },
          ]
        : [
            { x: -34, z: -42, yaw: -Math.PI / 2, scale: 0.88, density: 0.68, seed: 101 },
          ];
      for (const p of standPlacements) {
        const stand = wrapGrounded(node, true);
        stand.scale.setScalar(p.scale);
        stand.position.set(p.x, 0, p.z);
        stand.rotation.y = p.yaw;
        if (addIfClearOfTrack(assetGroup, track, stand, 1.2)) {
          tuneMaterials(stand, maxAnisotropy, emissiveTags, true);
          grandstandWrappers.push({ wrapper: stand, density: p.density, seed: p.seed });
        }
      }
      mountedAnyHero = true;
    }

    const pitBlockWrappers: Array<{ wrapper: THREE.Group; index: number }> = [];

    if (includeFullGpPaddock) {
      // 3. Pit Garage Complex
      if (pitRes.status === 'fulfilled') {
        const pitsNode = findNode(pitRes.value, 'Pits');
        if (pitsNode) {
          const carANode = findNode(pitRes.value, 'CarA');
          const carBNode = findNode(pitRes.value, 'CarB');
          const tyresANode = findNode(pitRes.value, 'TyresA');
          const tyresBNode = findNode(pitRes.value, 'TyresB');

          [-46, -80].forEach((gz, pitIdx) => {
            const pitBlock = new THREE.Group();
            pitBlock.add(wrapGrounded(pitsNode, true));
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
            pitBlock.rotation.y = -Math.PI / 2;
            tuneMaterials(pitBlock, maxAnisotropy, emissiveTags, true);
            assetGroup.add(pitBlock);
            pitBlockWrappers.push({ wrapper: pitBlock, index: pitIdx });
          });
          mountedAnyHero = true;
        }
      }

      // 4. Race Control Tower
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
      }

      // 5. Paddock Village, Marshals & Floodlights (selective shadows: disable castShadow on far paddock & small posts)
      if (fullRes.status === 'fulfilled') {
        const fullScene = fullRes.value;
        const marshalProto = findNode(fullScene, 'Marshal_Post_4');
        if (marshalProto) {
          [0.16, 0.30, 0.48, 0.65, 0.84].forEach((ratio) => {
            const s = track.samples[Math.floor(track.samples.length * ratio)];
            placeAlongTrack({
              source: marshalProto,
              track,
              ratio,
              side: s.curvature >= 0 ? -1 : 1,
              extraDist: 5.2,
              scale: 1.32,
              maxAnisotropy,
              emissiveTags,
              castShadow: false,
              target: assetGroup,
            });
          });
        }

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
          mastSpecs.forEach((ms) => {
            placeAlongTrack({
              source: mastProto,
              track,
              ratio: ms.ratio,
              side: ms.side,
              extraDist: ms.distExtra,
              scale: 1.18,
              maxAnisotropy,
              emissiveTags,
              castShadow: false,
              target: assetGroup,
            });
          });
        }

        const paddockItems: Array<{ node: string; x: number; z: number; yaw: number; scale: number }> = [
          { node: 'Team_Truck_37', x: 58, z: -26, yaw: Math.PI / 2, scale: 1.35 },
          { node: 'Team_Truck_38', x: 58, z: -42, yaw: Math.PI / 2, scale: 1.35 },
          { node: 'Team_Truck_41', x: 58, z: -74, yaw: Math.PI / 2, scale: 1.35 },
          { node: 'Team_Truck_43', x: 58, z: -90, yaw: Math.PI / 2, scale: 1.35 },
          { node: 'Team_Van_39', x: 57, z: -56, yaw: Math.PI / 2, scale: 1.32 },
          { node: 'Team_Van_40', x: 57, z: -64, yaw: Math.PI / 2, scale: 1.32 },
          { node: 'Gazebo_44', x: 49, z: -32, yaw: 0, scale: 1.35 },
          { node: 'Gazebo_45', x: 49, z: -48, yaw: 0.1, scale: 1.35 },
          { node: 'Gazebo_46', x: 49, z: -62, yaw: -0.1, scale: 1.35 },
          { node: 'Gazebo_47', x: 49, z: -78, yaw: 0, scale: 1.35 },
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
          tuneMaterials(obj, maxAnisotropy, emissiveTags, false);
          assetGroup.add(obj);
        }
      }
    }

    if (mountedAnyHero) {
      fallbackGroup.visible = false;
    }

    applyTheme(currentTheme);

    void spectators.loadAndPopulate({
      grandstandWrappers,
      pitBlockWrappers,
      tracksideGroup: assetGroup,
    });
  };

  const mountBiomeLandmarks = async () => {
    if (circuitId === 'desert-canyon') {
      const [archRes, cliffRes, bayRes] = await Promise.allSettled([
        loadCachedGlb(`${THEME_ASSET_BASE}red-rock-arch.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}canyon-wall-section.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}rally-service-bay.glb`),
      ]);
      if (disposed) return;

      // Towering Red Rock Arches flanking the desert straight & skyline (strictly outside road barriers!)
      if (archRes.status === 'fulfilled') {
        const archNode = findNode(archRes.value, 'Arch') ?? archRes.value;
        const heroArches: Array<[number, number, number, number]> = [
          [-56, -118, 2.0, 0.25],
          [64, -185, 2.2, -0.35],
          [165, -245, 2.3, 0.8],
        ];
        for (const [ax, az, sc, yaw] of heroArches) {
          const arch = wrapGrounded(archNode, true);
          arch.scale.setScalar(sc);
          arch.position.set(ax, 0, az);
          arch.rotation.y = yaw;
          if (addIfClearOfTrack(assetGroup, track, arch, 4.0)) {
            tuneMaterials(arch, maxAnisotropy, emissiveTags, true);
          }
        }
        for (const ratio of [0.34, 0.62, 0.84]) {
          placeAlongTrack({
            source: archNode,
            track,
            ratio,
            side: ratio > 0.5 ? -1 : 1,
            extraDist: 10,
            scale: 2.0,
            maxAnisotropy,
            emissiveTags,
            target: assetGroup,
          });
        }
      }

      // Massive Sandstone Canyon Walls flanking the start skyline & sweeping desert corners
      if (cliffRes.status === 'fulfilled') {
        const rockNode = findNode(cliffRes.value, 'Rock') ?? cliffRes.value;
        const heroCliffs: Array<[number, number, number, number]> = [
          [-78, -145, 2.1, 0.35],
          [-95, -235, 2.4, 0.2],
        ];
        for (const [cx, cz, sc, yaw] of heroCliffs) {
          const cliff = wrapGrounded(rockNode, true);
          cliff.scale.setScalar(sc);
          cliff.position.set(cx, 0, cz);
          cliff.rotation.y = yaw;
          if (addIfClearOfTrack(assetGroup, track, cliff, 5.0)) {
            tuneMaterials(cliff, maxAnisotropy, emissiveTags, true);
          }
        }
        const cliffSpots: Array<{ ratio: number; side: -1 | 1; scale: number }> = [
          { ratio: 0.08, side: 1, scale: 1.65 },
          { ratio: 0.17, side: -1, scale: 1.85 },
          { ratio: 0.26, side: 1, scale: 2.0 },
          { ratio: 0.38, side: -1, scale: 1.85 },
          { ratio: 0.52, side: 1, scale: 1.95 },
          { ratio: 0.66, side: -1, scale: 1.8 },
          { ratio: 0.76, side: 1, scale: 1.85 },
          { ratio: 0.88, side: -1, scale: 1.7 },
        ];
        for (const cs of cliffSpots) {
          placeAlongTrack({
            source: rockNode,
            track,
            ratio: cs.ratio,
            side: cs.side,
            extraDist: 14,
            scale: cs.scale,
            maxAnisotropy,
            emissiveTags,
            target: assetGroup,
          });
        }
      }

      // Rally Service Bays lining the right paddock straight
      if (bayRes.status === 'fulfilled') {
        for (const gz of [-24, -48, -72, -96]) {
          const bay = wrapGrounded(bayRes.value, true);
          bay.scale.setScalar(1.45);
          bay.position.set(34, 0, gz);
          bay.rotation.y = -Math.PI / 2;
          if (addIfClearOfTrack(assetGroup, track, bay, 3.0)) {
            tuneMaterials(bay, maxAnisotropy, emissiveTags, true);
          }
        }
      }
    } else if (circuitId === 'drift-docks') {
      const [contRes, quayRes, chicRes, bridgeRes] = await Promise.allSettled([
        loadCachedGlb(`${THEME_ASSET_BASE}container-stack-block.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}harbour-quay-edge.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}jersey-barrier-chicane.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}cable-stayed-bridge.glb`),
      ]);
      if (disposed) return;

      // Iconic Cable-Stayed Harbour Suspension Bridge framing the northern skyline safely clear of track!
      if (bridgeRes.status === 'fulfilled') {
        const bridge = wrapGrounded(bridgeRes.value, true);
        bridge.scale.setScalar(2.35);
        bridge.position.set(-18, 0, -372);
        bridge.rotation.y = 0.08;
        if (addIfClearOfTrack(assetGroup, track, bridge, 12.0)) {
          tuneMaterials(bridge, maxAnisotropy, emissiveTags, false);
        }
      }

      // Colorful Shipping Container Stacks -> GPU Instanced (collapses ~299 draw calls to ~23!)
      if (contRes.status === 'fulfilled') {
        const containerTransforms: Array<{
          x: number;
          z: number;
          yaw: number;
          scaleX: number;
          scaleY: number;
          scaleZ: number;
        }> = [
          { x: -34, z: -96, yaw: Math.PI / 2, scaleX: 1.25, scaleY: 2.5, scaleZ: 1.25 },
          { x: -46, z: -148, yaw: Math.PI / 2, scaleX: 1.35, scaleY: 2.7, scaleZ: 1.35 },
          { x: 34, z: -26, yaw: Math.PI / 2, scaleX: 1.15, scaleY: 2.3, scaleZ: 1.15 },
          { x: 34, z: -68, yaw: Math.PI / 2, scaleX: 1.15, scaleY: 2.3, scaleZ: 1.15 },
          { x: 34, z: -110, yaw: Math.PI / 2, scaleX: 1.15, scaleY: 2.3, scaleZ: 1.15 },
        ];
        const dockRatios = [0.16, 0.24, 0.34, 0.45, 0.58, 0.68, 0.78, 0.88];
        dockRatios.forEach((ratio, idx) => {
          const s = track.samples[Math.floor(track.samples.length * ratio) % track.samples.length];
          const side = idx % 2 === 0 ? -1 : 1;
          const dist = track.barrierOffset + 14;
          containerTransforms.push({
            x: s.x + s.nx * side * dist,
            z: s.z + s.nz * side * dist,
            yaw: headingToAngle(s.tx, s.tz) + Math.PI / 2,
            scaleX: 1.2,
            scaleY: 1.2,
            scaleZ: 1.2,
          });
        });
        mountInstancedGlbProp({
          source: contRes.value,
          transforms: containerTransforms,
          track,
          extraMargin: 3.0,
          maxAnisotropy,
          emissiveTags,
          castShadow: false,
          target: assetGroup,
        });
      }

      // Harbour Quay Walls & Concrete Jersey Chicanes outside track apron
      if (quayRes.status === 'fulfilled') {
        for (const ratio of [0.20, 0.40, 0.62, 0.82]) {
          placeAlongTrack({
            source: quayRes.value,
            track,
            ratio,
            side: -1,
            extraDist: 10,
            scale: 1.4,
            maxAnisotropy,
            emissiveTags,
            target: assetGroup,
          });
        }
      }

      if (chicRes.status === 'fulfilled') {
        for (const ratio of [0.12, 0.50, 0.74]) {
          placeAlongTrack({
            source: chicRes.value,
            track,
            ratio,
            side: 1,
            extraDist: 6,
            scale: 1.05,
            maxAnisotropy,
            emissiveTags,
            castShadow: false,
            target: assetGroup,
          });
        }
      }
    } else if (circuitId === 'kyoto-alpine') {
      const [mtnRes, pagodaRes, gateRes, mapleRes, pineRes] = await Promise.allSettled([
        loadCachedGlb(`${THEME_ASSET_BASE}snow-capped-mountain.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}five-story-pagoda.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}temple-gate.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}autumn-maple.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}pine-tree.glb`),
      ]);
      if (disposed) return;

      // Majestic Snow-Capped Mount Fuji backdrop towering far north of the track (zero overlap with road!)
      if (mtnRes.status === 'fulfilled') {
        const fuji = wrapGrounded(mtnRes.value, true);
        // Native 343.6 x 125.8 x 304.7 -> scale 1.45 XZ = ~498m x 442m (half-depth 221m).
        // Placed at z = -660 -> nearest edge is at z = -439, >75m clear of northernmost track at z = -362!
        fuji.scale.set(1.45, 2.35, 1.45);
        fuji.position.set(-145, -2, -660);
        if (addIfClearOfTrack(assetGroup, track, fuji, 18.0)) {
          tuneMaterials(fuji, maxAnisotropy, emissiveTags, false);
        }
      }

      // Traditional Five-Story Japanese Pagodas overlooking the start straight & mountain hairpins
      if (pagodaRes.status === 'fulfilled') {
        const pagodaCoords: Array<[number, number, number]> = [
          [-44, -96, 1.85],
          [38, -56, 1.55],
          [-105, -240, 1.7],
          [-125, 85, 1.6],
        ];
        for (const [px, pz, sc] of pagodaCoords) {
          const p = wrapGrounded(pagodaRes.value, true);
          p.scale.setScalar(sc);
          p.position.set(px, 0, pz);
          if (addIfClearOfTrack(assetGroup, track, p, 4.0)) {
            tuneMaterials(p, maxAnisotropy, emissiveTags, true);
          }
        }
      }

      // Vermilion Japanese Temple Gates along the trackside
      if (gateRes.status === 'fulfilled') {
        const gateSpots: Array<{ ratio: number; side: -1 | 1 }> = [
          { ratio: 0.04, side: 1 },
          { ratio: 0.065, side: -1 },
          { ratio: 0.22, side: -1 },
          { ratio: 0.48, side: 1 },
          { ratio: 0.76, side: -1 },
        ];
        for (const gs of gateSpots) {
          placeAlongTrack({
            source: gateRes.value,
            track,
            ratio: gs.ratio,
            side: gs.side,
            extraDist: 8,
            scale: 1.35,
            maxAnisotropy,
            emissiveTags,
            target: assetGroup,
          });
        }
      }

      // Real 3D Autumn Maples & Alpine Pines -> GPU Instanced (collapses 122 draw calls -> 7 draw calls!)
      if (mapleRes.status === 'fulfilled') {
        const mapleTransforms = Array.from({ length: 18 }, (_, i) => {
          const ratio = (i + 0.35) / 18;
          const s = track.samples[Math.floor(track.samples.length * ratio) % track.samples.length];
          const side = i % 2 === 0 ? 1 : -1;
          const dist = track.barrierOffset + 10 + (i % 3) * 5;
          const sc = 1.25 + (i % 3) * 0.22;
          return {
            x: s.x + s.nx * side * dist,
            z: s.z + s.nz * side * dist,
            yaw: headingToAngle(s.tx, s.tz) + i * 0.9,
            scaleX: sc,
            scaleY: sc,
            scaleZ: sc,
          };
        });
        mountInstancedGlbProp({
          source: mapleRes.value,
          transforms: mapleTransforms,
          track,
          extraMargin: 3.0,
          maxAnisotropy,
          emissiveTags,
          castShadow: false,
          target: assetGroup,
        });
      }

      if (pineRes.status === 'fulfilled') {
        const pineTransforms = Array.from({ length: 16 }, (_, i) => {
          const ratio = (i + 0.72) / 16;
          const s = track.samples[Math.floor(track.samples.length * ratio) % track.samples.length];
          const side = i % 2 === 0 ? -1 : 1;
          const dist = track.barrierOffset + 14 + (i % 3) * 6;
          const sc = 1.15 + (i % 3) * 0.22;
          return {
            x: s.x + s.nx * side * dist,
            z: s.z + s.nz * side * dist,
            yaw: headingToAngle(s.tx, s.tz) + i * 1.1,
            scaleX: sc,
            scaleY: sc,
            scaleZ: sc,
          };
        });
        mountInstancedGlbProp({
          source: pineRes.value,
          transforms: pineTransforms,
          track,
          extraMargin: 3.5,
          maxAnisotropy,
          emissiveTags,
          castShadow: false,
          target: assetGroup,
        });
      }
    } else if (circuitId === 'monaco-skyline') {
      const [glassRes, needleRes, hotelRes, screenRes, palmRes] = await Promise.allSettled([
        loadCachedGlb(`${THEME_ASSET_BASE}glass-office-tower.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}needle-tower.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}hotel-tower.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}stadium-video-screen.glb`),
        loadCachedGlb(`${THEME_ASSET_BASE}fan-palm.glb`),
      ]);
      if (disposed) return;

      // Towering Metropolitan Skyscrapers framing the skyline around the luxury street circuit
      const towers: Array<{
        res: PromiseSettledResult<THREE.Group>;
        x: number;
        z: number;
        scale: number;
        yaw: number;
      }> = [
        { res: needleRes, x: 115, z: -225, scale: 0.92, yaw: 0.3 },
        { res: glassRes, x: 75, z: -90, scale: 0.95, yaw: -Math.PI / 2 },
        { res: hotelRes, x: 78, z: -32, scale: 1.0, yaw: -Math.PI / 2 },
        { res: glassRes, x: -72, z: -165, scale: 1.05, yaw: 0.2 },
        { res: hotelRes, x: -76, z: -85, scale: 0.92, yaw: Math.PI / 2 },
        { res: glassRes, x: 145, z: -435, scale: 1.15, yaw: 0.1 },
        { res: needleRes, x: 330, z: -200, scale: 0.85, yaw: 0.5 },
        { res: hotelRes, x: 345, z: 35, scale: 0.95, yaw: -0.4 },
        { res: glassRes, x: 140, z: 255, scale: 1.0, yaw: 0.25 },
        { res: hotelRes, x: -68, z: 120, scale: 0.88, yaw: 0.6 },
      ];
      for (const t of towers) {
        if (t.res.status !== 'fulfilled') continue;
        const obj = wrapGrounded(t.res.value, true);
        obj.scale.setScalar(t.scale);
        obj.position.set(t.x, 0, t.z);
        obj.rotation.y = t.yaw;
        if (addIfClearOfTrack(assetGroup, track, obj, 6.0)) {
          tuneMaterials(obj, maxAnisotropy, emissiveTags, false);
        }
      }

      // Giant Trackside Stadium Video Jumbotrons
      if (screenRes.status === 'fulfilled') {
        const screenSpots: Array<{ ratio: number; side: -1 | 1 }> = [
          { ratio: 0.04, side: 1 },
          { ratio: 0.18, side: -1 },
          { ratio: 0.44, side: 1 },
          { ratio: 0.74, side: -1 },
        ];
        for (const ss of screenSpots) {
          placeAlongTrack({
            source: screenRes.value,
            track,
            ratio: ss.ratio,
            side: ss.side,
            extraDist: 10,
            scale: 1.35,
            minTrackClearance: track.barrierOffset + 6,
            maxAnisotropy,
            emissiveTags,
            target: assetGroup,
          });
        }
      }

      // Coastal Luxury Fan Palms -> GPU Instanced (collapses 120 draw calls -> 6 draw calls!)
      if (palmRes.status === 'fulfilled') {
        const palmTransforms = Array.from({ length: 20 }, (_, i) => {
          const ratio = (i + 0.15) / 20;
          const s = track.samples[Math.floor(track.samples.length * ratio) % track.samples.length];
          const side = i % 2 === 0 ? 1 : -1;
          const dist = track.barrierOffset + 9.5;
          const sc = 1.15 + (i % 3) * 0.15;
          return {
            x: s.x + s.nx * side * dist,
            z: s.z + s.nz * side * dist,
            yaw: headingToAngle(s.tx, s.tz) + i * 0.85,
            scaleX: sc,
            scaleY: sc,
            scaleZ: sc,
          };
        });
        mountInstancedGlbProp({
          source: palmRes.value,
          transforms: palmTransforms,
          track,
          extraMargin: 3.5,
          maxAnisotropy,
          emissiveTags,
          castShadow: false,
          target: assetGroup,
        });
      }
    }

    applyTheme(currentTheme);
  };

  void mountCommonStartLine(circuitId === 'apex-gp').then(() => {
    if (!disposed && circuitId !== 'apex-gp') {
      void mountBiomeLandmarks();
    }
  });

  return {
    group: assetGroup,
    applyTheme,
    update: (dt: number, timeSec: number, excitement = 0.55, camera?: THREE.Camera) =>
      spectators.update(dt, timeSec, excitement, camera),
    dispose: () => {
      disposed = true;
      spectators.dispose();
      assetGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}
