import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { extractFrustumPlanes, isSphereInFrustumAndRange } from './renderOptimizer';

export interface SpectatorSystem {
  loadAndPopulate: (params: {
    grandstandWrappers: Array<{ wrapper: THREE.Group; density: number; seed: number }>;
    pitBlockWrappers: Array<{ wrapper: THREE.Group; index: number }>;
    tracksideGroup: THREE.Group;
  }) => Promise<void>;
  update: (dt: number, timeSec: number, excitement?: number, camera?: THREE.Camera) => void;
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

interface HeroCrowdMember {
  obj: THREE.Object3D;
  bones: SpectatorBones;
  style: CheerStyle;
  baseY: number;
  baseYaw: number;
  wavePos: number;
  phase: number;
  speedMult: number;
  energy: number;
  flagCloth: THREE.Mesh | null;
  worldCenter: THREE.Vector3;
  worldCenterReady: boolean;
}

interface LoadedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

interface CrowdPlacement {
  matrix: THREE.Matrix4;
  shirtColor: THREE.Color;
  phase: number;
  speedMult: number;
  wavePos: number;
  energy: number;
  hasFlag: boolean;
  isCheckeredFlag: boolean;
  flagColor: THREE.Color;
}

interface CrowdShaderUniforms {
  uTime: { value: number };
  uExcitement: { value: number };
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

const IGNORE_TINT_REGEX = /skin|eye|hair|face|shoe|sole|sneaker|steel|strap|pants|trouser|jean|short|belt|hat|cap/i;

// Cached baked static cheering geometries per low-poly GLB (built once across circuit switches)
const bakedCrowdGeoCache = new Map<string, THREE.BufferGeometry>();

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
 * Bakes a rigged low-poly spectator GLB into ONE single static BufferGeometry posed
 * in a lively raised-arm cheering stance, preserving original skin/hair/pants vertex
 * colors (`aBaseColor`), shirt tint mask (`aTintMask`), and upper-body/arm cheer weights
 * (`aCheerMask`) so hundreds of spectators render in 1 GPU-instanced draw call with
 * zero CPU skeleton skinning!
 */
function bakeStaticCheeringGeometry(fileKey: string, loaded: LoadedModel): THREE.BufferGeometry | null {
  const cached = bakedCrowdGeoCache.get(fileKey);
  if (cached) return cached;

  const clone = SkeletonUtils.clone(loaded.scene);
  const bones = extractSpectatorBones(clone);

  // Pose into a natural joyful raised-arm V-cheer posture before baking skinning weights
  if (bones.upperArmL) {
    bones.upperArmL.rotation.z = 1.62;
    bones.upperArmL.rotation.x = -0.26;
  }
  if (bones.lowerArmL) {
    bones.lowerArmL.rotation.z = 0.34;
  }
  if (bones.upperArmR) {
    bones.upperArmR.rotation.z = -1.62;
    bones.upperArmR.rotation.x = -0.26;
  }
  if (bones.lowerArmR) {
    bones.lowerArmR.rotation.z = -0.34;
  }
  if (bones.chest) {
    bones.chest.rotation.x = 0.08;
  }

  clone.updateMatrixWorld(true);

  const parts: THREE.BufferGeometry[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh === true;
    const skinnedMesh = isSkinned ? (mesh as THREE.SkinnedMesh) : null;
    if (skinnedMesh?.skeleton) {
      skinnedMesh.skeleton.update();
    }

    const srcGeo = mesh.geometry;
    const posAttr = srcGeo.attributes.position;
    if (!posAttr) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups =
      srcGeo.groups && srcGeo.groups.length > 0
        ? srcGeo.groups
        : [{ start: 0, count: srcGeo.index ? srcGeo.index.count : posAttr.count, materialIndex: 0 }];

    const indexAttr = srcGeo.index;

    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0] ?? mats[0];
      const matName = mat?.name || '';
      const isStd = mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial;
      if (isStd && mat.color) {
        tmpColor.copy(mat.color);
      } else {
        tmpColor.setHex(0xcbd5e1);
      }
      // Subtle tint mask: tint shirts/jackets/tops while keeping skin/hair/pants/shoes authentic
      const tintMask = IGNORE_TINT_REGEX.test(matName) ? 0.0 : 1.0;

      const vertCount = grp.count;
      if (vertCount <= 0) continue;

      const positions = new Float32Array(vertCount * 3);
      const baseColors = new Float32Array(vertCount * 3);
      const tintMasks = new Float32Array(vertCount);

      for (let i = 0; i < vertCount; i++) {
        const srcIdx = indexAttr ? indexAttr.getX(grp.start + i) : grp.start + i;
        tmpPos.fromBufferAttribute(posAttr, srcIdx);
        if (skinnedMesh) {
          skinnedMesh.applyBoneTransform(srcIdx, tmpPos);
        }
        tmpPos.applyMatrix4(mesh.matrixWorld);

        const o3 = i * 3;
        positions[o3] = tmpPos.x;
        positions[o3 + 1] = tmpPos.y;
        positions[o3 + 2] = tmpPos.z;

        baseColors[o3] = tmpColor.r;
        baseColors[o3 + 1] = tmpColor.g;
        baseColors[o3 + 2] = tmpColor.b;
        tintMasks[i] = tintMask;
      }

      const partGeo = new THREE.BufferGeometry();
      partGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      partGeo.setAttribute('aBaseColor', new THREE.BufferAttribute(baseColors, 3));
      partGeo.setAttribute('aTintMask', new THREE.BufferAttribute(tintMasks, 1));
      partGeo.computeVertexNormals();
      parts.push(partGeo);
    }
  });

  if (parts.length === 0) return null;

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;

  // Ground feet cleanly at Y = 0 and compute per-vertex cheer/arm weights for GPU animation
  merged.computeBoundingBox();
  const bb = merged.boundingBox!;
  const minY = bb.min.y;
  const height = Math.max(0.5, bb.max.y - minY);
  const posAttr = merged.attributes.position as THREE.BufferAttribute;
  const cheerMask = new Float32Array(posAttr.count * 2);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i) - minY;
    posAttr.setY(i, y);

    const normY = Math.max(0, Math.min(1, y / height));
    // Smooth arm & upper-torso weight: feet (0..0.45) stay grounded on stand/floor during arm pump,
    // shoulders & raised arms (0.58..1.0) pump energetically!
    const upperWeight = Math.max(0, Math.min(1, (normY - 0.52) / 0.44));
    const armOut = Math.max(0, Math.min(1, (Math.abs(x) - 0.14) / 0.32));
    cheerMask[i * 2] = Math.min(1, upperWeight * (0.42 + armOut * 0.85));
    cheerMask[i * 2 + 1] = x >= 0 ? 1.0 : -1.0;
  }
  posAttr.needsUpdate = true;
  merged.setAttribute('aCheerMask', new THREE.BufferAttribute(cheerMask, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  bakedCrowdGeoCache.set(fileKey, merged);
  return merged;
}

/**
 * Creates a PBR MeshStandardMaterial extended via onBeforeCompile for GPU-instanced
 * stadium crowds: per-instance shirt colors + GPU-driven jumping, arm pumping, and
 * rolling stadium Mexican Wave with ZERO CPU skeleton overhead.
 */
function createInstancedCrowdMaterial(uniforms: CrowdShaderUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.52,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcitement = uniforms.uExcitement;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aBaseColor;
        attribute float aTintMask;
        attribute vec2 aCheerMask;
        attribute vec3 aCrowdShirt;
        attribute vec4 aCrowdAnim;
        uniform float uTime;
        uniform float uExcitement;
        varying vec3 vCrowdColor;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCrowdColor = mix(aBaseColor, aCrowdShirt, aTintMask);
        float cPhase = aCrowdAnim.x;
        float cSpeed = aCrowdAnim.y;
        float cWavePos = aCrowdAnim.z;
        float cEnergy = aCrowdAnim.w;
        float cHype = 0.55 + uExcitement * 0.80;
        float cTempo = 1.0 + uExcitement * 0.35;
        float ct = uTime * cSpeed * cTempo + cPhase;

        float rawWave = sin(uTime * 2.4 - cWavePos);
        float crest = max(0.0, (rawWave - 0.12) / 0.88);
        crest = crest * crest;

        float hop = max(0.0, sin(ct * 6.0));
        float jump = (hop * hop * 0.22 + crest * 0.30) * cEnergy * cHype;
        float armWave = sin(ct * 6.4 + aCheerMask.y * 0.45);
        float armLift = (armWave * 0.13 + crest * 0.20) * aCheerMask.x * cHype;
        float sway = sin(ct * 3.0) * 0.055 * aCheerMask.x;

        transformed.y += jump + armLift;
        transformed.x += sway + aCheerMask.y * armWave * 0.045 * aCheerMask.x;
        transformed.z += cos(ct * 3.0) * 0.035 * aCheerMask.x;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCrowdColor;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= vCrowdColor;`,
      );
  };
  mat.customProgramCacheKey = () => 'apex_instanced_crowd_v1';

  return mat;
}

/**
 * GPU-instanced waving flag geometry (pole + cloth combined into 1 draw call!)
 * Cloth ripples in the GPU vertex shader and jumps in sync with the spectator holding it.
 */
function createCombinedFlagGeometry(): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.015, 0.018, 1.15, 5);
  pole.translate(0, 0.575, 0);
  const poleCount = pole.attributes.position.count;
  const poleMask = new Float32Array(poleCount); // 0 = rigid metallic pole
  pole.setAttribute('aClothMask', new THREE.BufferAttribute(poleMask, 1));
  if (!pole.attributes.uv) {
    pole.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(poleCount * 2), 2));
  }

  const cloth = new THREE.PlaneGeometry(0.68, 0.44, 5, 2);
  cloth.translate(0.35, 0.96, 0);
  const clothPos = cloth.attributes.position;
  const clothMask = new Float32Array(clothPos.count);
  for (let i = 0; i < clothPos.count; i++) {
    // Smoothly ramp cloth ripple from 0 at pole edge to 1 at trailing edge
    clothMask[i] = Math.max(0.05, Math.min(1.0, clothPos.getX(i) / 0.68));
  }
  cloth.setAttribute('aClothMask', new THREE.BufferAttribute(clothMask, 1));

  // Normalize both geometries to non-indexed before merging
  const pNonIdx = pole.toNonIndexed();
  const cNonIdx = cloth.toNonIndexed();
  pole.dispose();
  cloth.dispose();

  const merged = BufferGeometryUtils.mergeGeometries([pNonIdx, cNonIdx], false);
  pNonIdx.dispose();
  cNonIdx.dispose();
  return merged!;
}

function createInstancedFlagMaterial(
  uniforms: CrowdShaderUniforms,
  checkeredMap: THREE.Texture | null,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(checkeredMap ? { map: checkeredMap } : {}),
    roughness: 0.68,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcitement = uniforms.uExcitement;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aClothMask;
        attribute vec3 aFlagColor;
        attribute vec4 aCrowdAnim;
        uniform float uTime;
        uniform float uExcitement;
        varying vec3 vFlagColor;
        varying float vClothMask;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFlagColor = aFlagColor;
        vClothMask = aClothMask;
        float fPhase = aCrowdAnim.x;
        float fSpeed = aCrowdAnim.y;
        float fWavePos = aCrowdAnim.z;
        float fEnergy = aCrowdAnim.w;
        float fHype = 0.55 + uExcitement * 0.80;
        float fTempo = 1.0 + uExcitement * 0.35;
        float ft = uTime * fSpeed * fTempo + fPhase;

        float rawWave = sin(uTime * 2.4 - fWavePos);
        float crest = max(0.0, (rawWave - 0.12) / 0.88);
        crest = crest * crest;
        float hop = max(0.0, sin(ft * 6.0));
        float jump = (hop * hop * 0.22 + crest * 0.30) * fEnergy * fHype;

        // Sweep flag pole side-to-side + flutter cloth tip
        float sweep = sin(ft * 5.2) * 0.24 * fHype;
        float flutter = sin(uTime * 12.0 + fPhase + position.x * 7.5) * 0.12 * aClothMask;
        transformed.x += sweep * position.y;
        transformed.z += flutter;
        transformed.y += jump;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFlagColor;
        varying float vClothMask;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 poleCol = vec3(0.62, 0.66, 0.72);
        diffuseColor.rgb *= mix(poleCol, vFlagColor, step(0.02, vClothMask));`,
      );
  };
  mat.customProgramCacheKey = () => (checkeredMap ? 'apex_instanced_flag_chk_v1' : 'apex_instanced_flag_col_v1');
  return mat;
}

