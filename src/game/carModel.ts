import * as THREE from 'three';
import {
  instantiateGlbCar,
  type CarModelKey,
  type LoadedGlbCarInstance,
  type PaintFinish,
  type RimFinish,
} from './carAssets';
import type { ProceduralTextures } from './textures';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheelsSpin: THREE.Group[];
  paintMaterials: THREE.MeshPhysicalMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  thirdBrakeMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightCones: THREE.Mesh[];
  headlightBeamShaderMats: THREE.ShaderMaterial[];
  headlightSpots: THREE.SpotLight[];
  brakeGlowLight: THREE.PointLight | null;
  nitroGlowLight: THREE.PointLight | null;
  exhaustFlames: THREE.Mesh[];
  exhaustCoreFlames: THREE.Mesh[];
  rearWheelOffsets: [THREE.Vector3, THREE.Vector3];
  exhaustOffsets: [THREE.Vector3, THREE.Vector3];
  setColor: (hex: string, accentHex?: string) => void;
  dispose: () => void;
  updateVisuals: (params: {
    steerAngle: number;
    wheelSpin: number;
    bodyRoll: number;
    bodyPitch: number;
    braking: boolean;
    reversing: boolean;
    nitroActive: boolean;
    backfireActive: boolean;
    isNight: boolean;
    isSunset: boolean;
    timeSec: number;
  }) => void;
}

/**
 * Rounded wide motorsport tire profile using LatheGeometry with UVs mapped for tread + sidewall lettering.
 */
function buildTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const rimR = radius * 0.67;
  const bevel = Math.min(0.052, width * 0.16);
  const bulge = 0.022;

  const pts = [
    new THREE.Vector2(rimR, -hw + 0.015),
    new THREE.Vector2(rimR + 0.04, -hw - bulge * 0.35),
    new THREE.Vector2(radius - bevel, -hw - bulge),
    new THREE.Vector2(radius - 0.012, -hw + bevel * 0.55),
    new THREE.Vector2(radius, -hw + bevel * 1.4),
    new THREE.Vector2(radius, hw - bevel * 1.4),
    new THREE.Vector2(radius - 0.012, hw - bevel * 0.55),
    new THREE.Vector2(radius - bevel, hw + bulge),
    new THREE.Vector2(rimR + 0.04, hw + bulge * 0.35),
    new THREE.Vector2(rimR, hw - 0.015),
    new THREE.Vector2(rimR, -hw + 0.015),
  ];

  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

interface WheelAssembly {
  assemblyGroup: THREE.Group; // non-spinning (holds STATIC brake caliper!)
  spinGroup: THREE.Group; // spins around X proportional to speed
}

function buildDeepDishWheelAssembly(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  rimLipMat: THREE.Material,
  caliperMat: THREE.Material,
  discMat: THREE.Material,
  barrelMat: THREE.Material,
  width: number,
  radius: number,
  isLeftSide: boolean,
): WheelAssembly {
  const assemblyGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  assemblyGroup.add(spinGroup);

  const outerSign = isLeftSide ? -1 : 1;
  const outerFaceX = outerSign * (width * 0.5);
  const dishRecessX = outerSign * (width * 0.5 - 0.056); // deep-dish concave hub recess!

  // 1. Wide rounded tire w/ procedural tread texture
  const tire = new THREE.Mesh(buildTireGeometry(radius, width), tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  // 2. OPEN-ENDED deep-dish inner barrel drum (no cap hiding spokes/rotor/caliper!)
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.675, radius * 0.675, width - 0.01, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelWallMat = barrelMat.clone() as THREE.MeshStandardMaterial;
  barrelWallMat.side = THREE.DoubleSide;
  spinGroup.add(new THREE.Mesh(barrelGeo, barrelWallMat));

  // Dark inner wheel backing plate tucked BEHIND rotor & caliper
  const backingGeo = new THREE.CircleGeometry(radius * 0.66, 20);
  backingGeo.rotateY(outerSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  const backing = new THREE.Mesh(backingGeo, barrelMat);
  backing.position.x = outerFaceX - outerSign * 0.125;
  spinGroup.add(backing);

  // 3. Deep-dish polished outer rim lip ring
  const lipGeo = new THREE.TorusGeometry(radius * 0.665, 0.022, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lipOut = new THREE.Mesh(lipGeo, rimLipMat);
  lipOut.position.x = outerFaceX + outerSign * 0.004;
  spinGroup.add(lipOut);

  const stepLipGeo = new THREE.TorusGeometry(radius * 0.635, 0.012, 8, 28);
  stepLipGeo.rotateY(Math.PI / 2);
  const stepLip = new THREE.Mesh(stepLipGeo, rimLipMat);
  stepLip.position.x = outerFaceX - outerSign * 0.026;
  spinGroup.add(stepLip);

  // 4. Drilled steel brake rotor clearly visible behind spokes!
  const discGeo = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, 0.024, 24);
  discGeo.rotateZ(Math.PI / 2);
  const discOut = new THREE.Mesh(discGeo, discMat);
  discOut.position.x = outerFaceX - outerSign * 0.095;
  spinGroup.add(discOut);

  // Recessed center-lock hub cap
  const hubGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.065, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = dishRecessX;
  spinGroup.add(hub);

  // Center-lock anodized nut
  const nutGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.032, 6);
  nutGeo.rotateZ(Math.PI / 2);
  const nut = new THREE.Mesh(nutGeo, caliperMat);
  nut.position.x = dishRecessX + outerSign * 0.032;
  spinGroup.add(nut);

  // 5. 5 Pairs of Thin Concave Y-Spokes clearly visible inside outer lip!
  const spokeLen = radius * 0.58;
  const spokeGeo = new THREE.BoxGeometry(0.02, spokeLen, 0.024);
  for (let i = 0; i < 5; i++) {
    const baseA = (i / 5) * Math.PI * 2;
    for (const sgn of [-1, 1]) {
      const midA = baseA + sgn * 0.095;
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      const radMid = radius * 0.36;
      spoke.position.set(
        outerFaceX - outerSign * 0.026,
        Math.cos(midA) * radMid,
        Math.sin(midA) * radMid,
      );
      spoke.rotation.x = midA + sgn * 0.08;
      spoke.rotateZ(outerSign * 0.14);
      spinGroup.add(spoke);
    }
  }

  // 6. STATIC Painted Brake Caliper (attached to non-spinning assemblyGroup!)
  const caliperGeo = new THREE.BoxGeometry(0.062, 0.19, 0.11);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(outerFaceX - outerSign * 0.072, 0.06, -0.15);
  caliper.rotation.x = 0.25;
  assemblyGroup.add(caliper);

  return { assemblyGroup, spinGroup };
}

/**
 * Burnt-titanium hollow exhaust tip (silver -> bronze -> cobalt blue heat tint).
 */
function buildBurntTitaniumTip(
  titaniumMat: THREE.Material,
  boreMat: THREE.Material,
  radius: number,
  length: number,
): THREE.Group {
  const g = new THREE.Group();
  const outerGeo = new THREE.CylinderGeometry(radius, radius * 1.04, length, 16, 1, true);
  outerGeo.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(outerGeo, titaniumMat));

  const lipGeo = new THREE.TorusGeometry(radius, 0.009, 8, 16);
  const lip = new THREE.Mesh(lipGeo, titaniumMat);
  lip.position.z = length * 0.5;
  g.add(lip);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.89, 14), boreMat);
  bore.position.z = length * 0.44;
  g.add(bore);

  return g;
}

