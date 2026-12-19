/**
 * =============================================================================
 *  POV / ARSITEKTUR ENGINE — Perakit Scene-Graph Interior Kabin (Cockpit Rig)
 * =============================================================================
 *
 *  Modul ini menerapkan pola arsitektur engine (Jason Gregory, "Game Engine
 *  Architecture", 3rd ed.):
 *
 *  • SCENE GRAPH SUBTREE — seluruh interior kabin dibangun sebagai satu
 *    THREE.Group bersarang (`PlayerCockpitRig`) yang ikut transform sasis
 *    (posisi, yaw, pitch, roll) — hierarki parent-child khas scene graph.
 *  • DATA-DRIVEN FLYWEIGHT — 100 mobil berbagi 10 arketipe profil
 *    (`cockpitProfiles.ts`): data konfigurasi ringan, geometri dibangun
 *    on-demand saat mobil ganti (rebuild), lalu resource lama di-dispose.
 *  • RESOURCE LIFECYCLE — semua geometry/material yang dibuat dicatat di
 *    `disposeables` dan dibebaskan saat rebuild/dispose (tidak ada leak GPU).
 *  • BATCH-FRIENDLY SHADOW POLICY — interior tidak ikut shadow pass
 *    (castShadow = false): kabin selalu dekat kamera, bayangan self-shadow
 *    tidak terlihat namun menghemat draw call shadow map.
 *
 *  Setir, paddle, LED shift, klaster instrumen, kaca spion virtual, dan
 *  kaca depan Fresnel dirakit di sini dari modul graphics/ + animator/.
 */

import * as THREE from 'three';
import type { LuxuryCarSpec } from '../../carCatalog';
import { renderCockpitCluster } from '../graphics/clusterDisplay';
import {
  createCockpitSharedTextures,
  type CockpitSharedTextures,
} from '../graphics/interiorTextures';
import {
  createVirtualMirrorMaterial,
  type VirtualMirrorUniforms,
} from '../graphics/virtualMirror';
import {
  createWindshieldShaderMaterial,
  type WindshieldUniforms,
} from '../graphics/windshield';
import { computeShiftLedColors } from '../animator/cockpitAnimator';
import {
  createHandGripState,
  DriverHandsAnimator,
  type HandGripState,
} from '../animator/handsRig';
import { createDriverHands, type DriverHandsRig } from './driverHands';
import { getCockpitProfile, type CockpitProfile, type SteeringWheelStyle } from '../cockpitProfiles';
import type { TimeTheme } from '../../types';

/** Scratch buffer warna LED shift (dipakai ulang tiap frame, zero-GC). */
const ledColorScratch: number[] = new Array(16).fill(0x1b2230);

export interface MirrorRivalBlip {
  /** Lateral offset relative to player (+right, -left) in meters */
  lateralX: number;
  /** Distance behind player (> 0) in meters */
  distBehind: number;
  /** Active flag (0 or 1) */
  active: number;
}

export interface CockpitUpdateParams {
  x: number;
  z: number;
  yaw: number;
  /** Sudut roda fisika mentah (rad) — untuk roda depan terbuka F1 */
  steerAngle: number;
  /** Sudut visual setir final yang sudah dianimasikan (rad) */
  wheelAngleRad: number;
  wheelSpin: number;
  wheelVibrationRad: number;
  rightPaddlePull: number;
  leftPaddlePull: number;
  cabinBuzzY: number;
  bodyRoll: number;
  bodyPitch: number;
  speedKmh: number;
  travelDist: number;
  rpm: number;
  maxRpm: number;
  gear: string;
  nitro: number;
  nitroActive: boolean;
  timeSec: number;
  rival0: MirrorRivalBlip;
  rival1: MirrorRivalBlip;
}

export interface CockpitRig {
  root: THREE.Group;
  getProfile: () => CockpitProfile;
  setCarSpec: (spec: LuxuryCarSpec, colorHex: string, accentHex: string) => void;
  setTheme: (theme: TimeTheme) => void;
  update: (params: CockpitUpdateParams) => void;
  dispose: () => void;
}

interface BuiltInteriorHandles {
  group: THREE.Group;
  wheelPivot: THREE.Group;
  rightPaddle: THREE.Object3D | null;
  leftPaddle: THREE.Object3D | null;
  shiftLedMats: THREE.MeshBasicMaterial[];
  f1FrontSteerPivots: THREE.Group[];
  f1FrontWheelSpinMeshes: THREE.Object3D[];
  driverHands: DriverHandsRig;
  disposeables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
  };
}