/**
 * Builds a single GPU-instanced Stadium Camera Flash system (1 draw call for all 36+ flashes).
 */
function createInstancedCameraFlashes(
  positions: Array<{ pos: THREE.Vector3; phase: number; period: number }>,
  flashTex: THREE.Texture,
  uniforms: CrowdShaderUniforms,
): THREE.InstancedMesh {
  const geo = new THREE.InstancedBufferGeometry();
  const basePlane = new THREE.PlaneGeometry(0.95, 0.95);
  geo.copy(basePlane as unknown as THREE.InstancedBufferGeometry);
  basePlane.dispose();

  const count = positions.length;
  const flashParams = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    flashParams[i * 2] = positions[i].phase;
    flashParams[i * 2 + 1] = positions[i].period;
  }
  geo.setAttribute('aFlashParam', new THREE.InstancedBufferAttribute(flashParams, 2));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uExcitement: uniforms.uExcitement,
      uMap: { value: flashTex },
    },
    vertexShader: `
      attribute vec2 aFlashParam;
      uniform float uTime;
      uniform float uExcitement;
      varying vec2 vUv;
      varying float vPulse;

      void main() {
        vUv = uv;
        float period = aFlashParam.y / (0.85 + uExcitement * 0.9);
        float localT = mod(uTime + aFlashParam.x, period);
        float isLit = step(localT, 0.085);
        float pulse = isLit * sin((localT / 0.085) * 3.14159265) * (0.65 + uExcitement * 0.35);
        vPulse = pulse;

        // Collapse invisible flashes to zero scale so fragment work is near zero
        vec3 pos = position * isLit;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vPulse;

      void main() {
        if (vPulse < 0.02) discard;
        vec4 tex = texture2D(uMap, vUv);
        gl_FragColor = vec4(tex.rgb, tex.a * vPulse);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.copy(positions[i].pos);
    dummy.rotation.set(0, Math.PI, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.frustumCulled = true;
  return inst;
}

/**
 * Clones a close-up hero rigged GLTF spectator for the Start/Finish VIP front row
 * (strictly capped to a tiny count + frustum/distance culled so cost is negligible).
 */
function instantiateHeroCharacter(
  loaded: LoadedModel,
  maxAnisotropy: number,
  matCache: Map<string, THREE.Material>,
): { holder: THREE.Group; bones: SpectatorBones } {
  const holder = new THREE.Group();
  const clone = SkeletonUtils.clone(loaded.scene);
  holder.add(clone);

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    // Never cast expensive skinned shadows into the real-time shadow map!
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;

    const processMat = (orig: THREE.Material): THREE.Material => {
      if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;
      const cacheKey = orig.uuid;
      if (matCache.has(cacheKey)) {
        return matCache.get(cacheKey)!;
      }
      const mat = orig.clone();
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap]) {
        if (tex) tex.anisotropy = Math.min(4, maxAnisotropy);
      }
      mat.roughness = Math.max(mat.roughness, 0.72);
      mat.metalness = Math.min(mat.metalness, 0.12);
      mat.envMapIntensity = 0.55;
      matCache.set(cacheKey, mat);
      return mat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(processMat);
    } else if (mesh.material) {
      mesh.material = processMat(mesh.material);
    }
  });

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

  const heroMembers: HeroCrowdMember[] = [];
  const disposedGroups: THREE.Group[] = [];
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  let disposed = false;

  const crowdUniforms: CrowdShaderUniforms = {
    uTime: { value: 0 },
    uExcitement: { value: 0.55 },
  };

  const checkeredTex = createCheckeredFlagTexture();
  const flashTex = createCameraFlashTexture();
  ownedTexs.push(checkeredTex, flashTex);

  // Scratch frustum math buffers (zero GC per frame)
  const frustumPlanes = new Float32Array(24);
  const projScreenMatrix = new THREE.Matrix4();
  const camWorldPos = new THREE.Vector3();

  // Shared hero flag geometries/materials (for the 6 close-up start-line hero fans)
  const heroPoleGeo = new THREE.CylinderGeometry(0.014, 0.016, 1.05, 5);
  const heroPoleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
  const heroClothGeo = new THREE.PlaneGeometry(0.62, 0.42, 3, 1);
  heroClothGeo.translate(0.31, 0, 0);
  const heroCheckeredMat = new THREE.MeshStandardMaterial({
    map: checkeredTex,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  ownedGeos.push(heroPoleGeo, heroClothGeo);
  ownedMats.push(heroPoleMat, heroCheckeredMat);

  const attachHeroFlag = (handBone: THREE.Object3D | null): THREE.Mesh | null => {
    if (!handBone) return null;
    const pole = new THREE.Mesh(heroPoleGeo, heroPoleMat);
    pole.position.set(0, 0.48, 0.04);
    pole.rotation.x = 0.25;
    const cloth = new THREE.Mesh(heroClothGeo, heroCheckeredMat);
    cloth.position.set(0, 0.34, 0);
    pole.add(cloth);
    handBone.add(pole);
    return cloth;
  };

  const loadOne = (file: string): Promise<LoadedModel> =>
    loader.loadAsync(file).then((gltf) => ({
      scene: gltf.scene,
      animations: gltf.animations || [],
    }));

  const buildInstancedBatch = (
    baseGeo: THREE.BufferGeometry,
    placements: CrowdPlacement[],
    mat: THREE.MeshStandardMaterial,
  ): THREE.InstancedMesh => {
    // Wrap cached base geometry in an InstancedBufferGeometry so per-instance attributes
    // can be disposed independently without touching the shared baked vertex buffers
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.setAttribute('position', baseGeo.attributes.position);
    instGeo.setAttribute('normal', baseGeo.attributes.normal);
    instGeo.setAttribute('aBaseColor', baseGeo.attributes.aBaseColor);
    instGeo.setAttribute('aTintMask', baseGeo.attributes.aTintMask);
    instGeo.setAttribute('aCheerMask', baseGeo.attributes.aCheerMask);
    if (baseGeo.index) instGeo.setIndex(baseGeo.index);

    const count = placements.length;
    const shirts = new Float32Array(count * 3);
    const anims = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      const p = placements[i];
      shirts[i * 3] = p.shirtColor.r;
      shirts[i * 3 + 1] = p.shirtColor.g;
      shirts[i * 3 + 2] = p.shirtColor.b;

      anims[i * 4] = p.phase;
      anims[i * 4 + 1] = p.speedMult;
      anims[i * 4 + 2] = p.wavePos;
      anims[i * 4 + 3] = p.energy;
    }

    instGeo.setAttribute('aCrowdShirt', new THREE.InstancedBufferAttribute(shirts, 3));
    instGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(anims, 4));
    ownedGeos.push(instGeo);

    const mesh = new THREE.InstancedMesh(instGeo, mat, count);
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, placements[i].matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) {
      // Expand bounding sphere slightly to account for vertical cheering jumps
      mesh.boundingSphere.radius += 1.4;
    }
    mesh.frustumCulled = true;
    return mesh;
  };

  const buildInstancedFlags = (
    baseFlagGeo: THREE.BufferGeometry,
    placements: CrowdPlacement[],
    mat: THREE.MeshStandardMaterial,
  ): THREE.InstancedMesh => {
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.setAttribute('position', baseFlagGeo.attributes.position);
    instGeo.setAttribute('normal', baseFlagGeo.attributes.normal);
    instGeo.setAttribute('uv', baseFlagGeo.attributes.uv);
    instGeo.setAttribute('aClothMask', baseFlagGeo.attributes.aClothMask);

    const count = placements.length;
    const colors = new Float32Array(count * 3);
    const anims = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      const p = placements[i];
      colors[i * 3] = p.flagColor.r;
      colors[i * 3 + 1] = p.flagColor.g;
      colors[i * 3 + 2] = p.flagColor.b;

      anims[i * 4] = p.phase;
      anims[i * 4 + 1] = p.speedMult;
      anims[i * 4 + 2] = p.wavePos;
      anims[i * 4 + 3] = p.energy;
    }

    instGeo.setAttribute('aFlagColor', new THREE.InstancedBufferAttribute(colors, 3));
    instGeo.setAttribute('aCrowdAnim', new THREE.InstancedBufferAttribute(anims, 4));
    ownedGeos.push(instGeo);

    const mesh = new THREE.InstancedMesh(instGeo, mat, count);
    const handOffset = new THREE.Matrix4().makeTranslation(0.32, 1.38, 0.08);
    const flagMat = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      flagMat.multiplyMatrices(placements[i].matrix, handOffset);
      mesh.setMatrixAt(i, flagMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1.6;
    mesh.frustumCulled = true;
    return mesh;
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

    const bakedGeos: THREE.BufferGeometry[] = [];
    lpResults.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        const baked = bakeStaticCheeringGeometry(LOW_POLY_FILES[idx], r.value);
        if (baked) bakedGeos.push(baked);
      }
    });

    const heroModels = heroResults
      .filter((r): r is PromiseFulfilledResult<LoadedModel> => r.status === 'fulfilled')
      .map((r) => r.value);

    const crowdMat = createInstancedCrowdMaterial(crowdUniforms);
    const flagGeo = createCombinedFlagGeometry();
    const checkeredFlagMat = createInstancedFlagMaterial(crowdUniforms, checkeredTex);
    const teamFlagMat = createInstancedFlagMaterial(crowdUniforms, null);
    ownedGeos.push(flagGeo);
    ownedMats.push(crowdMat, checkeredFlagMat, teamFlagMat);

    // Collect world-space / parent-local placements cleanly per grandstand & trackside
    const dummy = new THREE.Object3D();

    // 1. ALL Grandstand Spectators -> GPU-Instanced per Stand (for exact per-stand frustum culling!)
    //    470+ animated spectators across 3 stands = ~12 draw calls total when all visible, 0 when behind camera!
    if (bakedGeos.length > 0) {
      for (const { wrapper, density, seed } of grandstandWrappers) {
        const rng = { v: seed };
        const standCrowd = new THREE.Group();
        standCrowd.name = 'GrandstandSpectatorsInstanced';
        disposedGroups.push(standCrowd);

        const buckets: CrowdPlacement[][] = bakedGeos.map(() => []);
        const checkeredFlags: CrowdPlacement[] = [];
        const teamFlags: CrowdPlacement[] = [];

        const rowStride = isSoftwareGl ? 3 : 2;
        const xSpacing = isSoftwareGl ? 2.85 : 2.35;

        for (let r = 0; r <= 17; r += rowStride) {
          const rawY = 1.83 + r * 0.45;
          const rawZ = 2.52 + r * 0.8;
          const localZ = rawZ - 10.8 - 0.28;
          const localY = rawY - 0.14;

          for (let x = -26.5; x <= 26.5; x += xSpacing) {
            if (seededRand(rng) > Math.min(0.95, density + 0.1)) continue;
            const modelIdx = Math.floor(seededRand(rng) * bakedGeos.length);
            const tintHex = FAN_SHIRT_PALETTE[Math.floor(seededRand(rng) * FAN_SHIRT_PALETTE.length)];
            const jx = (seededRand(rng) - 0.5) * 0.72;
            const scale = 1.08 + seededRand(rng) * 0.16;
            const baseYaw = Math.PI + (seededRand(rng) - 0.5) * 0.34;

            dummy.position.set(x + jx, localY, localZ);
            dummy.rotation.set(0, baseYaw, 0);
            dummy.scale.setScalar(scale);
            dummy.updateMatrix();

            const hasFlag = seededRand(rng) < 0.20;
            const isCheckeredFlag = hasFlag && seededRand(rng) < 0.44;
            const flagHex = isCheckeredFlag
              ? 0xffffff
              : FLAG_COLORS[Math.floor(seededRand(rng) * FLAG_COLORS.length)];

            const placement: CrowdPlacement = {
              matrix: dummy.matrix.clone(),
              shirtColor: new THREE.Color(tintHex),
              phase: seededRand(rng) * Math.PI * 2,
              speedMult: 0.85 + seededRand(rng) * 0.45,
              wavePos: x * 0.18 + r * 0.08,
              energy: 0.65 + seededRand(rng) * 0.55,
              hasFlag,
              isCheckeredFlag,
              flagColor: new THREE.Color(flagHex),
            };

            buckets[modelIdx].push(placement);
            if (hasFlag) {
              if (isCheckeredFlag) checkeredFlags.push(placement);
              else teamFlags.push(placement);
            }
          }
        }

        buckets.forEach((list, idx) => {
          if (list.length > 0) {
            standCrowd.add(buildInstancedBatch(bakedGeos[idx], list, crowdMat));
          }
        });
        if (checkeredFlags.length > 0) {
          standCrowd.add(buildInstancedFlags(flagGeo, checkeredFlags, checkeredFlagMat));
        }
        if (teamFlags.length > 0) {
          standCrowd.add(buildInstancedFlags(flagGeo, teamFlags, teamFlagMat));
        }

        // Stadium photography camera flashes -> 1 InstancedMesh per stand!
        const flashCount = isSoftwareGl ? 6 : 12;
        const flashList: Array<{ pos: THREE.Vector3; phase: number; period: number }> = [];
        for (let f = 0; f < flashCount; f++) {
          const rRow = Math.floor(seededRand(rng) * 16);
          const fx = (seededRand(rng) - 0.5) * 50;
          const fy = 2.9 + rRow * 0.45;
          const fz = 2.52 + rRow * 0.8 - 10.8 - 0.55;
          flashList.push({
            pos: new THREE.Vector3(fx, fy, fz),
            phase: seededRand(rng) * 10,
            period: 1.9 + seededRand(rng) * 3.4,
          });
        }
        const flashInst = createInstancedCameraFlashes(flashList, flashTex, crowdUniforms);
        ownedGeos.push(flashInst.geometry);
        ownedMats.push(flashInst.material as THREE.Material);
        standCrowd.add(flashInst);

        wrapper.add(standCrowd);
      }

      // 2. Pit Balcony + Apron + Outer Trackside Fans -> GPU-Instanced!
      const pitSeed = { v: 777 };
      for (const { wrapper, index } of pitBlockWrappers) {
        const pitGroup = new THREE.Group();
        pitGroup.name = `PitFansInstanced_${index}`;
        disposedGroups.push(pitGroup);

        const buckets: CrowdPlacement[][] = bakedGeos.map(() => []);
        const teamFlags: CrowdPlacement[] = [];

        const pitSpots: Array<[number, number, number, number, boolean]> = [
          [-9.2, 4.9, 6.95, 0.14, true],
          [-5.0, 4.9, 6.95, -0.14, false],
          [-0.8, 4.9, 6.95, 0.14, false],
          [3.6, 4.9, 6.95, -0.14, true],
          [8.4, 4.9, 6.95, 0.14, false],
          [-5.4, 0, 8.1, -0.35, false],
          [6.8, 0, 8.0, 0.3, false],
        ];

        pitSpots.forEach(([px, py, pz, yaw, hasFlag], idx) => {
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.setScalar(1.08);
          dummy.updateMatrix();
          const tintHex = FAN_SHIRT_PALETTE[(idx + index * 3) % FAN_SHIRT_PALETTE.length];
          const placement: CrowdPlacement = {
            matrix: dummy.matrix.clone(),
            shirtColor: new THREE.Color(tintHex),
            phase: seededRand(pitSeed) * Math.PI * 2,
            speedMult: 0.95 + (idx % 3) * 0.14,
            wavePos: px * 0.2,
            energy: 0.85,
            hasFlag,
            isCheckeredFlag: false,
            flagColor: new THREE.Color(FLAG_COLORS[(idx + index) % FLAG_COLORS.length]),
          };
          buckets[(idx + index) % bakedGeos.length].push(placement);
          if (hasFlag) teamFlags.push(placement);
        });

        buckets.forEach((list, bIdx) => {
          if (list.length > 0) pitGroup.add(buildInstancedBatch(bakedGeos[bIdx], list, crowdMat));
        });
        if (teamFlags.length > 0) {
          pitGroup.add(buildInstancedFlags(flagGeo, teamFlags, teamFlagMat));
        }
        wrapper.add(pitGroup);
      }

      // Trackside instanced fans behind Start/Finish guardrails (mid/down-straight)
      const tracksideInstGroup = new THREE.Group();
      tracksideInstGroup.name = 'TracksideSpectatorsInstanced';
      disposedGroups.push(tracksideInstGroup);

      const tsBuckets: CrowdPlacement[][] = bakedGeos.map(() => []);
      const tsCheckered: CrowdPlacement[] = [];
      const tsTeam: CrowdPlacement[] = [];

      const tsSpots: Array<{ x: number; z: number; yaw: number; flag?: 'chk' | 'team' }> = [
        { x: -19.8, z: -19, yaw: Math.PI / 2 + 0.1, flag: 'team' },
        { x: -19.8, z: -26, yaw: Math.PI / 2 - 0.16 },
        { x: -19.8, z: -38, yaw: Math.PI / 2 + 0.14, flag: 'chk' },
        { x: -19.8, z: -50, yaw: Math.PI / 2 - 0.1 },
        { x: -19.8, z: -64, yaw: Math.PI / 2 + 0.12, flag: 'team' },
        { x: 20.6, z: -22, yaw: -Math.PI / 2 - 0.1, flag: 'team' },
        { x: 21.0, z: -29, yaw: -Math.PI / 2 + 0.15 },
        { x: 20.6, z: -42, yaw: -Math.PI / 2 - 0.12, flag: 'chk' },
        { x: 20.6, z: -56, yaw: -Math.PI / 2 + 0.14 },
        { x: 20.6, z: -70, yaw: -Math.PI / 2 - 0.1, flag: 'team' },
      ];

      tsSpots.forEach((sp, idx) => {
        dummy.position.set(sp.x, 0, sp.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.setScalar(1.08);
        dummy.updateMatrix();
        const placement: CrowdPlacement = {
          matrix: dummy.matrix.clone(),
          shirtColor: new THREE.Color(FAN_SHIRT_PALETTE[(idx + 2) % FAN_SHIRT_PALETTE.length]),
          phase: idx * 1.35,
          speedMult: 1.0 + (idx % 3) * 0.12,
          wavePos: sp.z * 0.18,
          energy: 0.9,
          hasFlag: !!sp.flag,
          isCheckeredFlag: sp.flag === 'chk',
          flagColor: new THREE.Color(sp.flag === 'chk' ? 0xffffff : FLAG_COLORS[idx % FLAG_COLORS.length]),
        };
        tsBuckets[idx % bakedGeos.length].push(placement);
        if (sp.flag === 'chk') tsCheckered.push(placement);
        else if (sp.flag === 'team') tsTeam.push(placement);
      });

      tsBuckets.forEach((list, idx) => {
        if (list.length > 0) tracksideInstGroup.add(buildInstancedBatch(bakedGeos[idx], list, crowdMat));
      });
      if (tsCheckered.length > 0) tracksideInstGroup.add(buildInstancedFlags(flagGeo, tsCheckered, checkeredFlagMat));
      if (tsTeam.length > 0) tracksideInstGroup.add(buildInstancedFlags(flagGeo, tsTeam, teamFlagMat));

      tracksideGroup.add(tracksideInstGroup);
    }

    // 3. Only 6 Close-Up Hero Rigged Spectators right next to Start/Finish Line!
    //    (Forza/GT LOD strategy: full skeletal fans only at grid/start line, culled automatically > 85m away!)
    if (heroModels.length > 0) {
      const heroMatCache = new Map<string, THREE.Material>();
      const heroGroup = new THREE.Group();
      heroGroup.name = 'StartLineHeroSpectators';
      disposedGroups.push(heroGroup);

      const heroSpecs: Array<{ x: number; z: number; yaw: number; style: CheerStyle; flag?: boolean }> = [
        { x: -19.8, z: -2, yaw: Math.PI / 2, style: 'flag_waver', flag: true },
        { x: -19.8, z: -7, yaw: Math.PI / 2 + 0.16, style: 'double_cheer' },
        { x: -19.8, z: -13, yaw: Math.PI / 2 - 0.12, style: 'clap_cheer' },
        { x: 20.6, z: -2, yaw: -Math.PI / 2, style: 'flag_waver', flag: true },
        { x: 20.6, z: -8, yaw: -Math.PI / 2 - 0.16, style: 'double_cheer' },
        { x: 20.6, z: -15, yaw: -Math.PI / 2 + 0.12, style: 'fist_pump' },
      ];

      heroSpecs.forEach((sp, idx) => {
        const m = heroModels[idx % heroModels.length];
        const { holder: person, bones } = instantiateHeroCharacter(m, maxAnisotropy, heroMatCache);
        person.scale.setScalar(1.08);
        person.position.set(sp.x, 0, sp.z);
        person.rotation.y = sp.yaw;
        heroGroup.add(person);

        const flagCloth = sp.flag ? attachHeroFlag(bones.handR) : null;
        heroMembers.push({
          obj: person,
          bones,
          style: sp.style,
          baseY: 0,
          baseYaw: sp.yaw,
          wavePos: sp.z * 0.18,
          phase: idx * 1.4,
          speedMult: 1.0 + (idx % 3) * 0.12,
          energy: 0.92,
          flagCloth,
          worldCenter: new THREE.Vector3(sp.x, 1.1, sp.z),
          worldCenterReady: false,
        });
      });

      tracksideGroup.add(heroGroup);
    }
  };

  const update = (_dt: number, timeSec: number, excitement = 0.55, camera?: THREE.Camera) => {
    if (disposed) return;

    // 1. Update ALL 460+ GPU-instanced spectators, flags & camera flashes in O(1) — just 2 uniform floats!
    const clampedExc = Math.max(0, Math.min(1, excitement));
    crowdUniforms.uTime.value = timeSec;
    crowdUniforms.uExcitement.value = clampedExc;

    if (heroMembers.length === 0) return;

    // 2. Gribb-Hartmann Frustum + Distance Culling on the 6 close-up start-line hero fans!
    let hasFrustum = false;
    if (camera) {
      camera.getWorldPosition(camWorldPos);
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      extractFrustumPlanes(projScreenMatrix.elements, frustumPlanes);
      hasFrustum = true;
    }

    const hype = 0.55 + clampedExc * 0.8;
    const tempo = 1.0 + clampedExc * 0.35;

    for (let i = 0; i < heroMembers.length; i++) {
      const m = heroMembers[i];
      if (!m.worldCenterReady) {
        m.obj.getWorldPosition(m.worldCenter);
        m.worldCenter.y += 1.0;
        m.worldCenterReady = true;
      }

      if (hasFrustum) {
        const visible = isSphereInFrustumAndRange(
          frustumPlanes,
          m.worldCenter.x,
          m.worldCenter.y,
          m.worldCenter.z,
          2.2,
          camWorldPos.x,
          camWorldPos.y,
          camWorldPos.z,
          85,
        );
        m.obj.visible = visible;
        if (!visible) continue;
      }

      const t = timeSec * m.speedMult * tempo + m.phase;
      const b = m.bones;
      let jump = 0;
      let swayZ = 0;
      let headNod = 0;
      const headTurn = Math.sin(t * 0.9) * 0.22;

      if (m.style === 'double_cheer') {
        const pump = Math.sin(t * 6.2);
        const hop = Math.max(0, Math.sin(t * 6.2 - 0.35));
        jump = hop * hop * 0.28 * m.energy * hype;
        swayZ = Math.sin(t * 3.1) * 0.08 * m.energy;
        headNod = -0.1 + pump * 0.12;
        if (b.upperArmL) {
          b.upperArmL.rotation.z = 1.82 + pump * 0.34 * hype;
          b.upperArmL.rotation.x = -0.32 + Math.cos(t * 3.1) * 0.12;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.38 + pump * 0.22;
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -(1.82 + Math.sin(t * 6.2 + 0.35) * 0.34 * hype);
          b.upperArmR.rotation.x = -0.32 - Math.cos(t * 3.1) * 0.12;
        }
        if (b.lowerArmR) b.lowerArmR.rotation.z = -(0.38 + Math.sin(t * 6.2 + 0.35) * 0.22);
      } else if (m.style === 'flag_waver') {
        const wave = Math.sin(t * 5.4);
        const hop = Math.max(0, Math.sin(t * 5.4 + 0.5));
        jump = hop * 0.2 * m.energy * hype;
        swayZ = wave * 0.09;
        headNod = -0.08 + wave * 0.08;
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -1.92 + wave * 0.44 * hype;
          b.upperArmR.rotation.x = -0.38 + Math.cos(t * 5.4) * 0.22;
        }
        if (b.lowerArmR) b.lowerArmR.rotation.z = -0.25 + wave * 0.26;
        if (b.upperArmL) {
          b.upperArmL.rotation.z = 1.45 + Math.sin(t * 5.4 + 1.2) * 0.28;
          b.upperArmL.rotation.x = -0.35;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.5;
        if (m.flagCloth) m.flagCloth.rotation.y = Math.sin(t * 11.5) * 0.38;
      } else if (m.style === 'clap_cheer') {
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
        const pump = Math.sin(t * 6.8);
        jump = Math.max(0, pump) * 0.22 * m.energy * hype;
        swayZ = Math.sin(t * 3.4) * 0.07;
        if (b.upperArmR) {
          b.upperArmR.rotation.z = -1.78 - pump * 0.36 * hype;
          b.upperArmR.rotation.x = -0.45;
        }
        if (b.lowerArmR) b.lowerArmR.rotation.z = -0.52 - pump * 0.28;
        if (b.upperArmL) {
          b.upperArmL.rotation.z = 0.52 + Math.sin(t * 3.4) * 0.16;
          b.upperArmL.rotation.x = -0.25;
        }
        if (b.lowerArmL) b.lowerArmL.rotation.z = 0.35;
      }

      m.obj.position.y = m.baseY + jump;
      m.obj.rotation.z = swayZ;
      m.obj.rotation.y = m.baseYaw + Math.sin(t * 1.4) * 0.08;
      if (b.chest) b.chest.rotation.x = 0.08 + jump * 0.25;
      if (b.head) {
        b.head.rotation.x = headNod;
        b.head.rotation.y = headTurn;
      }
    }
  };

  const dispose = () => {
    disposed = true;
    heroMembers.length = 0;
    for (const g of disposedGroups) {
      g.parent?.remove(g);
    }
    disposedGroups.length = 0;
    ownedGeos.forEach((g) => g.dispose());
    ownedMats.forEach((m) => m.dispose());
    ownedTexs.forEach((t) => t.dispose());
    ownedGeos.length = 0;
    ownedMats.length = 0;
    ownedTexs.length = 0;
  };

  return { loadAndPopulate, update, dispose };
}
