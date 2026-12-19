import * as THREE from 'three';

export interface CockpitUpdateParams {
  x: number;
  z: number;
  yaw: number;
  steerAngle: number;
  bodyRoll: number;
  bodyPitch: number;
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: string;
  nitro: number;
  nitroActive: boolean;
  timeSec: number;
}

export interface CockpitRig {
  root: THREE.Group;
  setCarStyle: (colorHex: string, accentHex: string, carTitle: string) => void;
  update: (params: CockpitUpdateParams) => void;
  dispose: () => void;
}

function createCarbonDashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = (x + y) % 16 === 0 ? '#1e2432' : '#10141c';
      ctx.fillRect(x, y, 4, 4);
      ctx.fillStyle = (x + y) % 16 === 0 ? '#181d29' : '#141924';
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-detail 3D first-person supercar interior & driver POV rig.
 * Positioned in world space synced to the player car so it receives real sunlight,
 * sunset reflections, night streetlights, and natural 3D G-force parallax!
 */
export function createCockpitRig(): CockpitRig {
  const root = new THREE.Group();
  root.name = 'PlayerCockpitRig';
  root.visible = false;

  const carbonTex = createCarbonDashTexture();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: 0xd92626,
    metalness: 0.62,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.35,
    roughness: 0.4,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.28,
  });

  const alcantaraMat = new THREE.MeshStandardMaterial({
    color: 0x131720,
    roughness: 0.92,
    metalness: 0.06,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.55,
  });

  const gunmetalSpokeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    roughness: 0.25,
    metalness: 0.9,
  });

  const paddleMat = new THREE.MeshStandardMaterial({
    color: 0x8b97ab,
    roughness: 0.22,
    metalness: 0.92,
  });

  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1a2638,
    roughness: 0.06,
    metalness: 0.94,
    envMapIntensity: 1.45,
  });

  // 1. Seamless Sculpted Supercar Bonnet (single smooth painted hood with integrated fender arches!)
  const hoodGeo = new THREE.PlaneGeometry(1.74, 1.46, 26, 14);
  hoodGeo.rotateX(-Math.PI / 2);
  const posAttr = hoodGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i); // -0.87 .. +0.87
    const pz = posAttr.getZ(i); // -0.73 (front) .. +0.73 (base of windshield)
    const nx = Math.abs(px) / 0.87; // 0 center .. 1 outer edge
    const nz = (pz + 0.73) / 1.46; // 0 front nose .. 1 cowl
    // Forward downward slope from windshield cowl toward nose
    const slope = -0.11 * (1 - nz);
    // Subtle center hood crown + muscular sculpted wheel-arch haunches around nx ~ 0.76
    const centerCrown = Math.max(0, 1 - nx * nx * 2.4) * 0.022;
    const fenderHaunch = Math.exp(-Math.pow((nx - 0.78) / 0.19, 2)) * 0.068 * (0.45 + 0.55 * Math.sin(nz * Math.PI * 0.88));
    const outerRollOff = nx > 0.88 ? -Math.pow((nx - 0.88) / 0.12, 2) * 0.05 : 0;
    posAttr.setY(i, slope + centerCrown + fenderHaunch + outerRollOff);
  }
  hoodGeo.computeVertexNormals();
  const hoodMain = new THREE.Mesh(hoodGeo, paintMat);
  hoodMain.position.set(0, 0.775, -1.78);
  root.add(hoodMain);

  // Flush carbon aero extraction vent recessed into the bonnet centerline
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.28), carbonMat);
  hoodVent.position.set(0, 0.772, -1.68);
  hoodVent.rotation.x = 0.075;
  root.add(hoodVent);

  for (const side of [-1, 1] as const) {
    // Sleek sculpted aerodynamic side mirror (rounded aerodynamic pod)
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.17, 10), carbonMat);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.set(side * 0.95, 0.885, -0.95);
    root.add(stalk);

    const mirrorPodGeo = new THREE.SphereGeometry(0.088, 16, 12);
    mirrorPodGeo.scale(1.36, 0.58, 0.82);
    const mirrorCap = new THREE.Mesh(mirrorPodGeo, paintMat);
    mirrorCap.position.set(side * 1.055, 0.905, -0.94);
    mirrorCap.rotation.y = side * 0.18;
    root.add(mirrorCap);

    const mirrorFace = new THREE.Mesh(new THREE.CircleGeometry(0.065, 16), mirrorGlassMat);
    mirrorFace.scale.set(1.42, 0.62, 1);
    mirrorFace.position.set(side * 1.045, 0.905, -0.866);
    mirrorFace.rotation.y = side * 0.18;
    root.add(mirrorFace);
  }

  // 2. Sculpted Alcantara + Carbon Dashboard & Integrated Center Console
  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.13, 0.56), alcantaraMat);
  dashUpper.position.set(0, 0.745, -0.96);
  dashUpper.rotation.x = 0.08;
  root.add(dashUpper);

  const dashTrimLine = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.01, 0.016), accentMat);
  dashTrimLine.position.set(0, 0.785, -0.685);
  root.add(dashTrimLine);

  const dashLower = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.34, 0.46), carbonMat);
  dashLower.position.set(0, 0.52, -0.85);
  root.add(dashLower);

  // Driver instrument binnacle anti-glare visor arching OVER the top of the digital cluster
  const driverX = -0.34;
  const binnacleVisorMat = new THREE.MeshStandardMaterial({
    color: 0x11151e,
    roughness: 0.9,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const binnacleHoodGeo = new THREE.CylinderGeometry(
    0.245,
    0.255,
    0.24,
    24,
    1,
    true,
    Math.PI * 0.56,
    Math.PI * 0.88,
  );
  binnacleHoodGeo.rotateX(Math.PI / 2);
  binnacleHoodGeo.scale(1.02, 0.44, 1.0);
  const binnacleHood = new THREE.Mesh(binnacleHoodGeo, binnacleVisorMat);
  binnacleHood.position.set(driverX, 0.875, -0.775);
  root.add(binnacleHood);

  // Side cheeks enclosing the digital cluster cleanly
  for (const s of [-1, 1] as const) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.15, 0.18), alcantaraMat);
    cheek.position.set(driverX + s * 0.23, 0.875, -0.78);
    root.add(cheek);
  }

  // Low-profile integrated carbon center telemetry console
  const centerBezel = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.125, 0.03), carbonMat);
  centerBezel.position.set(0.18, 0.765, -0.755);
  centerBezel.rotation.y = -0.22;
  centerBezel.rotation.x = -0.2;
  root.add(centerBezel);

  const centerGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.245, 0.09),
    new THREE.MeshStandardMaterial({
      color: 0x09101d,
      emissive: 0x0284c7,
      emissiveIntensity: 0.14,
      roughness: 0.15,
    }),
  );
  centerGlass.position.set(0.175, 0.767, -0.738);
  centerGlass.rotation.y = -0.22;
  centerGlass.rotation.x = -0.2;
  root.add(centerGlass);

  // 3. Crisp High-Contrast Digital Instrument Cluster (100% unobstructed under binnacle visor!)
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 192;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  dashTex.anisotropy = 4;

  const clusterMat = new THREE.MeshBasicMaterial({ map: dashTex });
  const clusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.41, 0.152), clusterMat);
  clusterPlane.position.set(driverX, 0.885, -0.76);
  clusterPlane.rotation.x = -0.1;
  root.add(clusterPlane);

  // 4. Slender A-Pillars, Windshield Header & Rear-View Mirror (wide panoramic view!)
  for (const side of [-1, 1] as const) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.76, 0.07), alcantaraMat);
    pillar.position.set(side * 0.91, 1.13, -0.72);
    pillar.rotation.x = 0.74;
    pillar.rotation.z = side * 0.13;
    root.add(pillar);

    const doorTop = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, 1.12), alcantaraMat);
    doorTop.position.set(side * 0.95, 0.77, -0.45);
    root.add(doorTop);
  }

  const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 0.22), alcantaraMat);
  roofHeader.position.set(0, 1.43, -0.44);
  root.add(roofHeader);

  // Compact Rear-View Mirror at top center
  const rvmStem = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.1, 0.018), carbonMat);
  rvmStem.position.set(0, 1.36, -0.58);
  root.add(rvmStem);

  const rvmHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.028), carbonMat);
  rvmHousing.position.set(0, 1.305, -0.59);
  root.add(rvmHousing);

  const rvmGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.048), mirrorGlassMat);
  rvmGlass.position.set(0, 1.305, -0.574);
  root.add(rvmGlass);

  // 5. Sleek Motorsport Steering Wheel (framed cleanly below the digital cluster!)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(driverX, 0.725, -0.495);
  wheelPivot.rotation.x = -0.22;
  root.add(wheelPivot);

  const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.26, 12), carbonMat);
  colShaft.rotation.x = Math.PI / 2;
  colShaft.position.set(0, 0, -0.14);
  wheelPivot.add(colShaft);

  const rimRadius = 0.148;
  const rimTube = 0.015;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, rimTube, 14, 42), alcantaraMat);
  wheelPivot.add(wheelRim);

  // 12-o'clock Motorsport Centering Stripe
  const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.032, 0.034), accentMat);
  topMarker.position.set(0, rimRadius, 0);
  wheelPivot.add(topMarker);

  // Sculpted Carbon Hub + Emblem + Sleek Gunmetal Spokes
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.026, 20), carbonMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(hub);

  const hubEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.03, 16), accentMat);
  hubEmblem.rotation.x = Math.PI / 2;
  wheelPivot.add(hubEmblem);

  const spokeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.021, 0.012), gunmetalSpokeMat);
  spokeLeft.position.set(-0.084, -0.008, -0.003);
  spokeLeft.rotation.z = 0.1;
  wheelPivot.add(spokeLeft);

  const spokeRight = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.021, 0.012), gunmetalSpokeMat);
  spokeRight.position.set(0.084, -0.008, -0.003);
  spokeRight.rotation.z = -0.1;
  wheelPivot.add(spokeRight);

  const spokeBottom = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.112, 0.012), gunmetalSpokeMat);
  spokeBottom.position.set(0, -0.084, -0.003);
  wheelPivot.add(spokeBottom);

  // Slim Metallic Paddle Shifters tucked cleanly behind spokes
  for (const s of [-1, 1] as const) {
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.006), paddleMat);
    paddle.position.set(s * 0.088, 0.016, -0.024);
    wheelPivot.add(paddle);
  }

  // 7 Glowing RGB LED Shift Lights mounted along upper rim
  const shiftLedMats: THREE.MeshBasicMaterial[] = [];
  const ledColors = [0x22c55e, 0x22c55e, 0x84cc16, 0xfacc15, 0xf97316, 0xef4444, 0xef4444];
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1e2430 });
    shiftLedMats.push(mat);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.007, 0.01), mat);
    const angle = (i - 3) * 0.13;
    led.position.set(Math.sin(angle) * 0.128, Math.cos(angle) * 0.128, 0.013);
    led.rotation.z = -angle;
    wheelPivot.add(led);
  }

  let carTitleText = 'APEX HORIZON';
  let lastDashDrawMs = 0;

  const drawCluster = (p: CockpitUpdateParams) => {
    const w = dashCanvas.width;
    const h = dashCanvas.height;
    dashCtx.fillStyle = '#070b14';
    dashCtx.fillRect(0, 0, w, h);

    // Crisp outer telemetry frame
    dashCtx.strokeStyle = 'rgba(255,255,255,0.14)';
    dashCtx.lineWidth = 3;
    dashCtx.strokeRect(4, 4, w - 8, h - 8);

    const rpmNorm = Math.max(0, Math.min(1, p.rpm / Math.max(1, p.maxRpm)));
    const segCount = 24;
    const barX = 22;
    const barW = w - 44;
    const segW = barW / segCount - 4;
    for (let i = 0; i < segCount; i++) {
      const frac = (i + 1) / segCount;
      const lit = rpmNorm >= frac - 0.02;
      if (lit) {
        dashCtx.fillStyle = frac > 0.85 ? '#ef4444' : frac > 0.65 ? '#f59e0b' : '#38bdf8';
      } else {
        dashCtx.fillStyle = '#1b2436';
      }
      const sh = 14 + Math.min(18, i * 0.85);
      dashCtx.fillRect(barX + i * (segW + 4), 48 - sh, segW, sh);
    }

    // Center Gear Box
    dashCtx.fillStyle = '#111a2b';
    dashCtx.fillRect(216, 62, 80, 86);
    dashCtx.strokeStyle = rpmNorm > 0.9 ? '#ef4444' : '#f59e0b';
    dashCtx.lineWidth = 3;
    dashCtx.strokeRect(216, 62, 80, 86);

    dashCtx.fillStyle = '#ffffff';
    dashCtx.font = 'bold 62px Chakra Petch, sans-serif';
    dashCtx.textAlign = 'center';
    dashCtx.textBaseline = 'middle';
    dashCtx.fillText(p.gear, 256, 108);

    // Left: Digital Speed KM/H
    dashCtx.fillStyle = '#f8fafc';
    dashCtx.font = 'bold 54px Chakra Petch, sans-serif';
    dashCtx.textAlign = 'right';
    dashCtx.fillText(String(Math.round(p.speedKmh)), 192, 102);
    dashCtx.fillStyle = '#94a3b8';
    dashCtx.font = 'bold 18px sans-serif';
    dashCtx.fillText('KM/H', 192, 136);

    // Right: Nitro Bar
    dashCtx.textAlign = 'left';
    dashCtx.fillStyle = p.nitroActive ? '#38bdf8' : '#94a3b8';
    dashCtx.font = 'bold 18px sans-serif';
    dashCtx.fillText(p.nitroActive ? 'NITRO ON' : 'NITRO', 320, 82);
    dashCtx.fillStyle = '#1e293b';
    dashCtx.fillRect(320, 98, 168, 20);
    dashCtx.fillStyle = p.nitroActive ? '#38bdf8' : '#0284c7';
    dashCtx.fillRect(320, 98, 168 * Math.max(0, Math.min(1, p.nitro / 100)), 20);
    dashCtx.fillStyle = '#e2e8f0';
    dashCtx.font = 'bold 16px monospace';
    dashCtx.fillText(`${Math.round(p.nitro)}%`, 320, 138);

    // Footer: Active Luxury Car Name
    dashCtx.fillStyle = '#f59e0b';
    dashCtx.font = 'bold 15px sans-serif';
    dashCtx.textAlign = 'center';
    dashCtx.fillText(carTitleText.slice(0, 32).toUpperCase(), 256, 174);

    dashTex.needsUpdate = true;
  };

  return {
    root,
    setCarStyle: (colorHex: string, accentHex: string, carTitle: string) => {
      paintMat.color.set(colorHex);
      accentMat.color.set(accentHex);
      accentMat.emissive.set(accentHex);
      carTitleText = carTitle;
      lastDashDrawMs = 0;
    },
    update: (p: CockpitUpdateParams) => {
      root.position.set(p.x, 0, p.z);
      root.rotation.set(0, p.yaw, 0);
      root.rotateX(p.bodyPitch * 0.55);
      root.rotateZ(-p.bodyRoll * 0.65);

      wheelPivot.rotation.z = p.steerAngle * 2.55;

      const rpmNorm = Math.max(0, Math.min(1, p.rpm / Math.max(1, p.maxRpm)));
      const flash = rpmNorm > 0.93 && Math.floor(p.timeSec * 16) % 2 === 0;
      for (let i = 0; i < shiftLedMats.length; i++) {
        const threshold = 0.55 + (i / shiftLedMats.length) * 0.38;
        if (flash) {
          shiftLedMats[i].color.setHex(0x38bdf8);
        } else if (rpmNorm >= threshold) {
          shiftLedMats[i].color.setHex(ledColors[i]);
        } else {
          shiftLedMats[i].color.setHex(0x1b2230);
        }
      }

      const now = performance.now();
      if (now - lastDashDrawMs >= 50) {
        lastDashDrawMs = now;
        drawCluster(p);
      }
    },
    dispose: () => {
      carbonTex.dispose();
      dashTex.dispose();
      root.traverse((obj) => {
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