function buildSteeringWheel(
  style: SteeringWheelStyle,
  profile: CockpitProfile,
  materials: {
    leatherMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    metalMat: THREE.MeshStandardMaterial;
    accentMat: THREE.MeshStandardMaterial;
    clusterMat: THREE.MeshBasicMaterial;
  },
  geoms: THREE.BufferGeometry[],
  mats: THREE.Material[],
): {
  pivot: THREE.Group;
  rightPaddle: THREE.Object3D | null;
  leftPaddle: THREE.Object3D | null;
  shiftLedMats: THREE.MeshBasicMaterial[];
  gripRadius: number;
  gripZ: number;
} {
  const pivot = new THREE.Group();
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const colShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.036, 0.24, 12)),
    materials.trimMat,
  );
  colShaft.rotation.x = Math.PI / 2;
  colShaft.position.set(0, 0, -0.13);
  pivot.add(colShaft);

  const shiftLedMats: THREE.MeshBasicMaterial[] = [];
  // Jari-jari grip tangan pembalap (posisi 9 & 3 o'clock pada rim/handle)
  let gripRadius = 0.15;
  let gripZ = 0.006;

  let rightPaddle: THREE.Object3D | null = null;
  let leftPaddle: THREE.Object3D | null = null;

  if (style === 'f1-yoke' || style === 'gt-butterfly') {
    const isF1 = style === 'f1-yoke';
    const plateW = isF1 ? 0.26 : 0.285;
    const plateH = isF1 ? 0.135 : 0.145;
    gripRadius = plateW * 0.46; // handle grip samping (sama dengan posisi handle)
    gripZ = 0.006;

    // Carbon butterfly center chassis plate
    const plate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(plateW * 0.78, plateH * 0.84, 0.022)),
      materials.trimMat,
    );
    pivot.add(plate);

    // Top carbon brow & bottom bridge
    const topBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(plateW * 0.92, 0.022, 0.024)),
      materials.trimMat,
    );
    topBar.position.set(0, plateH * 0.44, 0.002);
    pivot.add(topBar);

    const botBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(plateW * 0.84, 0.02, 0.022)),
      materials.trimMat,
    );
    botBar.position.set(0, -plateH * 0.44, 0.002);
    pivot.add(botBar);

    // Ergonomic sculpted Alcantara side grip handles (curved vertical pods)
    for (const s of [-1, 1] as const) {
      const handleGeo = trackGeo(new THREE.CapsuleGeometry(0.017, plateH * 0.68, 6, 12));
      const handle = new THREE.Mesh(handleGeo, materials.leatherMat);
      handle.position.set(s * (plateW * 0.46), 0, 0.004);
      handle.rotation.z = s * 0.08;
      pivot.add(handle);

      // Thumb guard ear
      const thumbWing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.038, 0.026, 0.018)),
        materials.trimMat,
      );
      thumbWing.position.set(s * (plateW * 0.34), 0.036, 0.005);
      pivot.add(thumbWing);
    }

    // Colorful FIA / GT3 rotary dial knobs & push buttons on face
    const knobColors = [0xef4444, 0x22c55e, 0xfacc15, 0x38bdf8, 0xf97316, 0xa855f7];
    const knobPositions: [number, number][] = isF1
      ? [
          [-0.082, 0.022],
          [0.082, 0.022],
          [-0.082, -0.024],
          [0.082, -0.024],
          [-0.038, -0.044],
          [0.038, -0.044],
        ]
      : [
          [-0.088, 0.018],
          [0.088, 0.018],
          [-0.055, -0.038],
          [0.055, -0.038],
          [0, -0.042],
          [0, 0.036],
        ];
    knobPositions.forEach(([kx, ky], idx) => {
      const kMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: knobColors[idx % knobColors.length],
          roughness: 0.35,
          metalness: 0.35,
        }),
      );
      const knob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0095, 0.014, 12)), kMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(kx, ky, 0.015);
      pivot.add(knob);
    });

    // F1 wheel mounts the live OLED telemetry screen directly inside the steering yoke!
    if (isF1) {
      const oledFrame = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.132, 0.054, 0.01)),
        materials.metalMat,
      );
      oledFrame.position.set(0, 0.004, 0.011);
      pivot.add(oledFrame);

      const oledScreen = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.124, 0.046)),
        materials.clusterMat,
      );
      oledScreen.position.set(0, 0.004, 0.017);
      pivot.add(oledScreen);
    } else {
      // GT3 center badge
      const badge = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 16)),
        materials.accentMat,
      );
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0, 0.002, 0.012);
      pivot.add(badge);
    }

    // 9-LED horizontal racing shift bar along top brow
    for (let i = 0; i < 9; i++) {
      const mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1b2230 }));
      shiftLedMats.push(mat);
      const led = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.006, 0.008)), mat);
      led.position.set((i - 4) * 0.018, plateH * 0.44, 0.015);
      pivot.add(led);
    }

    // Carbon Paddle Shifters
    const paddleGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.046, 0.005));
    const rPivot = new THREE.Group();
    rPivot.position.set(0.068, 0.01, -0.02);
    const rMesh = new THREE.Mesh(paddleGeo, materials.metalMat);
    rMesh.position.set(0.022, 0, 0);
    rPivot.add(rMesh);
    pivot.add(rPivot);
    rightPaddle = rPivot;

    const lPivot = new THREE.Group();
    lPivot.position.set(-0.068, 0.01, -0.02);
    const lMesh = new THREE.Mesh(paddleGeo, materials.metalMat);
    lMesh.position.set(-0.022, 0, 0);
    lPivot.add(lMesh);
    pivot.add(lPivot);
    leftPaddle = lPivot;
  } else {
    // Round / Hexagonal / Flat-Bottom / Luxury / SUV / Deep-Dish wheels
    const isClassic = style === 'classic-luxury';
    const isHex = style === 'hex-hypercar';
    const isSuv = style === 'suv-chunky';
    const isDrift = style === 'deep-dish-drift';

    const rimRadius = isClassic ? 0.162 : isSuv ? 0.16 : isHex ? 0.146 : 0.15;
    const rimTube = isClassic ? 0.0125 : isSuv ? 0.019 : isDrift ? 0.0165 : 0.0155;
    const dishDepth = isDrift ? 0.036 : 0.006;
    gripRadius = rimRadius;
    gripZ = dishDepth;

    // Build rim using TorusGeometry sculpted subtly for flat-bottom / hexagonal profile
    const rimGeo = trackGeo(new THREE.TorusGeometry(rimRadius, rimTube, 12, isHex ? 12 : 36));
    if (style === 'flat-bottom-sport' || isSuv || isHex) {
      const pos = rimGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i);
        const x = pos.getX(i);
        // Flatten bottom 20% of rim for authentic D-cut sports/SUV wheel
        if (y < -rimRadius * 0.78) {
          y = -rimRadius * 0.78 + (y + rimRadius * 0.78) * 0.22;
        }
        // Flatten top slightly on hexagonal hypercar wheel so telemetry stays unobstructed
        if (isHex && y > rimRadius * 0.8) {
          y = rimRadius * 0.8 + (y - rimRadius * 0.8) * 0.25;
        }
        pos.setXY(i, x, y);
      }
      rimGeo.computeVertexNormals();
    }

    const wheelRim = new THREE.Mesh(rimGeo, isClassic ? materials.trimMat : materials.leatherMat);
    wheelRim.position.z = dishDepth;
    pivot.add(wheelRim);

    // Classic luxury chrome inner accent ring
    if (isClassic) {
      const innerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rimRadius - 0.016, 0.0035, 8, 36)),
        materials.metalMat,
      );
      innerRing.position.z = dishDepth;
      pivot.add(innerRing);
    }

    // 12-o'clock centering stripe (sport, hypercar, drift, SUV)
    if (!isClassic) {
      const topMarker = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(isDrift ? 0.022 : 0.014, rimTube * 2.1, rimTube * 2.15)),
        materials.accentMat,
      );
      topMarker.position.set(0, isHex ? rimRadius * 0.84 : rimRadius, dishDepth);
      pivot.add(topMarker);
    }

    // Central Airbag Hub + Brand Emblem
    const hubRadius = isSuv ? 0.056 : isClassic ? 0.048 : 0.044;
    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(hubRadius, hubRadius * 1.06, 0.028, 20)),
      isDrift ? materials.accentMat : materials.leatherMat,
    );
    hub.rotation.x = Math.PI / 2;
    pivot.add(hub);

    const emblem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 16)),
      isClassic ? materials.metalMat : materials.accentMat,
    );
    emblem.rotation.x = Math.PI / 2;
    pivot.add(emblem);

    // Spokes
    const spokeW = isClassic ? 0.014 : isSuv ? 0.028 : 0.022;
    const spokeLen = rimRadius - hubRadius + 0.02;
    const spokeMat = isClassic || isDrift ? materials.metalMat : materials.trimMat;

    for (const s of [-1, 1] as const) {
      const spoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spokeLen, spokeW, 0.012)), spokeMat);
      spoke.position.set(s * (hubRadius + spokeLen * 0.42), -0.008, dishDepth * 0.5);
      spoke.rotation.z = s * -0.1;
      spoke.rotation.y = s * (isDrift ? -0.26 : -0.04);
      pivot.add(spoke);
    }

    const botSpoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spokeW * 1.2, spokeLen * 0.92, 0.012)), spokeMat);
    botSpoke.position.set(0, -(hubRadius + spokeLen * 0.36), dishDepth * 0.5);
    botSpoke.rotation.x = isDrift ? -0.26 : -0.04;
    pivot.add(botSpoke);

    // Ferrari/Supercar red start button + drive-mode Manettino dial on lower hub
    if (style === 'flat-bottom-sport' || style === 'hex-hypercar') {
      const startMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      const startBtn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12)), startMat);
      startBtn.rotation.x = Math.PI / 2;
      startBtn.position.set(-0.046, -0.036, 0.015);
      pivot.add(startBtn);

      const modeDial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 12)), materials.accentMat);
      modeDial.rotation.x = Math.PI / 2;
      modeDial.position.set(0.046, -0.036, 0.015);
      pivot.add(modeDial);

      // 7 LED shift lights on top arc of sport/hypercar wheel
      for (let i = 0; i < 7; i++) {
        const mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1b2230 }));
        shiftLedMats.push(mat);
        const led = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.009, 0.006, 0.01)), mat);
        const angle = (i - 3) * 0.13;
        const rad = isHex ? rimRadius * 0.82 : rimRadius - 0.015;
        led.position.set(Math.sin(angle) * rad, Math.cos(angle) * rad, dishDepth + 0.012);
        led.rotation.z = -angle;
        pivot.add(led);
      }
    }

    // Animated Metallic Paddle Shifters behind spokes (all modern paddle cars except classic vintage)
    if (!isDrift) {
      const paddleGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.072, 0.005));
      const rPivot = new THREE.Group();
      rPivot.position.set(0.076, 0.016, -0.022);
      const rMesh = new THREE.Mesh(paddleGeo, materials.metalMat);
      rMesh.position.set(0.014, 0, 0);
      rPivot.add(rMesh);
      pivot.add(rPivot);
      rightPaddle = rPivot;

      const lPivot = new THREE.Group();
      lPivot.position.set(-0.076, 0.016, -0.022);
      const lMesh = new THREE.Mesh(paddleGeo, materials.metalMat);
      lMesh.position.set(-0.014, 0, 0);
      lPivot.add(lMesh);
      pivot.add(lPivot);
      leftPaddle = lPivot;
    }
  }

  void profile;

  return { pivot, rightPaddle, leftPaddle, shiftLedMats, gripRadius, gripZ };
}