/**
 * Ultra-subtle additive Fresnel volumetric headlight mist shader (max opacity ~0.09).
 */
function createFresnelBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xfff1d4) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // Soft axial fade from headlight lens (vUv.y = 1) -> far distance (vUv.y = 0)
        float distFade = pow(clamp(vUv.y, 0.0, 1.0), 2.1);
        float tipFade = smoothstep(1.0, 0.9, vUv.y);
        // Grazing Fresnel edge fade so cone edges dissolve softly with zero hard outline!
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.2);
        float alpha = distFade * tipFade * fresnel * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export function createSportsCar(params: {
  color: string;
  accent: string;
  textures: ProceduralTextures;
  isPlayer: boolean;
  isSoftwareGl: boolean;
  modelKey?: CarModelKey;
  finish?: PaintFinish;
  rimFinish?: RimFinish;
  maxAnisotropy?: number;
}): CarRig {
  const { textures } = params;
  const root = new THREE.Group();

  // Soft radial contact shadow grounded cleanly above road surface
  const shadowGeo = new THREE.PlaneGeometry(3.45, 6.25);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.046;
  root.add(shadowMesh);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // --- Calibrated Glare-Free PBR Materials ---
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(params.color),
    metalness: 0.62,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.1, // kept restrained so Sunset/Day never explodes white!
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(params.accent),
    metalness: 0.48,
    roughness: 0.26,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.0,
  });
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: textures.carbonMap,
    bumpMap: textures.carbonBump,
    bumpScale: 0.025,
    color: 0xffffff,
    metalness: 0.35,
    roughness: 0.32,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.95,
  });
  const panelGapMat = new THREE.MeshBasicMaterial({ color: 0x0a0b0e });
  const honeycombMat = new THREE.MeshStandardMaterial({
    map: textures.honeycombMap,
    color: 0xffffff,
    roughness: 0.7,
    metalness: 0.25,
  });
  // Semi-transparent tinted glass showing sculpted interior cockpit!
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1320,
    transparent: true,
    opacity: 0.66,
    roughness: 0.06,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
    depthWrite: false,
  });
  const trimBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a0d12,
    metalness: 0.4,
    roughness: 0.16,
    clearcoat: 1.0,
    envMapIntensity: 1.1,
  });
  const interiorDarkMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.92, metalness: 0.08 });
  const interiorSeatMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.85, metalness: 0.05 });
  const rollCageMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.78, roughness: 0.32 });
  const underbodyMat = new THREE.MeshStandardMaterial({ color: 0x07080b, metalness: 0.1, roughness: 0.95 });

  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTreadMap,
    color: 0xffffff,
    metalness: 0.03,
    roughness: 0.92,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.92,
    roughness: 0.22,
    envMapIntensity: 1.25,
  });
  const rimLipMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    metalness: 0.96,
    roughness: 0.14,
    envMapIntensity: 1.35,
  });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x090c11, metalness: 0.32, roughness: 0.74 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x7a8391, metalness: 0.88, roughness: 0.34 });
  const titaniumMat = new THREE.MeshStandardMaterial({
    map: textures.titaniumMap,
    color: 0xffffff,
    metalness: 0.94,
    roughness: 0.18,
    envMapIntensity: 1.3,
    side: THREE.DoubleSide,
  });
  const exhaustBoreMat = new THREE.MeshBasicMaterial({ color: 0x020305 });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: params.isPlayer ? 0xe11d48 : 0xeab308,
    metalness: 0.35,
    roughness: 0.32,
  });

  // Selective HDR Emissives (calibrated to avoid whiteout bloom!)
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: new THREE.Color(0xfff4de),
    emissiveIntensity: 1.6,
    roughness: 0.1,
    toneMapped: false,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: new THREE.Color(0xe61c1c),
    emissiveIntensity: 1.35,
    roughness: 0.14,
    toneMapped: false,
  });
  const thirdBrakeMat = new THREE.MeshStandardMaterial({
    color: 0x3b0707,
    emissive: new THREE.Color(0xe61c1c),
    emissiveIntensity: 0.25,
    roughness: 0.14,
    toneMapped: false,
  });
  // Crisp sharp reverse LED bars — NEVER blinding glare!
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    emissive: new THREE.Color(0xf1f5f9),
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  // 1. Flowing Sculpted GT Supercar Chassis (low nose -> curved beltline -> muscular rear haunch)
  const chassisShape = new THREE.Shape();
  chassisShape.moveTo(-2.34, 0.24);
  chassisShape.quadraticCurveTo(-2.30, 0.45, -2.14, 0.56);
  chassisShape.quadraticCurveTo(-1.74, 0.67, -1.26, 0.72);
  chassisShape.quadraticCurveTo(-0.82, 0.78, -0.44, 0.80);
  chassisShape.quadraticCurveTo(0.28, 0.81, 0.92, 0.85);
  chassisShape.quadraticCurveTo(1.52, 0.92, 2.02, 0.87);
  chassisShape.lineTo(2.24, 0.79);
  chassisShape.quadraticCurveTo(2.27, 0.56, 2.19, 0.36);
  chassisShape.lineTo(1.94, 0.23);
  chassisShape.lineTo(-1.98, 0.21);
  chassisShape.closePath();

  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.085,
    bevelSegments: 5,
    curveSegments: 16,
  });
  chassisGeo.translate(0, 0, -0.86);
  chassisGeo.rotateY(-Math.PI / 2);
  const chassisMesh = new THREE.Mesh(chassisGeo, paintMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  bodyGroup.add(chassisMesh);

  // Dark deep wheel well liners & underbody pan (wheels sit inside dark cavities!)
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.10, 4.24), underbodyMat);
  floorPan.position.set(0, 0.21, 0.0);
  bodyGroup.add(floorPan);

  const wheelWellMat = new THREE.MeshStandardMaterial({
    color: 0x07080b,
    metalness: 0.1,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const wellGeo = new THREE.CylinderGeometry(0.455, 0.455, 0.42, 18, 1, true, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const fWell = new THREE.Mesh(wellGeo, wheelWellMat);
    fWell.position.set(sx * 0.88, 0.365, -1.32);
    bodyGroup.add(fWell);
    const rWell = new THREE.Mesh(wellGeo, wheelWellMat);
    rWell.position.set(sx * 0.91, 0.375, 1.26);
    bodyGroup.add(rWell);
  }

  // Subtle dark Panel Gap Seam Lines (hood shut line, door seams, bumper seams)
  for (const sx of [-1, 1]) {
    // Hood side shut line
    const hoodSeam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1.48), panelGapMat);
    hoodSeam.position.set(sx * 0.62, 0.785, -1.32);
    hoodSeam.rotation.x = 0.085;
    bodyGroup.add(hoodSeam);

    // Door front & rear vertical shut lines
    const doorFront = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.48, 0.012), panelGapMat);
    doorFront.position.set(sx * 1.028, 0.56, -0.78);
    bodyGroup.add(doorFront);

    const doorRear = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.50, 0.012), panelGapMat);
    doorRear.position.set(sx * 1.028, 0.58, 0.48);
    doorRear.rotation.x = -0.14;
    bodyGroup.add(doorRear);

    // Door beltline seam handle recess
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.16), trimBlackMat);
    handle.position.set(sx * 1.028, 0.73, 0.32);
    bodyGroup.add(handle);
  }
  // Hood front horizontal shut line
  const noseSeam = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.012, 0.012), panelGapMat);
  noseSeam.position.set(0, 0.685, -2.02);
  bodyGroup.add(noseSeam);

  // Flared Widebody Wheel Arches + Side Aero Vents + Carbon Skirts
  const archProfile = new THREE.Shape();
  archProfile.absarc(0, 0, 0.495, 0.05, Math.PI - 0.05, false);
  archProfile.absarc(0, 0, 0.415, Math.PI - 0.05, 0.05, true);
  archProfile.closePath();

  const fFenderGeo = new THREE.ExtrudeGeometry(archProfile, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 3,
    curveSegments: 16,
  });
  fFenderGeo.translate(0, 0, -0.12);
  fFenderGeo.rotateY(-Math.PI / 2);

  const rFenderGeo = new THREE.ExtrudeGeometry(archProfile, {
    depth: 0.30,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.036,
    bevelSegments: 3,
    curveSegments: 16,
  });
  rFenderGeo.translate(0, 0, -0.15);
  rFenderGeo.rotateY(-Math.PI / 2);

  for (const sx of [-1, 1]) {
    const fArch = new THREE.Mesh(fFenderGeo, paintMat);
    fArch.position.set(sx * 0.95, 0.37, -1.32);
    fArch.castShadow = true;
    bodyGroup.add(fArch);

    const rArch = new THREE.Mesh(rFenderGeo, paintMat);
    rArch.position.set(sx * 0.99, 0.38, 1.26);
    rArch.scale.set(1.12, 1.06, 1.08);
    rArch.castShadow = true;
    bodyGroup.add(rArch);

    // Side aero vent backed by honeycomb mesh
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.50), trimBlackMat);
    ventFrame.position.set(sx * 1.022, 0.56, 0.58);
    ventFrame.rotation.y = sx * 0.05;
    bodyGroup.add(ventFrame);
    const ventMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.18), honeycombMat);
    ventMesh.position.set(sx * 1.052, 0.56, 0.58);
    ventMesh.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(ventMesh);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.072, 2.22), carbonMat);
    skirt.position.set(sx * 1.01, 0.225, -0.04);
    bodyGroup.add(skirt);

    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 0.20), accentMat);
    winglet.position.set(sx * 1.09, 0.28, 0.88);
    bodyGroup.add(winglet);
  }

  // Sculpted Hood Vent & Center Racing Stripe
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.036, 0.82), carbonMat);
  hoodVent.position.set(0, 0.742, -1.32);
  hoodVent.rotation.x = 0.09;
  bodyGroup.add(hoodVent);

  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 1.54), accentMat);
  hoodStripe.position.set(0, 0.778, -1.28);
  hoodStripe.rotation.x = 0.09;
  bodyGroup.add(hoodStripe);

  // 2. Detailed Front Fascia (Honeycomb mesh grille, thin splitter + struts, L-DRL headlights, wiper)
  const splitterShape = new THREE.Shape();
  splitterShape.moveTo(-1.05, -0.18);
  splitterShape.quadraticCurveTo(0, -0.44, 1.05, -0.18);
  splitterShape.lineTo(1.02, 0.28);
  splitterShape.lineTo(-1.02, 0.28);
  splitterShape.closePath();
  const splitterGeo = new THREE.ExtrudeGeometry(splitterShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  splitterGeo.rotateX(Math.PI / 2);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.22, -2.24);
  splitter.castShadow = true;
  bodyGroup.add(splitter);

  // Metallic splitter support tie-rods/struts
  for (const sx of [-0.46, 0.46]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.14, 8), rimLipMat);
    strut.position.set(sx, 0.28, -2.41);
    strut.rotation.x = 0.22;
    bodyGroup.add(strut);
  }

  // Recessed honeycomb mesh front bumper grille + outer intake ducts
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.22, 0.10), underbodyMat);
  grilleRecess.position.set(0, 0.36, -2.35);
  bodyGroup.add(grilleRecess);
  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.18), honeycombMat);
  grilleMesh.position.set(0, 0.36, -2.406);
  grilleMesh.rotation.y = Math.PI;
  bodyGroup.add(grilleMesh);

  for (const sx of [-1, 1]) {
    const sideDuct = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.14), honeycombMat);
    sideDuct.position.set(sx * 0.86, 0.36, -2.355);
    sideDuct.rotation.y = Math.PI + sx * 0.18;
    bodyGroup.add(sideDuct);

    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.32), carbonMat);
    canard.position.set(sx * 1.00, 0.36, -2.22);
    canard.rotation.set(0.24, sx * -0.2, sx * -0.18);
    bodyGroup.add(canard);
  }

  // Recessed Front Headlight Housings w/ Sharp L-Shaped LED DRL Strips!
  for (const sx of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(sx * 0.68, 0.56, -2.26);
    hlGroup.rotation.y = sx * -0.18;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.16), trimBlackMat);
    hlGroup.add(housing);
    // Horizontal DRL blade
    const drlH = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.024, 0.04), headlightMat);
    drlH.position.set(0, -0.028, -0.075);
    hlGroup.add(drlH);
    // Angled outer "L" kick-up
    const drlV = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.078, 0.04), headlightMat);
    drlV.position.set(sx * 0.165, 0.005, -0.075);
    hlGroup.add(drlV);
    // Twin projector lenses inside housing
    for (const px of [-0.06, 0.06]) {
      const proj = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 10), headlightMat);
      proj.rotation.x = Math.PI / 2;
      proj.position.set(px, 0.015, -0.062);
      hlGroup.add(proj);
    }
    bodyGroup.add(hlGroup);
  }

  // Subtle Windshield Wiper resting cleanly at glass base
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.016, 0.022), trimBlackMat);
  wiper.position.set(0.08, 0.84, -0.78);
  wiper.rotation.y = -0.16;
  bodyGroup.add(wiper);

  // 3. Dim Interior Cockpit visible through semi-transparent glass!
  const interiorGroup = new THREE.Group();
  // Cabin floor tub
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.06, 1.85), interiorDarkMat);
  tub.position.set(0, 0.45, 0.16);
  interiorGroup.add(tub);

  // Dashboard cowling
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.24, 0.42), interiorDarkMat);
  dash.position.set(0, 0.82, -0.52);
  interiorGroup.add(dash);

  // Flat-bottom GT Steering wheel (left side driver position)
  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 8, 18), trimBlackMat);
  steering.position.set(-0.32, 0.88, -0.28);
  steering.rotation.x = -0.35;
  interiorGroup.add(steering);

  // Dual sculpted racing bucket seats w/ headrests & accent harness bars
  for (const sx of [-0.32, 0.32]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.42), interiorSeatMat);
    cushion.position.set(sx, 0.56, 0.12);
    interiorGroup.add(cushion);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.09), interiorSeatMat);
    backrest.position.set(sx, 0.82, 0.32);
    backrest.rotation.x = -0.18;
    interiorGroup.add(backrest);

    const bolsterL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.14), interiorDarkMat);
    bolsterL.position.set(sx - 0.17, 0.78, 0.29);
    bolsterL.rotation.x = -0.18;
    interiorGroup.add(bolsterL);
    const bolsterR = bolsterL.clone();
    bolsterR.position.x = sx + 0.17;
    interiorGroup.add(bolsterR);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.09), accentMat);
    headrest.position.set(sx, 1.12, 0.37);
    interiorGroup.add(headrest);
  }

  // Tubular Roll Cage Hoop behind seats
  const cageGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.64, 8);
  for (const sx of [-0.52, 0.52]) {
    const post = new THREE.Mesh(cageGeo, rollCageMat);
    post.position.set(sx, 0.86, 0.58);
    interiorGroup.add(post);

    const diag = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), rollCageMat);
    diag.position.set(sx, 0.86, 0.84);
    diag.rotation.x = 0.72;
    interiorGroup.add(diag);
  }
  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.06, 8), rollCageMat);
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, 1.18, 0.58);
  interiorGroup.add(topBar);
  bodyGroup.add(interiorGroup);

  // 4. Curved Fastback Cabin Glass Shell (semi-transparent so cockpit peeks through!)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.88, 0.78);
  cabinShape.quadraticCurveTo(-0.35, 1.24, 0.18, 1.26);
  cabinShape.quadraticCurveTo(0.88, 1.25, 1.66, 0.87);
  cabinShape.lineTo(1.56, 0.78);
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.045,
    bevelSegments: 4,
    curveSegments: 16,
  });
  cabinGeo.translate(0, 0, -0.69);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Painted roof panel shell cleanly above glass bevel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.046, 0.96), paintMat);
  roof.position.set(0, 1.318, 0.24);
  roof.rotation.x = 0.032;
  roof.castShadow = true;
  bodyGroup.add(roof);

  const roofFin = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.42), carbonMat);
  roofFin.position.set(0, 1.352, 0.26);
  bodyGroup.add(roofFin);

  // Glossy Black A/B/C Pillars & Sleek Wing Mirrors
  for (const sx of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.72, 0.07), trimBlackMat);
    aPillar.position.set(sx * 0.71, 1.03, -0.50);
    aPillar.rotation.set(0.88, 0, sx * -0.14);
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.46, 0.072), trimBlackMat);
    bPillar.position.set(sx * 0.75, 1.02, 0.28);
    bPillar.rotation.z = sx * -0.14;
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.62, 0.08), trimBlackMat);
    cPillar.position.set(sx * 0.71, 1.04, 1.18);
    cPillar.rotation.set(-0.92, 0, sx * -0.14);
    bodyGroup.add(cPillar);

    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.046), carbonMat);
    stalk.position.set(sx * 0.94, 0.84, -0.58);
    bodyGroup.add(stalk);

    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), paintMat);
    mirrorCap.scale.set(1.22, 0.56, 1.02);
    mirrorCap.position.set(sx * 1.09, 0.88, -0.56);
    mirrorCap.castShadow = true;
    bodyGroup.add(mirrorCap);
  }

  // 5. PRECISION REAR FASCIA (recessed black glossy housing framing flush LED strip — zero clipping!)
  const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.20, 0.14), trimBlackMat);
  tailHousing.position.set(0, 0.725, 2.325);
  bodyGroup.add(tailHousing);

  // Clean horizontal HDR LED tail blade embedded inside housing
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.036, 0.045), brakeLightMat);
  ledStrip.position.set(0, 0.742, 2.388);
  bodyGroup.add(ledStrip);

  for (const sx of [-1, 1]) {
    const bladeOuter = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.052, 0.046), brakeLightMat);
    bladeOuter.position.set(sx * 0.70, 0.72, 2.389);
    bladeOuter.rotation.z = sx * 0.1;
    bodyGroup.add(bladeOuter);

    const fang = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.13, 0.046), brakeLightMat);
    fang.position.set(sx * 0.87, 0.675, 2.388);
    bodyGroup.add(fang);

    // Compact sharp reverse white LED bar
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.044), reverseLightMat);
    rev.position.set(sx * 0.50, 0.656, 2.388);
    bodyGroup.add(rev);
  }

  // Third Brake Light centered on rear roof edge
  const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.06), thirdBrakeMat);
  thirdBrake.position.set(0, 1.30, 0.76);
  bodyGroup.add(thirdBrake);

  // Rear License Plate ("APEX GT") + dark frame
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.175, 0.05), underbodyMat);
  plateFrame.position.set(0, 0.535, 2.345);
  bodyGroup.add(plateFrame);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.14),
    new THREE.MeshStandardMaterial({
      map: textures.plateMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.plateMap,
      emissiveIntensity: 0.28,
      roughness: 0.42,
    }),
  );
  plate.position.set(0, 0.535, 2.375);
  bodyGroup.add(plate);

  // Precision Carbon Diffuser w/ 4 Sharp Vertical Aero Fins
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.25, 0.34), carbonMat);
  diffuser.position.set(0, 0.32, 2.26);
  diffuser.rotation.x = -0.14;
  bodyGroup.add(diffuser);
  for (const fx of [-0.66, -0.22, 0.22, 0.66]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.24, 0.38), carbonMat);
    fin.position.set(fx, 0.31, 2.32);
    fin.rotation.x = -0.12;
    bodyGroup.add(fin);
  }

  // Quad Burnt-Titanium Hollow Exhaust Tips
  const exhaustOffsets: [THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(-0.455, 0.36, 2.46),
    new THREE.Vector3(0.455, 0.36, 2.46),
  ];
  for (const ex of [-0.53, -0.38, 0.38, 0.53]) {
    const tip = buildBurntTitaniumTip(titaniumMat, exhaustBoreMat, 0.056, 0.25);
    tip.position.set(ex, 0.36, 2.37);
    bodyGroup.add(tip);
  }

  // Sharp Tapered Blue-Orange Backfire & Nitro Plasma Plumes (NO flat disc cap!)
  const exhaustFlames: THREE.Mesh[] = [];
  const exhaustCoreFlames: THREE.Mesh[] = [];
  const flameOuterGeo = new THREE.SphereGeometry(0.115, 10, 8);
  flameOuterGeo.scale(1.0, 0.85, 4.0);
  flameOuterGeo.translate(0, 0, 0.44);
  const flameInnerGeo = new THREE.SphereGeometry(0.06, 8, 8);
  flameInnerGeo.scale(1.0, 0.85, 3.3);
  flameInnerGeo.translate(0, 0, 0.26);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  for (const offset of exhaustOffsets) {
    const flame = new THREE.Mesh(flameOuterGeo, flameOuterMat.clone());
    flame.position.copy(offset);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);

    const core = new THREE.Mesh(flameInnerGeo, flameInnerMat.clone());
    core.position.copy(offset);
    core.visible = false;
    bodyGroup.add(core);
    exhaustCoreFlames.push(core);
  }

  // 6. Swan-Neck GT Carbon Rear Wing + Carbon Endplates w/ Thin Accent Stripe
  for (const sx of [-0.56, 0.56]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.44, 0.22), carbonMat);
    pylon.position.set(sx, 1.07, 2.02);
    pylon.rotation.x = 0.24;
    pylon.castShadow = true;
    bodyGroup.add(pylon);

    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.08, 0.24), carbonMat);
    hook.position.set(sx, 1.29, 2.12);
    bodyGroup.add(hook);
  }
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.044, 0.36), carbonMat);
  wingBlade.position.set(0, 1.255, 2.12);
  wingBlade.rotation.x = 0.14;
  wingBlade.castShadow = true;
  bodyGroup.add(wingBlade);

  for (const sx of [-1.07, 1.07]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.46), carbonMat);
    ep.position.set(sx, 1.24, 2.12);
    bodyGroup.add(ep);
    const epTrim = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.032, 0.46), accentMat);
    epTrim.position.set(sx, 1.345, 2.12);
    bodyGroup.add(epTrim);
  }

  // 7. Additive Fresnel Volumetric Headlight Mist + Soft Ground Beam Decal
  const headlightCones: THREE.Mesh[] = [];
  const headlightBeamShaderMats: THREE.ShaderMaterial[] = [];

  const beamGeo = new THREE.PlaneGeometry(6.4, 17.5);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, -8.75);
  const beamMat = new THREE.MeshBasicMaterial({
    map: textures.headlightBeam,
    color: 0xfff3d4,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const groundBeam = new THREE.Mesh(beamGeo, beamMat);
  groundBeam.position.set(0, 0.082, -2.22);
  root.add(groundBeam);
  headlightCones.push(groundBeam);

  // Subtle Fresnel mist cones (max alpha 0.08-0.11 fading cleanly to 0%!)
  const mistConeGeo = new THREE.ConeGeometry(1.65, 9.2, 20, 1, true);
  mistConeGeo.rotateX(Math.PI / 2);
  mistConeGeo.translate(0, 0, -4.6);
  for (const sx of [-0.68, 0.68]) {
    const sMat = createFresnelBeamMaterial();
    headlightBeamShaderMats.push(sMat);
    const mist = new THREE.Mesh(mistConeGeo, sMat);
    mist.position.set(sx, 0.56, -2.35);
    mist.rotation.x = 0.05;
    root.add(mist);
  }

  const headlightSpots: THREE.SpotLight[] = [];
  let brakeGlowLight: THREE.PointLight | null = null;
  let nitroGlowLight: THREE.PointLight | null = null;
  if (params.isPlayer && !params.isSoftwareGl) {
    for (const sx of [-0.65, 0.65]) {
      const spot = new THREE.SpotLight(0xfff1d6, 0, 56, Math.PI / 6.2, 0.62, 1.4);
      spot.position.set(sx, 0.68, -2.25);
      spot.target.position.set(sx * 1.5, 0.0, -24);
      bodyGroup.add(spot);
      bodyGroup.add(spot.target);
      headlightSpots.push(spot);
    }

    brakeGlowLight = new THREE.PointLight(0xff2020, 0, 10, 2.0);
    brakeGlowLight.position.set(0, 0.72, 2.95);
    bodyGroup.add(brakeGlowLight);

    nitroGlowLight = new THREE.PointLight(0x38bdf8, 0, 12, 1.8);
    nitroGlowLight.position.set(0, 0.48, 3.35);
    bodyGroup.add(nitroGlowLight);
  }

  // 8. 4 Deep-Dish Concave Wheels w/ Treaded Tires & STATIC Calipers
  const wheelRadius = 0.365;
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-1.00, wheelRadius, -1.32);
  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(1.00, wheelRadius, -1.32);

  const fl = buildDeepDishWheelAssembly(tireMat, rimMat, rimLipMat, caliperMat, discMat, barrelMat, 0.30, wheelRadius, true);
  const fr = buildDeepDishWheelAssembly(tireMat, rimMat, rimLipMat, caliperMat, discMat, barrelMat, 0.30, wheelRadius, false);
  frontLeftPivot.add(fl.assemblyGroup);
  frontRightPivot.add(fr.assemblyGroup);

  const rlGroup = new THREE.Group();
  rlGroup.position.set(-1.04, wheelRadius + 0.01, 1.26);
  const rl = buildDeepDishWheelAssembly(tireMat, rimMat, rimLipMat, caliperMat, discMat, barrelMat, 0.36, wheelRadius + 0.01, true);
  rlGroup.add(rl.assemblyGroup);

  const rrGroup = new THREE.Group();
  rrGroup.position.set(1.04, wheelRadius + 0.01, 1.26);
  const rr = buildDeepDishWheelAssembly(tireMat, rimMat, rimLipMat, caliperMat, discMat, barrelMat, 0.36, wheelRadius + 0.01, false);
  rrGroup.add(rr.assemblyGroup);

  root.add(frontLeftPivot, frontRightPivot, rlGroup, rrGroup);

  const wheelsSpin = [fl.spinGroup, fr.spinGroup, rl.spinGroup, rr.spinGroup];
  const rearWheelOffsets: [THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(-1.04, 0.08, 1.26),
    new THREE.Vector3(1.04, 0.08, 1.26),
  ];

  // Track procedural geometry so we can swap cleanly once the real 3D GLB car loads
  const keepOnBodyGroup = new Set<THREE.Object3D>([
    ...exhaustFlames,
    ...exhaustCoreFlames,
    ...headlightSpots,
    ...headlightSpots.map((s) => s.target),
    ...(brakeGlowLight ? [brakeGlowLight] : []),
    ...(nitroGlowLight ? [nitroGlowLight] : []),
  ]);
  const proceduralBodyNodes = bodyGroup.children.filter((c) => !keepOnBodyGroup.has(c));
  const proceduralWheelNodes: THREE.Object3D[] = [
    frontLeftPivot,
    frontRightPivot,
    rlGroup,
    rrGroup,
  ];

  let glbInstance: LoadedGlbCarInstance | null = null;
  let disposed = false;
  let currentHex = params.color;
  let currentAccentHex = params.accent;
  const steerTmpQuat = new THREE.Quaternion();
  const steerAxisZ = new THREE.Vector3(0, 0, 1);
  const steerAxisY = new THREE.Vector3(0, 1, 0);

  const disposeClonedGlbMaterials = (inst: LoadedGlbCarInstance) => {
    const mats = new Set<THREE.Material>();
    const collectMats = (node: THREE.Object3D) => {
      node.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) mats.add(m);
          } else {
            mats.add(obj.material);
          }
        }
      });
    };
    collectMats(inst.bodyRoot);
    collectMats(inst.wheelsRoot);
    for (const m of mats) {
      m.dispose();
    }
  };

  if (params.modelKey) {
    void instantiateGlbCar({
      modelKey: params.modelKey,
      color: params.color,
      accent: params.accent,
      finish: params.finish,
      rimFinish: params.rimFinish,
      isPlayer: params.isPlayer,
      maxAnisotropy: params.maxAnisotropy,
      textures,
    })
      .then((instance) => {
        if (disposed) {
          disposeClonedGlbMaterials(instance);
          return;
        }
        // Degradasi anggun: GLB "valid" tapi tanpa mesh tidak boleh menggantikan
        // mobil prosedural — lempar agar .catch mempertahankan fallback terlihat.
        let meshCount = 0;
        instance.bodyRoot.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshCount++;
        });
        if (meshCount === 0) {
          disposeClonedGlbMaterials(instance);
          throw new Error('GLB tanpa mesh — memakai fallback prosedural');
        }
        glbInstance = instance;

        for (const n of proceduralBodyNodes) n.visible = false;
        for (const n of proceduralWheelNodes) n.visible = false;

        // Tailor contact shadow footprint to this exact luxury car's real dimensions
        shadowMesh.scale.set(
          (instance.footprintWidth * 1.48) / 3.45,
          1,
          (instance.footprintLength * 1.28) / 6.25,
        );

        bodyGroup.add(instance.bodyRoot);
        root.add(instance.wheelsRoot);

        // Apply latest selected paint colors (in case player switched color while loading)
        for (const m of instance.paintMaterials) {
          m.color.set(currentHex);
        }
        for (const m of instance.accentMaterials) {
          m.color.set(currentAccentHex);
        }

        // Align exhaust flames & rear wheel skid/smoke emitters to the loaded car's real geometry
        exhaustOffsets[0].copy(instance.exhaustOffsets[0]);
        exhaustOffsets[1].copy(instance.exhaustOffsets[1]);
        for (let i = 0; i < exhaustFlames.length; i++) {
          exhaustFlames[i].position.copy(exhaustOffsets[i]);
          exhaustCoreFlames[i].position.copy(exhaustOffsets[i]);
        }
        rearWheelOffsets[0].copy(instance.rearWheelOffsets[0]);
        rearWheelOffsets[1].copy(instance.rearWheelOffsets[1]);
      })
      .catch((err) => {
        console.warn(`Failed to load 3D car GLB (${params.modelKey}), using procedural fallback:`, err);
      });
  }

  return {
    root,
    bodyGroup,
    frontLeftPivot,
    frontRightPivot,
    wheelsSpin,
    paintMaterials: [paintMat],
    brakeLightMat,
    thirdBrakeMat,
    reverseLightMat,
    headlightMat,
    headlightCones,
    headlightBeamShaderMats,
    headlightSpots,
    brakeGlowLight,
    nitroGlowLight,
    exhaustFlames,
    exhaustCoreFlames,
    rearWheelOffsets,
    exhaustOffsets,
    dispose() {
      if (disposed) return;
      disposed = true;

      // Detach GLB subtrees first so we never dispose shared cached GLB BufferGeometries
      if (glbInstance) {
        bodyGroup.remove(glbInstance.bodyRoot);
        root.remove(glbInstance.wheelsRoot);
        disposeClonedGlbMaterials(glbInstance);
        glbInstance = null;
      }

      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry) geos.add(obj.geometry);
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              for (const m of obj.material) mats.add(m);
            } else {
              mats.add(obj.material);
            }
          }
        }
      });
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
    setColor(hex: string, accentHex?: string) {
      currentHex = hex;
      if (accentHex) currentAccentHex = accentHex;
      paintMat.color.set(hex);
      if (accentHex) accentMat.color.set(accentHex);
      if (glbInstance) {
        for (const m of glbInstance.paintMaterials) {
          m.color.set(hex);
        }
        if (accentHex) {
          for (const m of glbInstance.accentMaterials) {
            m.color.set(accentHex);
          }
        }
      }
    },
    updateVisuals({
      steerAngle,
      wheelSpin,
      bodyRoll,
      bodyPitch,
      braking,
      reversing,
      nitroActive,
      backfireActive,
      isNight,
      isSunset,
      timeSec,
    }) {
      if (glbInstance) {
        glbInstance.frontLeftPivot.rotation.y = steerAngle;
        glbInstance.frontRightPivot.rotation.y = steerAngle;
        for (const w of glbInstance.wheelsSpin) {
          w.rotation.x = -wheelSpin;
        }
        if (glbInstance.steeringWheel && glbInstance.steeringWheelBaseQuat) {
          steerTmpQuat.setFromAxisAngle(
            glbInstance.steeringSpinAxis === 'y' ? steerAxisY : steerAxisZ,
            steerAngle * 2.2,
          );
          glbInstance.steeringWheel.quaternion
            .copy(glbInstance.steeringWheelBaseQuat)
            .multiply(steerTmpQuat);
        }
      } else {
        frontLeftPivot.rotation.y = steerAngle;
        frontRightPivot.rotation.y = steerAngle;
        for (const w of wheelsSpin) {
          w.rotation.x = -wheelSpin;
        }
      }

      bodyGroup.rotation.z = bodyRoll;
      bodyGroup.rotation.x = bodyPitch;

      // Restrained glare-free clearcoat intensity per time of day
      const targetEnvIntensity = isNight ? 1.45 : 1.15;
      paintMat.envMapIntensity = targetEnvIntensity;
      if (glbInstance) {
        for (const m of glbInstance.paintMaterials) {
          m.envMapIntensity = targetEnvIntensity;
        }
        for (const m of glbInstance.accentMaterials) {
          m.envMapIntensity = isNight ? 1.3 : 1.05;
        }
      }

      // Headlights & Fresnel air-mist cone opacity (strictly subtle 0.07-0.11 at night!)
      const groundBeamOpacity = isNight ? 0.56 : isSunset ? (params.isPlayer ? 0.16 : 0.08) : 0.0;
      const mistOpacity = isNight ? 0.095 : isSunset ? (params.isPlayer ? 0.028 : 0.0) : 0.0;
      const hlIntensity = isNight ? 2.4 : isSunset ? 1.45 : 0.9;
      headlightMat.emissiveIntensity = hlIntensity;
      if (glbInstance) {
        for (const m of glbInstance.headlightMaterials) {
          m.emissiveIntensity = hlIntensity;
        }
      }
      for (const c of headlightCones) {
        (c.material as THREE.MeshBasicMaterial).opacity = groundBeamOpacity;
        c.visible = groundBeamOpacity > 0.01;
      }
      for (const sm of headlightBeamShaderMats) {
        sm.uniforms.uIntensity.value = mistOpacity;
      }
      for (const s of headlightSpots) {
        s.intensity = isNight ? 95 : isSunset ? 16 : 0;
      }

      // Clean selective LED brake strip + sharp restrained reverse light bars (1.2 max!)
      const brakeIntensity = braking ? 3.8 : isNight ? 1.65 : 1.05;
      brakeLightMat.emissiveIntensity = brakeIntensity;
      thirdBrakeMat.emissiveIntensity = braking ? 3.4 : isNight ? 0.25 : 0.12;
      reverseLightMat.emissiveIntensity = reversing ? 1.2 : 0.0;
      if (glbInstance) {
        for (const m of glbInstance.brakeLightMaterials) {
          m.emissiveIntensity = braking ? 3.6 : isNight ? 1.55 : 0.78;
        }
      }

      if (brakeGlowLight) {
        brakeGlowLight.intensity = braking
          ? (isNight ? 12 : 4.5)
          : (isNight ? 2.5 : 0.6);
      }

      // Exhaust Nitro plasma & crisp short blue-orange backfire pops
      const flicker = 0.86 + Math.sin(timeSec * 62) * 0.2;
      const showFlame = nitroActive || backfireActive;
      for (let i = 0; i < exhaustFlames.length; i++) {
        const f = exhaustFlames[i];
        const c = exhaustCoreFlames[i];
        f.visible = showFlame;
        c.visible = showFlame;
        if (showFlame) {
          const mat = f.material as THREE.MeshBasicMaterial;
          if (nitroActive) {
            mat.color.setHex(0x0ea5e9);
            f.scale.set(1.0, 1.0, 1.05 * flicker);
            c.scale.set(0.95, 0.95, 0.95 * flicker);
          } else {
            mat.color.setHex(0xf97316);
            f.scale.set(0.65, 0.65, 0.42 * flicker);
            c.scale.set(0.55, 0.55, 0.30 * flicker);
          }
        }
      }
      if (nitroGlowLight) {
        nitroGlowLight.intensity = nitroActive
          ? (isNight ? 18 : 8) * flicker
          : backfireActive
            ? 5 * flicker
            : 0;
        nitroGlowLight.color.setHex(nitroActive ? 0x38bdf8 : 0xf97316);
      }
    },
  };
}
