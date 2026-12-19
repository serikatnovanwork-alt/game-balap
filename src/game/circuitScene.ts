import * as THREE from 'three';
import { loadCircuitGlbAssets } from './circuitAssets';
import { getCircuitById } from './circuits';
import type { ProceduralTextures } from './textures';
import { createSkyTexture } from './textures';
import { headingToAngle } from './trackMath';
import type { CircuitId, TimeTheme, TrackData } from './types';

export interface CircuitEnvironment {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  gantryLights: THREE.MeshStandardMaterial[];
  lampBulbMats: THREE.MeshStandardMaterial[];
  lampLights: THREE.PointLight[];
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  showroomFillLight: THREE.DirectionalLight;
  shadowHalfExtent: number;
  shadowMapSize: number;
  applyTheme: (theme: TimeTheme, scene: THREE.Scene) => THREE.CanvasTexture;
  setCountdownLights: (step: number) => void;
  setShowroomMode: (active: boolean) => void;
  update: (dt: number, timeSec: number, excitement?: number, camera?: THREE.Camera) => void;
  dispose: () => void;
}

function buildTrackRibbonGeometry(
  track: TrackData,
  offsetLeft: number,
  offsetRight: number,
  yHeight: number,
  vRepeatScale: number,
): THREE.BufferGeometry {
  const { samples } = track;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const dist = i === n ? track.totalLength : s.distFromStart;

    const lx = s.x + s.nx * offsetLeft;
    const lz = s.z + s.nz * offsetLeft;
    const rx = s.x + s.nx * offsetRight;
    const rz = s.z + s.nz * offsetRight;

    positions.push(lx, yHeight, lz);
    positions.push(rx, yHeight, rz);

    const v = dist * vRepeatScale;
    uvs.push(0, v);
    uvs.push(1, v);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildGuardrailWallGeometry(
  track: TrackData,
  offset: number,
  bottomY: number,
  topY: number,
  sideSign: -1 | 1,
): THREE.BufferGeometry {
  const { samples } = track;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const dist = i === n ? track.totalLength : s.distFromStart;
    const px = s.x + s.nx * offset;
    const pz = s.z + s.nz * offset;

    positions.push(px, bottomY, pz);
    positions.push(px, topY, pz);
    uvs.push(dist * 0.14, 0);
    uvs.push(dist * 0.14, 1);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (sideSign > 0) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm2(x: number, y: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise2(x * freq, y * freq);
    freq *= 2.12;
    amp *= 0.48;
  }
  return sum;
}

/**
 * Multi-layer FBM mountain ring (near rocky-forest hills + far jagged atmospheric peaks).
 */
function buildFbmMountainRing(params: {
  centerX: number;
  centerZ: number;
  rInner: number;
  rOuter: number;
  baseHeight: number;
  peakHeight: number;
  freqScale: number;
  phaseOffset: number;
  cLow: number;
  cMid: number;
  cHigh: number;
}): THREE.BufferGeometry {
  const segA = 112;
  const segR = 10;
  const { centerX, centerZ } = params;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cValley = new THREE.Color(params.cLow);
  const cMidRock = new THREE.Color(params.cMid);
  const cRidge = new THREE.Color(params.cHigh);
  const cTemp = new THREE.Color();

  for (let ri = 0; ri <= segR; ri++) {
    const rt = ri / segR;
    const r = params.rInner + (params.rOuter - params.rInner) * rt;
    const ridgeEnv = Math.sin(rt * Math.PI * 0.94) * Math.pow(rt, 0.65);

    for (let ai = 0; ai <= segA; ai++) {
      const a = (ai / segA) * Math.PI * 2;
      const x = centerX + Math.cos(a) * r;
      const z = centerZ + Math.sin(a) * r;

      const n = fbm2(
        Math.cos(a) * params.freqScale + rt * 2.2 + params.phaseOffset,
        Math.sin(a) * params.freqScale - rt * 2.4 - params.phaseOffset,
      );
      // Ridged jagged peaks
      const sharp = Math.pow(Math.max(0.05, n), 1.48);
      const y = -0.5 + ridgeEnv * (params.baseHeight + sharp * params.peakHeight);
      positions.push(x, y, z);

      const hNorm = Math.max(0, Math.min(1, y / (params.baseHeight + params.peakHeight * 0.72)));
      if (hNorm < 0.44) {
        cTemp.lerpColors(cValley, cMidRock, hNorm / 0.44);
      } else {
        cTemp.lerpColors(cMidRock, cRidge, (hNorm - 0.44) / 0.56);
      }
      colors.push(cTemp.r, cTemp.g, cTemp.b);
    }
  }

  const row = segA + 1;
  for (let ri = 0; ri < segR; ri++) {
    for (let ai = 0; ai < segA; ai++) {
      const a = ri * row + ai;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildCircuitEnvironment(
  scene: THREE.Scene,
  track: TrackData,
  textures: ProceduralTextures,
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
  circuitId: CircuitId = 'apex-gp',
): CircuitEnvironment {
  const biome = getCircuitById(circuitId).biome;
  const group = new THREE.Group();
  scene.add(group);
  // Holds procedural hero structures as instant fallback until local GLB assets load
  const fallbackGroup = new THREE.Group();
  group.add(fallbackGroup);

  const skyTexCache: Partial<Record<TimeTheme, THREE.CanvasTexture>> = {};

  // 1. Atmospheric Sky Dome
  const skyGeo = new THREE.SphereGeometry(860, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // 1b. Native-Pixel Sharp 3D Starfield (sizeAttenuation: false -> razor-crisp 1-2px dots at any FOV!)
  const starCount = 1800;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = hash2(i * 1.13, 2.71) * Math.PI * 2;
    const elev = 0.06 + Math.pow(hash2(i * 3.37, 9.13), 0.72) * (Math.PI * 0.44);
    const rad = 820;
    starPositions[i * 3] = Math.cos(elev) * Math.cos(theta) * rad;
    starPositions[i * 3 + 1] = Math.sin(elev) * rad;
    starPositions[i * 3 + 2] = Math.cos(elev) * Math.sin(theta) * rad;

    const mag = hash2(i * 7.19, 4.31);
    const brightness = mag > 0.96 ? 0.95 : mag > 0.8 ? 0.58 : 0.24 + mag * 0.25;
    const cool = mag > 0.85 && i % 3 === 0;
    starColors[i * 3] = cool ? brightness * 0.78 : brightness;
    starColors[i * 3 + 1] = cool ? brightness * 0.9 : brightness * 0.98;
    starColors[i * 3 + 2] = brightness;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    fog: false,
    depthWrite: false,
  });
  const nightStars = new THREE.Points(starGeo, starMat);
  nightStars.visible = false;
  group.add(nightStars);

  // 2. Vast Multi-Tone Ground Plane blending seamlessly into FogExp2
  const groundGeo = new THREE.PlaneGeometry(1900, 1900);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    bumpMap: textures.grassBump,
    bumpScale: 0.28,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.01,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  group.add(ground);

  // 3. Textured Gravel Trap Runoff Apron
  const runoffGeo = buildTrackRibbonGeometry(
    track,
    -(track.barrierOffset + 0.8),
    track.barrierOffset + 0.8,
    0.0,
    0.09,
  );
  const runoffMat = new THREE.MeshStandardMaterial({
    map: textures.gravelMap,
    bumpMap: textures.gravelBump,
    bumpScale: 0.18,
    color: biome.runoffHex,
    roughness: 0.98,
    metalness: 0.0,
  });
  const runoffMesh = new THREE.Mesh(runoffGeo, runoffMat);
  runoffMesh.receiveShadow = true;
  group.add(runoffMesh);

  // 4. Micro-Detail PBR Asphalt Surface (switches roughnessMap between dry matte Day/Sunset & slightly damp Night!)
  const asphaltGeo = buildTrackRibbonGeometry(
    track,
    -track.roadHalfWidth,
    track.roadHalfWidth,
    0.04,
    0.055,
  );
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.14,
    roughnessMap: textures.asphaltRoughDry,
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.05,
    envMapIntensity: 0.42,
  });
  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // 5. 3D Slightly-Raised Beveled Red-White Apex Kerbs
  const kerbMat = new THREE.MeshStandardMaterial({
    map: textures.kerbMap,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const buildKerbMeshes = (side: -1 | 1) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let vCount = 0;
    const n = track.samples.length;
    for (let i = 0; i < n; i++) {
      const s = track.samples[i];
      const next = track.samples[(i + 1) % n];
      const hasKerb = side < 0 ? s.hasKerbLeft : s.hasKerbRight;
      if (!hasKerb) continue;

      const inner = side * (track.roadHalfWidth - 0.14);
      const mid = side * (track.roadHalfWidth + track.kerbWidth * 0.45);
      const outer = side * (track.roadHalfWidth + track.kerbWidth);

      pos.push(
        s.x + s.nx * inner, 0.06, s.z + s.nz * inner,
        s.x + s.nx * mid, 0.118, s.z + s.nz * mid,
        s.x + s.nx * outer, 0.062, s.z + s.nz * outer,
        next.x + next.nx * inner, 0.06, next.z + next.nz * inner,
        next.x + next.nx * mid, 0.118, next.z + next.nz * mid,
        next.x + next.nx * outer, 0.062, next.z + next.nz * outer,
      );
      const v0 = s.distFromStart * 0.25;
      const v1 = v0 + 0.8;
      uv.push(0, v0, 0.5, v0, 1, v0, 0, v1, 0.5, v1, 1, v1);

      if (side > 0) {
        idx.push(
          vCount, vCount + 1, vCount + 3, vCount + 1, vCount + 4, vCount + 3,
          vCount + 1, vCount + 2, vCount + 4, vCount + 2, vCount + 5, vCount + 4,
        );
      } else {
        idx.push(
          vCount, vCount + 3, vCount + 1, vCount + 1, vCount + 3, vCount + 4,
          vCount + 1, vCount + 4, vCount + 2, vCount + 2, vCount + 4, vCount + 5,
        );
      }
      vCount += 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, kerbMat);
    mesh.receiveShadow = true;
    return mesh;
  };
  group.add(buildKerbMeshes(-1), buildKerbMeshes(1));

  // 6. Start / Finish Checkered Line & Subtle Grid Slots
  const s0 = track.samples[0];
  const checkerGeo = new THREE.PlaneGeometry(track.roadHalfWidth * 1.92, 4.6);
  checkerGeo.rotateX(-Math.PI / 2);
  const checker = new THREE.Mesh(
    checkerGeo,
    new THREE.MeshStandardMaterial({
      map: textures.checkeredMap,
      color: 0xffffff,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  checker.position.set(s0.x, 0.064, s0.z);
  checker.rotation.y = headingToAngle(s0.tx, s0.tz);
  checker.receiveShadow = true;
  group.add(checker);

  const gridBoxGeo = new THREE.PlaneGeometry(2.5, 0.2);
  gridBoxGeo.rotateX(-Math.PI / 2);
  const gridBoxMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.62 });
  for (let i = 0; i < 6; i++) {
    const backIdx = (track.samples.length - (4 + Math.floor(i / 2) * 3)) % track.samples.length;
    const gs = track.samples[backIdx];
    const side = i % 2 === 0 ? -3.4 : 3.4;
    const mark = new THREE.Mesh(gridBoxGeo, gridBoxMat);
    mark.position.set(gs.x + gs.nx * side - gs.tx * 2.3, 0.062, gs.z + gs.nz * side - gs.tz * 2.3);
    mark.rotation.y = headingToAngle(gs.tx, gs.tz);
    group.add(mark);
  }

  // 7. Start / Finish Gantry + LED Timing Leaderboard Pylon + Sector Overhead Bridge
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x202733, metalness: 0.72, roughness: 0.36 });
  const gantrySignMat = new THREE.MeshStandardMaterial({
    map: textures.sponsorMaps[0],
    color: 0xffffff,
    emissive: new THREE.Color(0xf59e0b),
    emissiveMap: textures.sponsorMaps[0],
    emissiveIntensity: 0.28,
    roughness: 0.55,
  });

  const buildOverheadBridge = (sampleIndex: number, sponsorIdx: number, withLights: boolean) => {
    const bs = track.samples[sampleIndex];
    const bridge = new THREE.Group();
    bridge.position.set(bs.x, 0, bs.z);
    bridge.rotation.y = headingToAngle(bs.tx, bs.tz);

    const pillarGeo = new THREE.BoxGeometry(1.15, 8.8, 1.3);
    for (const sx of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, trussMat);
      pillar.position.set(sx * (track.roadHalfWidth + 1.9), 4.4, 0);
      pillar.castShadow = true;
      bridge.add(pillar);
      // Grounded concrete footing plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.45, 1.9), new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 }));
      plinth.position.set(sx * (track.roadHalfWidth + 1.9), 0.18, 0);
      bridge.add(plinth);
    }

    const beam = new THREE.Mesh(new THREE.BoxGeometry(track.roadHalfWidth * 2 + 5.4, 1.55, 1.65), trussMat);
    beam.position.set(0, 8.4, 0);
    beam.castShadow = true;
    bridge.add(beam);

    const signMat = withLights ? gantrySignMat : new THREE.MeshStandardMaterial({
      map: textures.sponsorMaps[sponsorIdx % textures.sponsorMaps.length],
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.sponsorMaps[sponsorIdx % textures.sponsorMaps.length],
      emissiveIntensity: 0.25,
      roughness: 0.5,
    });
    const signGeo = new THREE.PlaneGeometry(14.5, 1.35);
    const sf = new THREE.Mesh(signGeo, signMat);
    sf.position.set(0, 8.4, 0.86);
    bridge.add(sf);
    const sb = new THREE.Mesh(signGeo, signMat);
    sb.position.set(0, 8.4, -0.86);
    sb.rotation.y = Math.PI;
    bridge.add(sb);
    return bridge;
  };

  const startGantry = buildOverheadBridge(0, 0, true);
  fallbackGroup.add(startGantry);

  // Persistent F1 5-red-light countdown pod hanging cleanly beneath the real GLB start gantry truss
  const lightsRig = new THREE.Group();
  lightsRig.position.set(s0.x, 0, s0.z);
  lightsRig.rotation.y = headingToAngle(s0.tx, s0.tz);
  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const podHousing = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.25, 0.85),
    new THREE.MeshStandardMaterial({ color: 0x090c12, metalness: 0.55, roughness: 0.45 }),
  );
  podHousing.position.set(0, 8.02, 0.45);
  lightsRig.add(podHousing);

  const bulbGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16);
  bulbGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a0909,
      emissive: new THREE.Color(0xe62020),
      emissiveIntensity: 0.0,
      roughness: 0.45,
      metalness: 0.05,
      toneMapped: false,
    });
    const bulb = new THREE.Mesh(bulbGeo, mat);
    bulb.position.set((i - 2) * 1.35, 8.02, 0.92);
    lightsRig.add(bulb);
    gantryLights.push(mat);
  }
  group.add(lightsRig);

  // Additional Sector Overhead Sponsor Bridge
  group.add(buildOverheadBridge(Math.floor(track.samples.length * 0.38), 3, false));
  group.add(buildOverheadBridge(Math.floor(track.samples.length * 0.72), 4, false));

  // LED Race Timing Leaderboard Pylon Tower beside Start/Finish
  const pylonGroup = new THREE.Group();
  pylonGroup.position.set(-19.5, 0, 10);
  pylonGroup.rotation.y = 0.25;
  const pylonPost = new THREE.Mesh(new THREE.BoxGeometry(2.6, 13.5, 1.2), trussMat);
  pylonPost.position.y = 6.75;
  pylonPost.castShadow = true;
  pylonGroup.add(pylonPost);
  const pylonScreenMat = new THREE.MeshStandardMaterial({
    map: textures.timingTowerMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: textures.timingTowerMap,
    emissiveIntensity: 0.32,
    roughness: 0.4,
  });
  const pylonScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 7.6), pylonScreenMat);
  pylonScreen.position.set(0, 9.2, 0.62);
  pylonGroup.add(pylonScreen);
  const pylonScreenBack = pylonScreen.clone();
  pylonScreenBack.position.z = -0.62;
  pylonScreenBack.rotation.y = Math.PI;
  pylonGroup.add(pylonScreenBack);
  group.add(pylonGroup);

  // 8. Grounded Corrugated W-Beam Metallic Guardrail (reaches solidly into ground Y=-0.05!)
  const railMat = new THREE.MeshStandardMaterial({
    map: textures.guardrailMap,
    color: 0xffffff,
    metalness: 0.68,
    roughness: 0.38,
    envMapIntensity: 0.85,
    side: THREE.DoubleSide,
  });
  const leftRail = new THREE.Mesh(
    buildGuardrailWallGeometry(track, -track.barrierOffset, 0.0, 1.15, -1),
    railMat,
  );
  const rightRail = new THREE.Mesh(
    buildGuardrailWallGeometry(track, track.barrierOffset, 0.0, 1.15, 1),
    railMat,
  );
  leftRail.receiveShadow = true;
  rightRail.receiveShadow = true;
  group.add(leftRail, rightRail);

  const postGeo = new THREE.BoxGeometry(0.18, 1.48, 0.18);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.72, roughness: 0.48 });
  const postCount = Math.floor(track.samples.length / 2) * 2;
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < track.samples.length; i += 2) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      dummy.position.set(
        s.x + s.nx * (side * (track.barrierOffset + 0.16)),
        0.62,
        s.z + s.nz * (side * (track.barrierOffset + 0.16)),
      );
      dummy.rotation.set(0, headingToAngle(s.tx, s.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  postInst.computeBoundingSphere();
  group.add(postInst);

  // 9. Tire Walls outside sharp corners (InstancedMesh)
  const tirePositions: THREE.Vector3[] = [];
  for (let i = 0; i < track.samples.length; i += 2) {
    const s = track.samples[i];
    if (s.hasTireBarrierLeft) {
      tirePositions.push(new THREE.Vector3(s.x - s.nx * (track.barrierOffset - 0.8), 0, s.z - s.nz * (track.barrierOffset - 0.8)));
    }
    if (s.hasTireBarrierRight) {
      tirePositions.push(new THREE.Vector3(s.x + s.nx * (track.barrierOffset - 0.8), 0, s.z + s.nz * (track.barrierOffset - 0.8)));
    }
  }
  if (tirePositions.length > 0) {
    const tbGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.94, 12);
    const tbMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92, metalness: 0.04 });
    const tbInst = new THREE.InstancedMesh(tbGeo, tbMat, tirePositions.length);
    tirePositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0.45, p.z);
      dummy.rotation.set(0, idx * 0.5, 0);
      dummy.scale.set(1, 1 + (idx % 2) * 0.14, 1);
      dummy.updateMatrix();
      tbInst.setMatrixAt(idx, dummy.matrix);
      if (idx % 3 === 0) tbInst.setColorAt(idx, new THREE.Color(0xc22222));
      else if (idx % 3 === 1) tbInst.setColorAt(idx, new THREE.Color(0xe2e5ea));
      else tbInst.setColorAt(idx, new THREE.Color(0x1f242c));
    });
    if (tbInst.instanceColor) tbInst.instanceColor.needsUpdate = true;
    tbInst.computeBoundingSphere();
    group.add(tbInst);
  }

  // 10. Braking Distance Marker Boards
  const markerGeo = new THREE.BoxGeometry(1.5, 1.5, 0.14);
  const markerPostGeo = new THREE.BoxGeometry(0.14, 1.5, 0.14);
  const markerPostMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.6, roughness: 0.5 });
  for (const bm of track.brakeMarkers) {
    const s = track.samples[bm.sampleIndex];
    const mGroup = new THREE.Group();
    mGroup.position.set(
      s.x + s.nx * (bm.side * (track.roadHalfWidth + 3.2)),
      0,
      s.z + s.nz * (bm.side * (track.roadHalfWidth + 3.2)),
    );
    mGroup.rotation.y = headingToAngle(s.tx, s.tz);

    const mPost = new THREE.Mesh(markerPostGeo, markerPostMat);
    mPost.position.y = 0.72;
    mGroup.add(mPost);

    const boardMat = new THREE.MeshStandardMaterial({
      map: textures.distanceMaps[bm.distanceLabel],
      color: 0xffffff,
      roughness: 0.58,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.distanceMaps[bm.distanceLabel],
      emissiveIntensity: 0.14,
    });
    const board = new THREE.Mesh(markerGeo, boardMat);
    board.position.y = 1.65;
    board.castShadow = true;
    mGroup.add(board);
    group.add(mGroup);
  }

  // 11. 5 Varied Sponsor Boards with Rear Steel Support Frames Anchored in the Ground! (emissive MAX 0.35!)
  const ledBoardMats: THREE.MeshStandardMaterial[] = [];
  const sponsorBoardGeo = new THREE.BoxGeometry(0.24, 1.9, 9.6);
  const framePostGeo = new THREE.BoxGeometry(0.16, 2.9, 0.16);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, metalness: 0.7, roughness: 0.45 });

  let sponsorCounter = 0;
  for (let i = 10; i < track.samples.length; i += 20) {
    const s = track.samples[i];
    const side = sponsorCounter % 2 === 0 ? 1 : -1;
    const tex = textures.sponsorMaps[sponsorCounter % textures.sponsorMaps.length];
    sponsorCounter++;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xffffff,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.22,
      roughness: 0.58,
      metalness: 0.05,
    });
    ledBoardMats.push(mat);

    const sg = new THREE.Group();
    sg.position.set(
      s.x + s.nx * (side * (track.barrierOffset + 0.8)),
      0,
      s.z + s.nz * (side * (track.barrierOffset + 0.8)),
    );
    sg.rotation.y = headingToAngle(s.tx, s.tz);

    const board = new THREE.Mesh(sponsorBoardGeo, mat);
    board.position.y = 2.02;
    sg.add(board);

    // Grounded rear steel legs supporting the sponsor board cleanly
    for (const lz of [-3.6, 0, 3.6]) {
      const leg = new THREE.Mesh(framePostGeo, frameMat);
      leg.position.set(side * 0.24, 1.42, lz);
      sg.add(leg);
    }
    group.add(sg);
  }

  // 12. Spectator Grandstands, Race Control Tower, Paddock/Pit Garage
  const standBaseMat = new THREE.MeshStandardMaterial({ color: 0x3f4859, roughness: 0.78, metalness: 0.2 });
  const standRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e2634, roughness: 0.44, metalness: 0.65, envMapIntensity: 0.9 });
  const underRoofStripMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: new THREE.Color(0xffeed0),
    emissiveIntensity: 0.45,
  });

  const specCoords: Array<{ x: number; y: number; z: number; yaw: number; color: number }> = [];
  const crowdPalette = [0xef4444, 0xf59e0b, 0x3b82f6, 0x10b981, 0xe5e7eb, 0x94a3b8, 0xf43f5e];

  const createGrandstand = (x: number, z: number, yaw: number) => {
    const gs = new THREE.Group();
    gs.position.set(x, 0, z);
    gs.rotation.y = yaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let step = 0; step < 6; step++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(6.8 - step * 0.68, 1.22, 38), standBaseMat);
      tier.position.set((step - 2.5) * 0.42, 0.62 + step * 1.12, 0);
      tier.castShadow = true;
      tier.receiveShadow = true;
      gs.add(tier);

      for (let k = -16.5; k <= 16.5; k += 1.9) {
        if (hash2(k + x, step * 7.1 + z) < 0.2) continue;
        const lx = -1.9 + step * 0.78;
        const ly = 1.56 + step * 1.12;
        specCoords.push({
          x: x + lx * cosY + k * sinY,
          y: ly,
          z: z - lx * sinY + k * cosY,
          yaw,
          color: crowdPalette[Math.floor(hash2(x + k * 1.3, z + step * 1.7) * crowdPalette.length)],
        });
      }
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.42, 40), standRoofMat);
    roof.position.set(0.9, 9.5, 0);
    roof.rotation.z = 0.08;
    roof.castShadow = true;
    gs.add(roof);

    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 38.5), underRoofStripMat);
    lightBar.position.set(-3.1, 9.0, 0);
    gs.add(lightBar);

    for (const rz of [-17, -6, 6, 17]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 9.5, 0.55), standRoofMat);
      col.position.set(4.9, 4.75, rz);
      gs.add(col);
    }
    return gs;
  };
  fallbackGroup.add(createGrandstand(-30, -34, 0));
  fallbackGroup.add(createGrandstand(-30, -96, 0));

  if (specCoords.length > 0) {
    const specGeo = new THREE.BoxGeometry(0.54, 0.88, 0.68);
    const specMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const specInst = new THREE.InstancedMesh(specGeo, specMat, specCoords.length);
    const cTmp = new THREE.Color();
    specCoords.forEach((sc, idx) => {
      dummy.position.set(sc.x, sc.y, sc.z);
      dummy.rotation.set(0, sc.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      specInst.setMatrixAt(idx, dummy.matrix);
      specInst.setColorAt(idx, cTmp.setHex(sc.color));
    });
    if (specInst.instanceColor) specInst.instanceColor.needsUpdate = true;
    specInst.computeBoundingSphere();
    fallbackGroup.add(specInst);
  }

  // Race Control Tower
  const towerMat = new THREE.MeshStandardMaterial({
    map: textures.windowGridMap,
    emissive: new THREE.Color(0xcbdfff),
    emissiveMap: textures.windowGridMap,
    emissiveIntensity: 0.35,
    metalness: 0.65,
    roughness: 0.18,
    envMapIntensity: 1.0,
  });
  const towerBaseMat = new THREE.MeshStandardMaterial({ color: 0x202733, metalness: 0.45, roughness: 0.58 });
  const towerGroup = new THREE.Group();
  towerGroup.position.set(29, 0, -10);
  const towerCore = new THREE.Mesh(new THREE.BoxGeometry(6.5, 19, 8.5), towerBaseMat);
  towerCore.position.y = 9.5;
  towerCore.castShadow = true;
  towerGroup.add(towerCore);
  const glassPod = new THREE.Mesh(new THREE.BoxGeometry(9.2, 6.2, 11.4), towerMat);
  glassPod.position.set(-1.2, 17.5, 0);
  towerGroup.add(glassPod);
  const towerCap = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.8, 12.2), standRoofMat);
  towerCap.position.set(-1.2, 21.0, 0);
  towerGroup.add(towerCap);
  fallbackGroup.add(towerGroup);

  // Paddock / Pit Garage Building (fallback until GLB loads)
  const pitBuilding = new THREE.Group();
  pitBuilding.position.set(30, 0, -58);
  const pitBody = new THREE.Mesh(new THREE.BoxGeometry(10.5, 7.6, 56), towerBaseMat);
  pitBody.position.y = 3.8;
  pitBody.castShadow = true;
  pitBody.receiveShadow = true;
  pitBuilding.add(pitBody);

  const pitUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.8, 52), towerMat);
  pitUpperGlass.position.set(-5.32, 5.8, 0);
  pitBuilding.add(pitUpperGlass);

  const bayMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    emissive: new THREE.Color(0xfff0d2),
    emissiveIntensity: 0.25,
    roughness: 0.55,
  });
  for (let gz = -22; gz <= 22; gz += 8.8) {
    const bay = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 3.2), bayMat);
    bay.rotation.y = -Math.PI / 2;
    bay.position.set(-5.32, 1.65, gz);
    pitBuilding.add(bay);
  }
  const pitRoofBanner = new THREE.Mesh(new THREE.PlaneGeometry(34, 1.6), gantrySignMat);
  pitRoofBanner.rotation.y = -Math.PI / 2;
  pitRoofBanner.position.set(-5.32, 8.2, 0);
  pitBuilding.add(pitRoofBanner);
  const pitCanopy = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.5, 58), standRoofMat);
  pitCanopy.position.set(-0.6, 7.7, 0);
  pitBuilding.add(pitCanopy);
  fallbackGroup.add(pitBuilding);

  // 13. Hooded Downward-Facing Circuit Street Lamps + Subtle Light Pools
  const lampBulbMats: THREE.MeshStandardMaterial[] = [];
  const lampLights: THREE.PointLight[] = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3744, metalness: 0.78, roughness: 0.34 });
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x181c24, metalness: 0.65, roughness: 0.42 });
  const bulbMatShared = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xffe6ba),
    emissiveIntensity: 0.9,
    roughness: 0.1,
  });
  lampBulbMats.push(bulbMatShared);

  const poolMat = new THREE.MeshBasicMaterial({
    map: textures.lightPoolTex,
    color: 0xffdea8,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const poolGeo = new THREE.PlaneGeometry(22, 22);
  poolGeo.rotateX(-Math.PI / 2);

  const poleGeo = new THREE.CylinderGeometry(0.14, 0.24, 11.2, 10);
  const armGeo = new THREE.BoxGeometry(4.0, 0.16, 0.22);
  const hoodGeo = new THREE.BoxGeometry(1.75, 0.26, 0.66);
  const bulbGeoLamp = new THREE.PlaneGeometry(1.45, 0.44);
  bulbGeoLamp.rotateX(Math.PI / 2); // faces DOWN onto asphalt!

  let pointLightCount = 0;
  const lampClearSq = (track.barrierOffset + 1.1) * (track.barrierOffset + 1.1);
  for (let i = 0; i < track.samples.length; i += 20) {
    const s = track.samples[i];
    const side = (i / 20) % 2 === 0 ? -1 : 1;
    const lg = new THREE.Group();
    const px = s.x + s.nx * (side * (track.barrierOffset + 2.4));
    const pz = s.z + s.nz * (side * (track.barrierOffset + 2.4));

    let poleBlocked = false;
    for (let j = 0; j < track.samples.length; j += 2) {
      const o = track.samples[j];
      const dx = px - o.x;
      const dz = pz - o.z;
      if (dx * dx + dz * dz < lampClearSq) {
        poleBlocked = true;
        break;
      }
    }
    if (poleBlocked) continue;

    lg.position.set(px, 0, pz);
    lg.rotation.y = headingToAngle(s.tx, s.tz);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 5.6;
    lg.add(pole);

    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(-side * 1.8, 11.2, 0);
    lg.add(arm);

    // Metallic light hood housing shielding upward bloom glare!
    const hood = new THREE.Mesh(hoodGeo, hoodMat);
    hood.position.set(-side * 3.6, 11.26, 0);
    lg.add(hood);

    const bulb = new THREE.Mesh(bulbGeoLamp, bulbMatShared);
    bulb.position.set(-side * 3.6, 11.12, 0);
    lg.add(bulb);

    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(
      s.x + s.nx * (side * (track.roadHalfWidth * 0.25)),
      0.072,
      s.z + s.nz * (side * (track.roadHalfWidth * 0.25)),
    );
    group.add(pool);

    if (!isSoftwareGl && pointLightCount < 4 && i % 80 === 0) {
      const pl = new THREE.PointLight(0xffdca2, 0, 68, 1.45);
      pl.position.set(-side * 3.6, 10.6, 0);
      lg.add(pl);
      lampLights.push(pl);
      pointLightCount++;
    }
    group.add(lg);
  }

  // 14. Realistic Crossed Alpha-Tested Foliage Card Forest (ZERO lollipop balls!)
  const treeCoords: Array<{ x: number; z: number; scale: number; tint: number; yaw: number }> = [];
  let seed = 17;
  const srand = () => {
    const x = Math.sin(seed++ * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const trackCenterX = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const trackCenterZ = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  let trackMaxRadius = 0;
  for (const s of track.samples) {
    const dist = Math.hypot(s.x - trackCenterX, s.z - trackCenterZ);
    if (dist > trackMaxRadius) trackMaxRadius = dist;
  }

  for (let attempt = 0; attempt < 340; attempt++) {
    const ang = srand() * Math.PI * 2;
    const rad = 52 + srand() * (trackMaxRadius + 80);
    const x = trackCenterX + Math.cos(ang) * rad;
    const z = trackCenterZ + Math.sin(ang) * rad;

    let tooClose = false;
    // Keep grandstands, pit garages, control tower, paddock village & Drift Bowl stand clear of trees
    if (x > -64 && x < 84 && z > -152 && z < 45) tooClose = true;
    if (x > 276 && x < 336 && z > 66 && z < 130) tooClose = true;
    if (!tooClose) {
      for (let i = 0; i < track.samples.length; i += 4) {
        const s = track.samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        if (dx * dx + dz * dz < 29 * 29) {
          tooClose = true;
          break;
        }
      }
    }
    if (!tooClose) {
      treeCoords.push({
        x,
        z,
        scale: 0.9 + srand() * 1.1,
        tint: 0.78 + srand() * 0.42,
        yaw: srand() * Math.PI,
      });
    }
  }

  if (!biome.hideProceduralTrees && treeCoords.length > 0) {
    // Tapered organic bark trunk
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.42, 4.4, 7);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.barkMap,
      color: 0xb8a48e,
      roughness: 0.96,
    });

    // Alpha-tested branching foliage card material
    const cardGeo = new THREE.PlaneGeometry(5.6, 6.2);
    cardGeo.translate(0, 2.8, 0);
    const cardMat = new THREE.MeshStandardMaterial({
      map: textures.foliageCardMap,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.94,
      metalness: 0.0,
    });

    // 4 crossed vertical-angled cards per tree -> dense natural silhouette from ALL angles!
    const cardsPerTree = 4;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
    const foliageCards = new THREE.InstancedMesh(cardGeo, cardMat, treeCoords.length * cardsPerTree);
    // Never rasterize 1,200+ alpha-tested foliage quads into the real-time shadow map
    foliageCards.castShadow = false;
    trunks.castShadow = false;
    const cTmp = new THREE.Color();
    const shades = [0x9eb892, 0x839e7a, 0xa8b896, 0x6f8769];

    let fIdx = 0;
    treeCoords.forEach((tc, idx) => {
      dummy.position.set(tc.x, 2.1 * tc.scale, tc.z);
      dummy.rotation.set(0, tc.yaw, 0);
      dummy.scale.set(tc.scale, tc.scale, tc.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      for (let c = 0; c < cardsPerTree; c++) {
        const yRot = tc.yaw + (c / cardsPerTree) * Math.PI;
        const tilt = (c % 2 === 0 ? 0.08 : -0.08);
        const hLift = (1.6 + (c % 2) * 0.45) * tc.scale;
        dummy.position.set(tc.x, hLift, tc.z);
        dummy.rotation.set(tilt, yRot, tilt * 0.5);
        const cw = tc.scale * (0.9 + (c % 2) * 0.16);
        dummy.scale.set(cw, tc.scale * (0.95 + (c % 3) * 0.08), cw);
        dummy.updateMatrix();
        foliageCards.setMatrixAt(fIdx, dummy.matrix);
        cTmp.setHex(shades[(idx + c) % shades.length]).multiplyScalar(tc.tint);
        foliageCards.setColorAt(fIdx, cTmp);
        fIdx++;
      }
    });

    if (foliageCards.instanceColor) foliageCards.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    foliageCards.computeBoundingSphere();
    group.add(trunks, foliageCards);
  }

  // 15. Two-Layer FBM Atmospheric Mountain Ranges (dynamically centered outside EVERY circuit!)
  const nearInner = Math.max(350, trackMaxRadius + track.barrierOffset + 78);
  const nearOuter = nearInner + 230;
  const farInner = nearInner + 185;
  const farOuter = farInner + 320;

  const nearMtnGeo = buildFbmMountainRing({
    centerX: trackCenterX,
    centerZ: trackCenterZ,
    rInner: nearInner,
    rOuter: nearOuter,
    baseHeight: 14,
    peakHeight: 82,
    freqScale: 4.1,
    phaseOffset: 0.4,
    cLow: biome.mountainLowHex,
    cMid: biome.mountainMidHex,
    cHigh: biome.mountainHighHex,
  });
  const nearMtnMesh = new THREE.Mesh(
    nearMtnGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.01 }),
  );
  group.add(nearMtnMesh);

  const farMtnGeo = buildFbmMountainRing({
    centerX: trackCenterX,
    centerZ: trackCenterZ,
    rInner: farInner,
    rOuter: farOuter,
    baseHeight: 38,
    peakHeight: 148,
    freqScale: 2.9,
    phaseOffset: 2.1,
    cLow: biome.mountainMidHex,
    cMid: biome.mountainHighHex,
    cHigh: biome.mountainHighHex,
  });
  const farMtnMesh = new THREE.Mesh(
    farMtnGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0.0 }),
  );
  group.add(farMtnMesh);

  // 16. Outdoor Lighting Rig + Showroom Fill Light (mounted on group for clean disposal on circuit switch!)
  // Tight 1024x1024 shadow frustum (d=64 -> 0.125m/texel, sharper than 2048^2 @ d=140 at 1/4 GPU pixel cost!)
  const shadowMapSize = 1024;
  const shadowHalfExtent = 64;
  const sunLight = new THREE.DirectionalLight(0xffb57a, 2.2);
  sunLight.position.set(160, 82, -190);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 290;
  sunLight.shadow.camera.left = -shadowHalfExtent;
  sunLight.shadow.camera.right = shadowHalfExtent;
  sunLight.shadow.camera.top = shadowHalfExtent;
  sunLight.shadow.camera.bottom = -shadowHalfExtent;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.035;
  group.add(sunLight);
  group.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xffc99e, 0x2d3240, 0.8);
  group.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xffd6a5, 0.65);
  rimLight.position.set(-140, 60, 140);
  group.add(rimLight);

  // Soft showroom fill light highlighting curves/wheels/interior on Main Menu orbit
  const showroomFillLight = new THREE.DirectionalLight(0xdceaff, 0.8);
  showroomFillLight.position.set(14, 10, 18);
  group.add(showroomFillLight);
  group.add(showroomFillLight.target);

  // Load locally downloaded real 3D circuit GLB models for the selected circuit
  const glbAssets = loadCircuitGlbAssets({
    sceneGroup: group,
    fallbackGroup,
    track,
    circuitId,
    maxAnisotropy,
    isSoftwareGl,
    initialTheme: 'sunset',
  });

  const applyTheme = (theme: TimeTheme, targetScene: THREE.Scene): THREE.CanvasTexture => {
    if (!skyTexCache[theme]) {
      skyTexCache[theme] = createSkyTexture(theme);
    }
    const skyTex = skyTexCache[theme]!;
    skyMat.map = skyTex;
    skyMat.needsUpdate = true;

    // Per-circuit atmospheric biome color grading for maximum visual identity across all 5 tracks!
    const biomeFogSunset: Record<CircuitId, number> = {
      'apex-gp': 0xb26d5c,
      'desert-canyon': 0xc87446,
      'drift-docks': 0x866873,
      'kyoto-alpine': 0xb56d6f,
      'monaco-skyline': 0xa86f6d,
    };
    const biomeFogDay: Record<CircuitId, number> = {
      'apex-gp': 0xb8dcf5,
      'desert-canyon': 0xdfd0bc,
      'drift-docks': 0xb6cad8,
      'kyoto-alpine': 0xc2def4,
      'monaco-skyline': 0xb0d9f6,
    };
    const biomeFogNight: Record<CircuitId, number> = {
      'apex-gp': 0x060b18,
      'desert-canyon': 0x100b12,
      'drift-docks': 0x07121e,
      'kyoto-alpine': 0x090b1a,
      'monaco-skyline': 0x061022,
    };

    if (theme === 'sunset') {
      targetScene.fog = new THREE.FogExp2(biomeFogSunset[circuitId], circuitId === 'desert-canyon' ? 0.0016 : 0.00155);
      sunLight.color.setHex(circuitId === 'desert-canyon' ? 0xffa654 : 0xf6b270);
      sunLight.intensity = 2.35;
      sunLight.position.set(190, 68, -180);
      hemiLight.color.setHex(0xf2c298);
      hemiLight.groundColor.setHex(0x312838);
      hemiLight.intensity = 0.86;
      rimLight.color.setHex(0xf5be86);
      rimLight.intensity = 0.78;

      // Dry textured matte asphalt with subtle grazing sunset highlight
      asphaltMat.roughnessMap = textures.asphaltRoughDry;
      asphaltMat.envMapIntensity = 0.4;
      asphaltMat.needsUpdate = true;

      bulbMatShared.emissiveIntensity = 1.1;
      poolMat.opacity = 0.16;
      underRoofStripMat.emissiveIntensity = 0.55;
      towerMat.emissiveIntensity = 0.45;
      bayMat.emissiveIntensity = 0.32;
      ledBoardMats.forEach((m) => (m.emissiveIntensity = 0.24));
      lampLights.forEach((l) => (l.intensity = 24));
      groundMat.color.setHex(biome.groundSunsetHex);
    } else if (theme === 'day') {
      targetScene.fog = new THREE.FogExp2(biomeFogDay[circuitId], 0.00115);
      sunLight.color.setHex(0xfff6e5);
      sunLight.intensity = 2.65;
      sunLight.position.set(120, 210, 90);
      hemiLight.color.setHex(0xcbe8ff);
      hemiLight.groundColor.setHex(0x4c5d40);
      hemiLight.intensity = 0.94;
      rimLight.color.setHex(0xffffff);
      rimLight.intensity = 0.45;

      // Dry textured matte asphalt in Day
      asphaltMat.roughnessMap = textures.asphaltRoughDry;
      asphaltMat.envMapIntensity = 0.32;
      asphaltMat.needsUpdate = true;

      bulbMatShared.emissiveIntensity = 0.1;
      poolMat.opacity = 0.0;
      underRoofStripMat.emissiveIntensity = 0.08;
      towerMat.emissiveIntensity = 0.14;
      bayMat.emissiveIntensity = 0.1;
      ledBoardMats.forEach((m) => (m.emissiveIntensity = 0.08));
      lampLights.forEach((l) => (l.intensity = 0));
      groundMat.color.setHex(biome.groundDayHex);
    } else {
      targetScene.fog = new THREE.FogExp2(biomeFogNight[circuitId], 0.00245);
      sunLight.color.setHex(0x638cd6);
      sunLight.intensity = 0.58;
      sunLight.position.set(-140, 108, 140);
      hemiLight.color.setHex(0x1b2d56);
      hemiLight.groundColor.setHex(0x060912);
      hemiLight.intensity = 0.52;
      rimLight.color.setHex(0x38bdf8);
      rimLight.intensity = 0.82;

      // Slightly damp grainy sheen on asphalt at Night for rich streetlamp reflections
      asphaltMat.roughnessMap = textures.asphaltRoughNight;
      asphaltMat.envMapIntensity = 0.76;
      asphaltMat.needsUpdate = true;

      bulbMatShared.emissiveIntensity = 2.65;
      poolMat.opacity = 0.36;
      underRoofStripMat.emissiveIntensity = 1.3;
      towerMat.emissiveIntensity = 0.8;
      bayMat.emissiveIntensity = 0.58;
      ledBoardMats.forEach((m) => (m.emissiveIntensity = 0.35));
      lampLights.forEach((l) => (l.intensity = 135));
      groundMat.color.setHex(biome.groundNightHex);
    }

    nightStars.visible = theme === 'night';
    glbAssets.applyTheme(theme);
    return skyTex;
  };

  const setCountdownLights = (step: number) => {
    for (let i = 0; i < gantryLights.length; i++) {
      const lit = step >= 1 && step <= 5 && i < step;
      gantryLights[i].emissiveIntensity = lit ? 4.2 : 0.04;
      gantryLights[i].color.setHex(lit ? 0xff3b3b : 0x2b0a0a);
    }
  };

  const setShowroomMode = (active: boolean) => {
    showroomFillLight.intensity = active ? 0.92 : 0.0;
  };

  applyTheme('sunset', scene);

  return {
    group,
    skyMesh,
    gantryLights,
    lampBulbMats,
    lampLights,
    sunLight,
    hemiLight,
    rimLight,
    showroomFillLight,
    shadowHalfExtent,
    shadowMapSize,
    applyTheme,
    setCountdownLights,
    setShowroomMode,
    update: (dt: number, timeSec: number, excitement = 0.35, camera?: THREE.Camera) =>
      glbAssets.update(dt, timeSec, excitement, camera),
    dispose: () => {
      group.remove(glbAssets.group);
      glbAssets.dispose();
      Object.values(skyTexCache).forEach((t) => t?.dispose());
      group.traverse((obj) => {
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