function buildArchetypeInterior(
  profile: CockpitProfile,
  colorHex: string,
  accentHex: string,
  sharedTex: CockpitSharedTextures,
  clusterMat: THREE.MeshBasicMaterial,
  mirrorMat: THREE.ShaderMaterial,
  windshieldMat: THREE.ShaderMaterial,
): BuiltInteriorHandles {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Pooled PBR materials tailored to this car's interior luxury finish
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      metalness: 0.62,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.25,
    }),
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.leatherHex),
      roughness: 0.84,
      metalness: 0.06,
      bumpMap: sharedTex.leatherBump,
      bumpScale: 0.008,
    }),
  );

  const dashTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.dashTopHex),
      roughness: 0.9,
      metalness: 0.05,
      bumpMap: sharedTex.leatherBump,
      bumpScale: 0.006,
    }),
  );

  const trimMat = (() => {
    switch (profile.trimMaterial) {
      case 'walnut':
        return trackMat(
          new THREE.MeshPhysicalMaterial({
            map: sharedTex.walnutAlbedo,
            color: 0xffffff,
            roughness: 0.16,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
          }),
        );
      case 'brushed-aluminum':
        return trackMat(
          new THREE.MeshStandardMaterial({
            map: sharedTex.brushedMetalAlbedo,
            color: 0xdbe2ec,
            roughness: 0.28,
            metalness: 0.88,
          }),
        );
      case 'piano-black':
        return trackMat(
          new THREE.MeshPhysicalMaterial({
            color: 0x0d1016,
            roughness: 0.08,
            metalness: 0.2,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
          }),
        );
      case 'forged-carbon':
        return trackMat(
          new THREE.MeshStandardMaterial({
            map: sharedTex.forgedCarbonAlbedo,
            color: 0xffffff,
            roughness: 0.36,
            metalness: 0.48,
          }),
        );
      default:
        return trackMat(
          new THREE.MeshStandardMaterial({
            map: sharedTex.carbonAlbedo,
            color: 0xffffff,
            roughness: 0.34,
            metalness: 0.55,
          }),
        );
    }
  })();

  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.archetype === 'executive' ? 0xe5e7eb : 0x9aa6b8,
      roughness: profile.archetype === 'executive' ? 0.12 : 0.24,
      metalness: 0.94,
    }),
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.stitchHex || accentHex),
      roughness: 0.38,
      metalness: 0.35,
      emissive: new THREE.Color(profile.stitchHex || accentHex),
      emissiveIntensity: 0.28,
    }),
  );

  const f1FrontSteerPivots: THREE.Group[] = [];
  const f1FrontWheelSpinMeshes: THREE.Object3D[] = [];

  // =========================================================================
  // 1. SCULPTED BONNET / NOSECONE (Tailored to each car archetype!)
  // =========================================================================
  if (profile.archetype === 'formula-open') {
    // Tapered Formula-1 Aero Nosecone + Front Wing Endplates
    const noseGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.32, profile.hoodLength, 14, 6));
    noseGeo.rotateX(Math.PI / 2);
    noseGeo.scale(1.0, 0.52, 1.0);
    const nose = new THREE.Mesh(noseGeo, paintMat);
    nose.position.set(0, profile.hoodHeight - 0.06, -1.04 - profile.hoodLength * 0.44);
    nose.rotation.x = 0.095;
    group.add(nose);

    // Racing accent stripe down F1 nose
    const noseStripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.012, profile.hoodLength * 0.85)),
      accentMat,
    );
    noseStripe.position.set(0, profile.hoodHeight + 0.032, -1.04 - profile.hoodLength * 0.42);
    noseStripe.rotation.x = 0.095;
    group.add(noseStripe);

    // Carbon Front Wing visible far ahead
    const frontWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.032, 0.26)), trimMat);
    frontWing.position.set(0, 0.22, -2.72);
    group.add(frontWing);

    // Exposed Carbon Pushrod Suspension Wishbones + Live Turning F1 Slick Tires!
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.78, metalness: 0.08 }));
    const sidewallStripeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })); // Pirelli Soft Red ring

    for (const side of [-1, 1] as const) {
      // Upper & lower carbon wishbones
      for (const wy of [0.46, 0.28]) {
        const armFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.022, 0.055)), trimMat);
        armFront.position.set(side * 0.48, wy, -1.78);
        armFront.rotation.y = side * -0.18;
        group.add(armFront);

        const armRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.022, 0.05)), trimMat);
        armRear.position.set(side * 0.46, wy, -1.48);
        armRear.rotation.y = side * 0.34;
        group.add(armRear);
      }

      // Steerable F1 Front Wheel Assembly
      const steerPivot = new THREE.Group();
      steerPivot.position.set(side * 0.86, 0.36, -1.82);
      group.add(steerPivot);
      f1FrontSteerPivots.push(steerPivot);

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      f1FrontWheelSpinMeshes.push(spinGroup);

      const tireGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 24));
      tireGeo.rotateZ(Math.PI / 2);
      const tireMesh = new THREE.Mesh(tireGeo, tireMat);
      spinGroup.add(tireMesh);

      // Soft compound red sidewall ring + tread marker so rotation is visibly exhilarating!
      const ringGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.012, 8, 24));
      ringGeo.rotateY(Math.PI / 2);
      const innerRing = new THREE.Mesh(ringGeo, sidewallStripeMat);
      innerRing.position.x = -side * 0.172;
      spinGroup.add(innerRing);

      // Subtle tread groove bands so spinning motion reads clearly on the top of the slick tire
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2;
        const mark = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.344, 0.018, 0.022)), trimMat);
        mark.position.set(0, Math.cos(ang) * 0.348, Math.sin(ang) * 0.348);
        mark.rotation.x = ang;
        spinGroup.add(mark);
      }

      // F1 Sidepod mirrors on slender aero stalks
      const stalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.018, 0.045)), trimMat);
      stalk.position.set(side * 0.56, 0.72, -0.78);
      group.add(stalk);

      const mCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.056, 0.075)), paintMat);
      mCap.position.set(side * 0.68, 0.75, -0.76);
      group.add(mCap);

      const mGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.12, 0.044)), mirrorMat);
      mGlass.position.set(side * 0.68, 0.75, -0.721);
      mGlass.rotation.y = side * 0.22;
      group.add(mGlass);
    }

    // Iconic Carbon HALO Safety Structure (slender center pylon + high sweeping CatmullRom side arches)
    const haloPylon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.36, 0.05)), trimMat);
    haloPylon.position.set(0, 0.92, -0.78);
    haloPylon.rotation.x = 0.22;
    group.add(haloPylon);

    for (const side of [-1, 1] as const) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.09, -0.76),
        new THREE.Vector3(side * 0.28, 1.175, -0.62),
        new THREE.Vector3(side * 0.45, 1.195, -0.32),
        new THREE.Vector3(side * 0.47, 1.08, 0.14),
      ]);
      const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 18, 0.022, 10, false));
      const tube = new THREE.Mesh(tubeGeo, trimMat);
      group.add(tube);
    }

    // Sleek sculpted low-profile carbon monocoque coaming so exposed front pushrods & slick tires shine
    for (const side of [-1, 1] as const) {
      const coaming = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.16, 1.15)), paintMat);
      coaming.position.set(side * 0.41, 0.59, -0.45);
      coaming.rotation.z = side * -0.18;
      group.add(coaming);

      const headrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.78)), leatherMat);
      headrest.position.set(side * 0.37, 0.66, -0.32);
      group.add(headrest);
    }
  } else {
    // Sculpted Automotive Bonnet for all closed/open-top road & race archetypes
    const hoodGeo = trackGeo(new THREE.PlaneGeometry(profile.hoodWidth, profile.hoodLength, 24, 12));
    hoodGeo.rotateX(-Math.PI / 2);
    const pos = hoodGeo.attributes.position as THREE.BufferAttribute;
    const halfW = profile.hoodWidth * 0.5;
    const halfL = profile.hoodLength * 0.5;
    const isSuv = profile.archetype === 'super-suv';
    const isExec = profile.archetype === 'executive';

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const nx = Math.abs(px) / halfW; // 0 center .. 1 outer edge
      const nz = (pz + halfL) / profile.hoodLength; // 0 nose .. 1 cowl
      const slope = -profile.hoodSlope * (1 - nz);
      const centerCrown = Math.max(0, 1 - nx * nx * (isSuv ? 1.8 : 2.5)) * (isExec ? 0.035 : 0.024);
      const haunchCenter = profile.archetype === 'widebody' ? 0.84 : 0.78;
      const fenderHaunch =
        Math.exp(-Math.pow((nx - haunchCenter) / 0.17, 2)) *
        profile.fenderPeakHeight *
        (0.42 + 0.58 * Math.sin(nz * Math.PI * 0.88));
      const outerRoll = nx > 0.9 ? -Math.pow((nx - 0.9) / 0.1, 2) * 0.045 : 0;
      pos.setY(i, slope + centerCrown + fenderHaunch + outerRoll);
    }
    hoodGeo.computeVertexNormals();

    const hoodZ = -1.04 - profile.hoodLength * 0.5;
    const hoodMesh = new THREE.Mesh(hoodGeo, paintMat);
    hoodMesh.position.set(0, profile.hoodHeight, hoodZ);
    group.add(hoodMesh);

    // Archetype-specific bonnet signatures!
    if (profile.hasHoodLouvers) {
      const ventW = profile.archetype === 'widebody' ? 0.52 : 0.4;
      const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ventW, 0.012, 0.3)), trimMat);
      vent.position.set(0, profile.hoodHeight - profile.hoodSlope * 0.35 + 0.02, hoodZ + 0.12);
      vent.rotation.x = profile.hoodSlope * 0.65;
      group.add(vent);
    }

    if (profile.hasHoodOrnament) {
      // Gleaming Rolls-Royce / Maybach inspired sculpted chrome prow emblem & centerline strip!
      const chromeStrip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.018, 0.01, profile.hoodLength * 0.88)),
        metalMat,
      );
      chromeStrip.position.set(0, profile.hoodHeight - profile.hoodSlope * 0.42 + 0.042, hoodZ);
      chromeStrip.rotation.x = profile.hoodSlope * 0.5;
      group.add(chromeStrip);

      const ornamentZ = hoodZ - profile.hoodLength * 0.44;
      const ornamentBaseY = profile.hoodHeight - profile.hoodSlope + 0.045;
      const ornamentBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 0.022, 14)), metalMat);
      ornamentBase.position.set(0, ornamentBaseY, ornamentZ);
      group.add(ornamentBase);

      const ornamentBody = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.018, 0.098, 10)), metalMat);
      ornamentBody.position.set(0, ornamentBaseY + 0.056, ornamentZ);
      ornamentBody.rotation.x = -0.16;
      group.add(ornamentBody);

      for (const s of [-1, 1] as const) {
        const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.032, 0.01)), metalMat);
        wing.position.set(s * 0.032, ornamentBaseY + 0.072, ornamentZ + 0.016);
        wing.rotation.z = s * 0.44;
        wing.rotation.y = s * -0.32;
        group.add(wing);
      }
    }

    if (profile.archetype === 'super-suv' && profile.pillarRake < 0.45) {
      // Iconic AMG G63 / Boxy SUV front fender turn-signal indicator pods!
      const amberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.25 }));
      for (const s of [-1, 1] as const) {
        const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.042, 0.11)), trimMat);
        pod.position.set(s * (halfW - 0.14), profile.hoodHeight + 0.028, hoodZ - halfL + 0.28);
        group.add(pod);
        const lens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.026, 0.02)), amberMat);
        lens.position.set(s * (halfW - 0.14), profile.hoodHeight + 0.032, hoodZ - halfL + 0.34);
        group.add(lens);
      }
    }

    // Side Mirrors with live Analytical Virtual Mirror Shader (mounted cleanly outside door pillar)
    const mirrorY = profile.hoodHeight + (isSuv ? 0.16 : 0.12);
    const mirrorX = halfW + 0.21;
    for (const side of [-1, 1] as const) {
      const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.02, 0.16, 10)), trimMat);
      stalk.rotation.z = Math.PI / 2;
      stalk.position.set(side * (halfW + 0.12), mirrorY - 0.015, -0.94);
      group.add(stalk);

      const podGeo = trackGeo(isSuv ? new THREE.BoxGeometry(0.21, 0.135, 0.1) : new THREE.SphereGeometry(0.088, 14, 10));
      if (!isSuv) podGeo.scale(1.36, 0.58, 0.82);
      const mirrorCap = new THREE.Mesh(podGeo, paintMat);
      mirrorCap.position.set(side * mirrorX, mirrorY, -0.93);
      mirrorCap.rotation.y = side * 0.18;
      group.add(mirrorCap);

      const glassGeo = trackGeo(isSuv ? new THREE.PlaneGeometry(0.175, 0.105) : new THREE.CircleGeometry(0.065, 16));
      if (!isSuv) glassGeo.scale(1.4, 0.62, 1);
      const mirrorFace = new THREE.Mesh(glassGeo, mirrorMat);
      mirrorFace.position.set(side * (mirrorX - 0.01), mirrorY, -0.875);
      mirrorFace.rotation.y = side * 0.18;
      group.add(mirrorFace);
    }

    // =========================================================================
    // 2. DASHBOARD, TRIM FASCIA, INSTRUMENT BINNACLE & CENTER CONSOLE
    // =========================================================================
    const dashY = profile.eyeHeight - 0.31;
    const cabinW = profile.hoodWidth + 0.16;

    const dashUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW, 0.13, 0.56)), dashTopMat);
    dashUpper.position.set(0, dashY, -0.96);
    dashUpper.rotation.x = 0.07;
    group.add(dashUpper);

    // Full-width Bespoke Fascia Inlay (Walnut Wood / Brushed Aluminum / Carbon / Piano Black)
    const fasciaBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW - 0.08, 0.105, 0.045)), trimMat);
    fasciaBand.position.set(0, dashY - 0.055, -0.695);
    group.add(fasciaBand);

    // Ambient Cabin Light Piping / Contrast Stitch Line
    const trimLine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW - 0.1, 0.011, 0.016)), accentMat);
    trimLine.position.set(0, dashY + 0.025, -0.68);
    group.add(trimLine);

    const dashLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW, 0.34, 0.46)), leatherMat);
    dashLower.position.set(0, dashY - 0.22, -0.85);
    group.add(dashLower);

    // Driver Instrument Binnacle Hood arching cleanly over the cluster
    const binnacleVisorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(profile.dashTopHex),
        roughness: 0.9,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
    );
    const clusterW = profile.archetype === 'super-suv' ? 0.46 : 0.41;
    const binnacleHoodGeo = trackGeo(
      new THREE.CylinderGeometry(clusterW * 0.6, clusterW * 0.62, 0.24, 22, 1, true, Math.PI * 0.56, Math.PI * 0.88),
    );
    binnacleHoodGeo.rotateX(Math.PI / 2);
    binnacleHoodGeo.scale(1.02, 0.45, 1.0);
    const binnacleHood = new THREE.Mesh(binnacleHoodGeo, binnacleVisorMat);
    binnacleHood.position.set(profile.driverX, dashY + 0.135, -0.775);
    group.add(binnacleHood);

    for (const s of [-1, 1] as const) {
      const cheek = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.15, 0.18)), dashTopMat);
      cheek.position.set(profile.driverX + s * (clusterW * 0.56), dashY + 0.135, -0.78);
      group.add(cheek);
    }

    // Crisp Instrument Cluster Screen
    const clusterPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(clusterW, 0.152)), clusterMat);
    clusterPlane.position.set(profile.driverX, dashY + 0.145, -0.758);
    clusterPlane.rotation.x = -0.1;
    group.add(clusterPlane);

    // Center Console: Luxury Analog Chronometer Clock OR Infotainment Tablet OR Race Switch Panel
    const centerX = profile.driverX === 0 ? 0.34 : 0.2;
    if (profile.hasCenterClock) {
      // 3D Chrome/Gold Bespoke Analog Dashboard Clock cleanly seated on top cowl (never clipping center screen!)
      const clockX = centerX - 0.08;
      const clockY = dashY + 0.115;
      const clockPedestal = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.042, 0.036, 16)), dashTopMat);
      clockPedestal.position.set(clockX, clockY - 0.035, -0.82);
      group.add(clockPedestal);

      const clockHousing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.046, 0.034, 20)), metalMat);
      clockHousing.rotation.x = Math.PI / 2;
      clockHousing.position.set(clockX, clockY, -0.81);
      group.add(clockHousing);

      const clockFaceMat = trackMat(new THREE.MeshBasicMaterial({ color: profile.archetype === 'executive' ? 0xf5efe0 : 0x0f172a }));
      const clockFace = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.034, 20)), clockFaceMat);
      clockFace.position.set(clockX, clockY, -0.791);
      group.add(clockFace);

      const hand1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.024, 0.004)), accentMat);
      hand1.position.set(clockX + 0.005, clockY + 0.007, -0.789);
      hand1.rotation.z = -0.45;
      group.add(hand1);
    }

    if (profile.archetype === 'track-gt' || profile.archetype === 'lmp-prototype') {
      // Motorsport Carbon Center Switch Console + Red Kill Switch
      const swBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.14, 0.04)), trimMat);
      swBox.position.set(centerX + 0.04, dashY + 0.02, -0.73);
      swBox.rotation.y = -0.26;
      group.add(swBox);

      const redBtnMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      const killSw = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12)), redBtnMat);
      killSw.rotation.x = Math.PI / 2;
      killSw.position.set(centerX - 0.02, dashY + 0.045, -0.706);
      group.add(killSw);

      for (let t = 0; t < 4; t++) {
        const toggle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.024, 8)), metalMat);
        toggle.rotation.x = Math.PI * 0.38;
        toggle.position.set(centerX + 0.01 + t * 0.028, dashY + 0.0, -0.706);
        group.add(toggle);
      }
    } else if (profile.archetype === 'super-suv' || profile.archetype === 'executive' || profile.archetype === 'supercar' || profile.archetype === 'hypercar') {
      // Sleek Center Telemetry / Infotainment Display
      const screenW = profile.archetype === 'super-suv' ? 0.34 : 0.27;
      const screenH = profile.archetype === 'super-suv' ? 0.165 : 0.115;
      const bezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(screenW, screenH, 0.028)), trimMat);
      bezel.position.set(centerX + 0.04, dashY + 0.025, -0.745);
      bezel.rotation.y = -0.22;
      bezel.rotation.x = -0.15;
      group.add(bezel);

      const screenGlowMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x09111e,
          emissive: new THREE.Color(profile.dialAccentHex),
          emissiveIntensity: 0.16,
          roughness: 0.12,
        }),
      );
      const glass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(screenW - 0.03, screenH - 0.028)), screenGlowMat);
      glass.position.set(centerX + 0.036, dashY + 0.027, -0.729);
      glass.rotation.y = -0.22;
      glass.rotation.x = -0.15;
      group.add(glass);
    }

    // =========================================================================
    // 3. A-PILLARS, ROOF / OPEN-TOP BAR, ROLL CAGE, WINDOW NET, PILLAR GAUGES
    // =========================================================================
    const pillarH = Math.max(0.28, (profile.roofHeight - dashY) * 1.18);
    const pillarMidY = dashY + (profile.roofHeight - dashY) * 0.54;
    const pillarX = halfW + 0.05;
    const isLowDeflector = profile.openTop && profile.roofHeight < 1.15;

    if (isLowDeflector) {
      // Barchetta / Monza SP2 / Elva ultra-low curved aero wind deflector!
      const lip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW - 0.06, 0.042, 0.04)), paintMat);
      lip.position.set(0, dashY + 0.1, -0.88);
      lip.rotation.x = 0.42;
      group.add(lip);
    } else {
      for (const side of [-1, 1] as const) {
        const pillarThickness = profile.archetype === 'super-suv' ? 0.068 : 0.052;
        const pillar = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(pillarThickness, pillarH, 0.068)),
          profile.openTop ? paintMat : dashTopMat,
        );
        pillar.position.set(side * pillarX, pillarMidY, -0.72);
        pillar.rotation.x = profile.pillarRake;
        pillar.rotation.z = side * (profile.archetype === 'super-suv' ? 0.06 : 0.14);
        group.add(pillar);

        const doorTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.088, 0.12, 1.16)), leatherMat);
        doorTop.position.set(side * (pillarX + 0.04), dashY + 0.03, -0.45);
        group.add(doorTop);
      }

      if (profile.openTop) {
        // Roadster / Targa sleek slim chrome/painted windshield header — OPEN SKY ABOVE!
        const roadsterFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW - 0.04, 0.042, 0.06)), metalMat);
        roadsterFrame.position.set(0, profile.roofHeight, -0.46);
        group.add(roadsterFrame);
      } else {
        // Closed Coupe / Sedan / SUV Roof Header
        const roofHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinW, 0.085, 0.24)), dashTopMat);
        roofHeader.position.set(0, profile.roofHeight, -0.42);
        group.add(roofHeader);
      }
    }

    // Track GT / LMP / Widebody Tubular Roll-Cage Bars
    if (profile.hasRollCage) {
      const cageMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: profile.archetype === 'widebody' ? new THREE.Color(profile.stitchHex) : 0x262d3a,
          roughness: 0.32,
          metalness: 0.78,
        }),
      );
      for (const side of [-1, 1] as const) {
        const cageBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, pillarH * 0.94, 10)), cageMat);
        cageBar.position.set(side * (pillarX - 0.048), pillarMidY - 0.02, -0.66);
        cageBar.rotation.x = profile.pillarRake;
        cageBar.rotation.z = side * 0.13;
        group.add(cageBar);
      }
      const roofCross = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, cabinW - 0.18, 10)), cageMat);
      roofCross.rotation.z = Math.PI / 2;
      roofCross.position.set(0, profile.roofHeight - 0.055, -0.46);
      group.add(roofCross);
    }

    // Track GT Left-Side Safety Window Net
    if (profile.hasWindowNet) {
      const netMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: sharedTex.windowNetAlpha,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const netPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.66, 0.36)), netMat);
      netPlane.position.set(-(pillarX + 0.01), dashY + 0.26, -0.34);
      netPlane.rotation.y = Math.PI / 2;
      group.add(netPlane);
    }

    // Widebody / JDM A-Pillar Triple Auxiliary Boost/Oil/Temp Pod Gauges!
    if (profile.hasPillarGauges) {
      const podFaceMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
        }),
      );
      for (let g = 0; g < 3; g++) {
        const gy = dashY + 0.17 + g * 0.088;
        const gz = -0.78 + g * 0.065;
        const gx = -(pillarX - 0.075) + g * 0.014;
        const podCup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.034, 0.055, 14)), trimMat);
        podCup.rotation.x = Math.PI / 2;
        podCup.rotation.z = -0.32;
        podCup.position.set(gx, gy, gz);
        group.add(podCup);

        const podDial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.025, 14)), podFaceMat);
        podDial.position.set(gx + 0.008, gy, gz + 0.028);
        podDial.rotation.y = 0.34;
        group.add(podDial);
      }
    }

    // Rear-View Mirror with Analytical Virtual Mirror Shader (positioned cleanly in upper-center clear of HUD minimap!)
    if (profile.hasRearViewMirror) {
      const rvmX = profile.driverX * 0.42;
      const rvmY = profile.roofHeight - 0.1;
      const rvmStem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.09, 0.016)), trimMat);
      rvmStem.position.set(rvmX, rvmY + 0.048, -0.58);
      group.add(rvmStem);

      const rvmHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.215, 0.056, 0.026)), trimMat);
      rvmHousing.position.set(rvmX, rvmY, -0.59);
      group.add(rvmHousing);

      const rvmGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.198, 0.044)), mirrorMat);
      rvmGlass.position.set(rvmX, rvmY, -0.576);
      group.add(rvmGlass);
    }

    // Schlick Fresnel Curved Windshield Glaze (Zero Extra Render Passes!)
    if (profile.hasWindshieldGlare) {
      const wsH = Math.max(0.42, (profile.roofHeight - dashY) * 1.16);
      const wsPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(cabinW - 0.06, wsH)), windshieldMat);
      wsPlane.position.set(0, pillarMidY, -0.73);
      wsPlane.rotation.x = profile.pillarRake;
      wsPlane.renderOrder = 2;
      group.add(wsPlane);
    }
  }

  // =========================================================================
  // 4. ARCHETYPE-SPECIFIC STEERING WHEEL (ergonomically framed in lower-third!)
  // =========================================================================
  const wheelBuilt = buildSteeringWheel(
    profile.wheelStyle,
    profile,
    { leatherMat, trimMat, metalMat, accentMat, clusterMat },
    geometries,
    materials,
  );
  const wheelY =
    profile.archetype === 'formula-open'
      ? profile.eyeHeight - 0.175
      : profile.wheelStyle === 'gt-butterfly'
        ? profile.eyeHeight - 0.255
        : profile.eyeHeight - 0.295;
  const wheelZ = profile.archetype === 'formula-open' ? -0.44 : -0.47;
  wheelBuilt.pivot.position.set(profile.driverX, wheelY, wheelZ);
  wheelBuilt.pivot.rotation.x = profile.archetype === 'formula-open' ? -0.14 : -0.2;
  group.add(wheelBuilt.pivot);

  // =========================================================================
  // 5. TANGAN PEMBALAP — sarung tangan + lengan IK yang mencengkeram setir
  //    (trik animator: grip slide + wrist overlap; matematika: two-bone IK)
  // =========================================================================
  const gloveBase = new THREE.Color(profile.leatherHex).multiplyScalar(0.5);
  const driverHands = createDriverHands({
    wheelX: profile.driverX,
    wheelY,
    wheelZ,
    gripRadius: wheelBuilt.gripRadius,
    gripZ: wheelBuilt.gripZ,
    shoulderSpread: profile.archetype === 'formula-open' ? 0.185 : 0.21,
    gloveHex: `#${gloveBase.getHexString()}`,
    sleeveHex: profile.dashTopHex,
    accentHex: profile.stitchHex || accentHex,
  });
  group.add(driverHands.root);

  // Never cast shadows from interior cockpit geometry (saves shadow pass draw calls!)
  group.traverse((obj) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
  });

  return {
    group,
    wheelPivot: wheelBuilt.pivot,
    rightPaddle: wheelBuilt.rightPaddle,
    leftPaddle: wheelBuilt.leftPaddle,
    shiftLedMats: wheelBuilt.shiftLedMats,
    f1FrontSteerPivots,
    f1FrontWheelSpinMeshes,
    driverHands,
    disposeables: { geometries, materials },
  };
}

/**
 * Multi-Archetype 3D First-Person Cockpit Rig for all 100 Luxury Cars.
 * Uses data-driven archetype flyweight switching, procedural micro-surface PBR maps,
 * Schlick Fresnel glass glare, and an analytical zero-pass virtual rear-view mirror.
 */
export function createCockpitRig(initialSpec: LuxuryCarSpec): CockpitRig {
  const root = new THREE.Group();
  root.name = 'PlayerCockpitRig';
  root.visible = false;

  const sharedTex = createCockpitSharedTextures();
  const { material: mirrorMat, uniforms: mirrorUniforms } = createVirtualMirrorMaterial();
  const { material: windshieldMat, uniforms: windshieldUniforms } = createWindshieldShaderMaterial();

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 192;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  dashTex.anisotropy = 4;
  const clusterMat = new THREE.MeshBasicMaterial({ map: dashTex });

  let activeProfile: CockpitProfile = getCockpitProfile(initialSpec);
  let activeTitle = `${initialSpec.brand} ${initialSpec.name}`;
  let activeHandles: BuiltInteriorHandles | null = null;
  let lastDashDrawMs = 0;
  // Animator tangan pembalap (grip slide + wrist overlap) — persist antar rebuild
  const handsAnimator = new DriverHandsAnimator();
  const handGripState: HandGripState = createHandGripState();
  let lastHandsTimeSec = 0;

  const rebuildInterior = (spec: LuxuryCarSpec, colorHex: string, accentHex: string) => {
    if (activeHandles) {
      root.remove(activeHandles.group);
      activeHandles.driverHands.dispose();
      activeHandles.disposeables.geometries.forEach((g) => g.dispose());
      activeHandles.disposeables.materials.forEach((m) => m.dispose());
      activeHandles = null;
      handsAnimator.reset();
    }
    activeProfile = getCockpitProfile(spec);
    activeTitle = `${spec.brand} ${spec.name}`;
    activeHandles = buildArchetypeInterior(
      activeProfile,
      colorHex,
      accentHex,
      sharedTex,
      clusterMat,
      mirrorMat,
      windshieldMat,
    );
    root.add(activeHandles.group);
    lastDashDrawMs = 0;
  };

  rebuildInterior(initialSpec, initialSpec.defaultColorHex, initialSpec.defaultAccentHex);

  const applyMirrorTheme = (theme: TimeTheme, mu: VirtualMirrorUniforms, wu: WindshieldUniforms) => {
    if (theme === 'night') {
      mu.uSkyTop.value.setHex(0x060b18);
      mu.uHorizon.value.setHex(0x162238);
      mu.uRoad.value.setHex(0x12161f);
      wu.uSunColor.value.setHex(0x38bdf8);
      wu.uTintOpacity.value = 0.18;
    } else if (theme === 'day') {
      mu.uSkyTop.value.setHex(0x2d78c9);
      mu.uHorizon.value.setHex(0xb8dbf7);
      mu.uRoad.value.setHex(0x2a313d);
      wu.uSunColor.value.setHex(0xffffff);
      wu.uTintOpacity.value = 0.24;
    } else {
      mu.uSkyTop.value.setHex(0x24345c);
      mu.uHorizon.value.setHex(0xea8b4f);
      mu.uRoad.value.setHex(0x1e222b);
      wu.uSunColor.value.setHex(0xffc994);
      wu.uTintOpacity.value = 0.26;
    }
  };

  applyMirrorTheme('sunset', mirrorUniforms, windshieldUniforms);

  return {
    root,
    getProfile: () => activeProfile,
    setCarSpec: (spec: LuxuryCarSpec, colorHex: string, accentHex: string) => {
      rebuildInterior(spec, colorHex, accentHex);
    },
    setTheme: (theme: TimeTheme) => {
      applyMirrorTheme(theme, mirrorUniforms, windshieldUniforms);
    },
    update: (p: CockpitUpdateParams) => {
      if (!activeHandles) return;

      // Sync cockpit world transform with chassis pitch, roll, and engine harmonic buzz
      root.position.set(p.x, p.cabinBuzzY, p.z);
      root.rotation.set(0, p.yaw, 0);
      root.rotateX(p.bodyPitch * 0.58);
      root.rotateZ(-p.bodyRoll * 0.72);

      // Steering wheel rotation: sudut visual final + force-feedback micro-jitter
      // (wheelAngleRad sudah memuat rasio setir dari pov/animator/cockpitAnimator)
      activeHandles.wheelPivot.rotation.z = p.wheelAngleRad + p.wheelVibrationRad;

      // Tangan pembalap: animator grip (trik animator) + IK lengan (matematika)
      const handsDt = Math.max(0.001, Math.min(0.05, p.timeSec - lastHandsTimeSec));
      lastHandsTimeSec = p.timeSec;
      handsAnimator.step(p.wheelAngleRad, p.wheelVibrationRad, handsDt, p.timeSec, handGripState);
      activeHandles.driverHands.update(activeHandles.wheelPivot, handGripState);

      // Animated Paddle Shifter Pulls (animator follow-through on upshift / downshift!)
      if (activeHandles.rightPaddle) {
        activeHandles.rightPaddle.rotation.y = p.rightPaddlePull * 0.34;
      }
      if (activeHandles.leftPaddle) {
        activeHandles.leftPaddle.rotation.y = -p.leftPaddlePull * 0.34;
      }

      // Exposed Formula-1 front wheel steering & spinning!
      if (activeHandles.f1FrontSteerPivots.length > 0) {
        for (let i = 0; i < activeHandles.f1FrontSteerPivots.length; i++) {
          activeHandles.f1FrontSteerPivots[i].rotation.y = p.steerAngle * 0.78;
          activeHandles.f1FrontWheelSpinMeshes[i].rotation.x = -p.wheelSpin;
        }
      }

      // Update analytical virtual rear-view & side mirrors (zero extra render pass)
      mirrorUniforms.uTravelDist.value = p.travelDist;
      mirrorUniforms.uRoll.value = p.bodyRoll;
      mirrorUniforms.uPitch.value = p.bodyPitch;
      mirrorUniforms.uRival0.value.set(p.rival0.lateralX, p.rival0.distBehind, p.rival0.active);
      mirrorUniforms.uRival1.value.set(p.rival1.lateralX, p.rival1.distBehind, p.rival1.active);

      // Shift LED strip animation (trik animator "anticipation" — lihat pov/animator)
      const rpmNorm = Math.max(0, Math.min(1, p.rpm / Math.max(1, p.maxRpm)));
      const leds = activeHandles.shiftLedMats;
      computeShiftLedColors(rpmNorm, p.timeSec, ledColorScratch);
      for (let i = 0; i < leds.length; i++) {
        leds[i].color.setHex(ledColorScratch[i % ledColorScratch.length]);
      }

      // 20Hz high-contrast CanvasTexture cluster update
      const now = performance.now();
      if (now - lastDashDrawMs >= 50) {
        lastDashDrawMs = now;
        renderCockpitCluster(dashCtx, dashCanvas.width, dashCanvas.height, activeProfile, {
          speedKmh: p.speedKmh,
          rpm: p.rpm,
          maxRpm: p.maxRpm,
          gear: p.gear,
          nitro: p.nitro,
          nitroActive: p.nitroActive,
          timeSec: p.timeSec,
          carTitle: activeTitle,
        });
        dashTex.needsUpdate = true;
      }
    },
    dispose: () => {
      if (activeHandles) {
        root.remove(activeHandles.group);
        activeHandles.disposeables.geometries.forEach((g) => g.dispose());
        activeHandles.disposeables.materials.forEach((m) => m.dispose());
        activeHandles = null;
      }
      sharedTex.dispose();
      dashTex.dispose();
      clusterMat.dispose();
      mirrorMat.dispose();
      windshieldMat.dispose();
    },
  };
}
