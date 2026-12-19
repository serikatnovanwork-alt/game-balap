import * as THREE from 'three';
import type { TimeTheme } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughDry: THREE.CanvasTexture;
  asphaltRoughNight: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
  honeycombMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  titaniumMap: THREE.CanvasTexture;
  foliageCardMap: THREE.CanvasTexture;
  kerbMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  gravelBump: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  headlightBeam: THREE.CanvasTexture;
  lightPoolTex: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  guardrailMap: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  sponsorMaps: THREE.CanvasTexture[];
  distanceMaps: Record<150 | 100 | 50, THREE.CanvasTexture>;
  windowGridMap: THREE.CanvasTexture;
  timingTowerMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const aniso = Math.max(1, maxAnisotropy);

  // 1. 1024x1024 Micro-Detail PBR Asphalt (Albedo + Bump + Dry Roughness + Night Damp Roughness)
  const size = 1024;
  const [ac, actx] = makeCanvas(size, size);
  const [ardc, ardctx] = makeCanvas(size, size);
  const [arnc, arnctx] = makeCanvas(size, size);
  const [abc, abctx] = makeCanvas(size, size);

  actx.fillStyle = '#24282f';
  actx.fillRect(0, 0, size, size);

  // Subtle rubber racing groove darkened bands
  const groove = actx.createLinearGradient(0, 0, size, 0);
  groove.addColorStop(0.0, '#2e333c');
  groove.addColorStop(0.14, '#20242b');
  groove.addColorStop(0.28, '#1a1d23');
  groove.addColorStop(0.42, '#252932');
  groove.addColorStop(0.5, '#2a2f38');
  groove.addColorStop(0.58, '#252932');
  groove.addColorStop(0.72, '#1a1d23');
  groove.addColorStop(0.86, '#20242b');
  groove.addColorStop(1.0, '#2e333c');
  actx.fillStyle = groove;
  actx.fillRect(0, 0, size, size);

  // Subtle asphalt repair patches (realistic circuit tarmac variation)
  for (let i = 0; i < 6; i++) {
    const px = 80 + Math.random() * 760;
    const py = Math.random() * 880;
    const pw = 65 + Math.random() * 140;
    const ph = 40 + Math.random() * 120;
    actx.fillStyle = i % 2 === 0 ? 'rgba(18, 20, 26, 0.28)' : 'rgba(56, 61, 70, 0.22)';
    actx.fillRect(px, py, pw, ph);
  }

  // Dry roughness map: genuinely matte grainy asphalt (0.78 - 0.90 -> 199 - 230)
  const rdGrad = ardctx.createLinearGradient(0, 0, size, 0);
  rdGrad.addColorStop(0.0, '#e8e8e8');
  rdGrad.addColorStop(0.28, '#c8c8c8');
  rdGrad.addColorStop(0.5, '#e2e2e2');
  rdGrad.addColorStop(0.72, '#c8c8c8');
  rdGrad.addColorStop(1.0, '#e8e8e8');
  ardctx.fillStyle = rdGrad;
  ardctx.fillRect(0, 0, size, size);

  // Night roughness map: slightly damp/contrasty (0.45 - 0.78 -> 115 - 199) for crisp streetlamp streaks
  const rnGrad = arnctx.createLinearGradient(0, 0, size, 0);
  rnGrad.addColorStop(0.0, '#c8c8c8');
  rnGrad.addColorStop(0.28, '#7a7a7a');
  rnGrad.addColorStop(0.5, '#b8b8b8');
  rnGrad.addColorStop(0.72, '#7a7a7a');
  rnGrad.addColorStop(1.0, '#c8c8c8');
  arnctx.fillStyle = rnGrad;
  arnctx.fillRect(0, 0, size, size);

  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, size, size);

  // Fine mineral aggregate speckles + micro roughness grain
  const aImg = actx.getImageData(0, 0, size, size);
  const rdImg = ardctx.getImageData(0, 0, size, size);
  const rnImg = arnctx.getImageData(0, 0, size, size);
  const bImg = abctx.getImageData(0, 0, size, size);
  const ad = aImg.data;
  const rdd = rdImg.data;
  const rnd = rnImg.data;
  const bd = bImg.data;

  for (let i = 0; i < ad.length; i += 4) {
    const px = (i / 4) % size;
    const py = Math.floor(i / 4 / size);
    const s1 = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
    const n1 = s1 - Math.floor(s1);
    const s2 = Math.sin(px * 0.13 + py * 0.04) * Math.cos(py * 0.09);
    const grain = (n1 - 0.5) * 34 + s2 * 7;

    ad[i] = Math.max(0, Math.min(255, ad[i] + grain));
    ad[i + 1] = Math.max(0, Math.min(255, ad[i + 1] + grain));
    ad[i + 2] = Math.max(0, Math.min(255, ad[i + 2] + grain));

    const rNoiseD = (n1 - 0.5) * 36;
    const rvD = Math.max(186, Math.min(248, rdd[i] + rNoiseD));
    rdd[i] = rdd[i + 1] = rdd[i + 2] = rvD;

    const rNoiseN = (n1 - 0.5) * 56 + Math.sin(py * 0.05 + px * 0.03) * 18;
    const rvN = Math.max(96, Math.min(220, rnd[i] + rNoiseN));
    rnd[i] = rnd[i + 1] = rnd[i + 2] = rvN;

    const bv = Math.max(30, Math.min(242, 128 + (n1 - 0.5) * 150));
    bd[i] = bd[i + 1] = bd[i + 2] = bv;
  }
  actx.putImageData(aImg, 0, 0);
  ardctx.putImageData(rdImg, 0, 0);
  arnctx.putImageData(rnImg, 0, 0);
  abctx.putImageData(bImg, 0, 0);

  // Fine hairline transverse cracks (subtle weathered motorsport realism)
  actx.strokeStyle = 'rgba(10, 12, 16, 0.42)';
  actx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    let cx = 60 + Math.random() * 880;
    let cy = Math.random() * size;
    actx.beginPath();
    actx.moveTo(cx, cy);
    for (let s = 0; s < 7; s++) {
      cx += (Math.random() - 0.5) * 48;
      cy += 10 + Math.random() * 22;
      actx.lineTo(cx, cy);
    }
    actx.stroke();
  }

  // Rubber marbling & longitudinal skid streaks near racing lines
  actx.fillStyle = 'rgba(8, 10, 14, 0.30)';
  for (let i = 0; i < 55; i++) {
    const lineX = i % 2 === 0 ? 200 + Math.random() * 170 : 654 + Math.random() * 170;
    actx.fillRect(lineX, Math.random() * size, 2 + Math.random() * 7, 80 + Math.random() * 260);
  }
  // Outer shoulder rubber marbling specks
  actx.fillStyle = 'rgba(10, 11, 14, 0.38)';
  for (let i = 0; i < 600; i++) {
    const sideX = Math.random() > 0.5 ? 45 + Math.random() * 110 : size - 155 + Math.random() * 110;
    actx.fillRect(sideX, Math.random() * size, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  // Weathered white track edge lines
  actx.fillStyle = '#dde1e7';
  actx.fillRect(22, 0, 19, size);
  actx.fillRect(size - 41, 0, 19, size);
  actx.fillStyle = 'rgba(32, 36, 43, 0.42)';
  for (let i = 0; i < 140; i++) {
    const edgeX = i % 2 === 0 ? 20 + Math.random() * 24 : size - 44 + Math.random() * 24;
    actx.fillRect(edgeX, Math.random() * size, 2 + Math.random() * 5, 4 + Math.random() * 15);
  }

  // Subtle dashed center lane line
  actx.fillStyle = 'rgba(226, 232, 240, 0.30)';
  for (let y = 0; y < size; y += 256) {
    actx.fillRect(size / 2 - 4, y + 40, 8, 98);
  }

  const asphaltMap = configureTexture(ac, true, aniso, 1, 1);
  const asphaltBump = configureTexture(abc, false, aniso, 1, 1);
  const asphaltRoughDry = configureTexture(ardc, false, aniso, 1, 1);
  const asphaltRoughNight = configureTexture(arnc, false, aniso, 1, 1);

  // 2. Procedural 2x2 Twill Carbon Fiber Weave
  const [cfc, cfctx] = makeCanvas(128, 128);
  const [cfbc, cfbctx] = makeCanvas(128, 128);
  cfctx.fillStyle = '#0e1116';
  cfctx.fillRect(0, 0, 128, 128);
  cfbctx.fillStyle = '#505050';
  cfbctx.fillRect(0, 0, 128, 128);
  const cell = 8;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 4;
      const bright = phase === 0 || phase === 1;
      const g = cfctx.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        g.addColorStop(0, '#2e333c');
        g.addColorStop(0.5, '#191d24');
        g.addColorStop(1, '#0d1015');
      } else {
        g.addColorStop(0, '#101318');
        g.addColorStop(0.5, '#222730');
        g.addColorStop(1, '#12161c');
      }
      cfctx.fillStyle = g;
      cfctx.fillRect(x, y, cell, cell);
      cfbctx.fillStyle = bright ? '#c8c8c8' : '#707070';
      cfbctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  const carbonMap = configureTexture(cfc, true, aniso, 3, 3);
  const carbonBump = configureTexture(cfbc, false, aniso, 3, 3);

  // 3. Honeycomb Mesh Intake Grille Texture (front bumper & side vents)
  const [hcc, hcctx] = makeCanvas(256, 128);
  hcctx.fillStyle = '#050608';
  hcctx.fillRect(0, 0, 256, 128);
  hcctx.strokeStyle = '#323844';
  hcctx.lineWidth = 2.4;
  const r = 9;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < 10; row++) {
    for (let col = -1; col < 22; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      hcctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const hx = cx + r * Math.cos(a);
        const hy = cy + r * Math.sin(a);
        if (k === 0) hcctx.moveTo(hx, hy);
        else hcctx.lineTo(hx, hy);
      }
      hcctx.closePath();
      hcctx.stroke();
    }
  }
  const honeycombMap = configureTexture(hcc, true, aniso, 2, 1);

  // 4. Motorsport Tire Tread Texture (for outer tread & shoulder grooves)
  const [ttc, ttctx] = makeCanvas(256, 256);
  ttctx.fillStyle = '#17191d';
  ttctx.fillRect(0, 0, 256, 256);
  // Subtle rubber micro grain
  for (let i = 0; i < 4000; i++) {
    const v = 18 + Math.floor(Math.random() * 18);
    ttctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ttctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Circumferential main rain grooves
  ttctx.fillStyle = '#090a0c';
  for (const gx of [58, 96, 160, 198]) {
    ttctx.fillRect(gx, 0, 9, 256);
  }
  // Angled shoulder sipes
  ttctx.strokeStyle = '#090a0c';
  ttctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 22) {
    ttctx.beginPath();
    ttctx.moveTo(6, y);
    ttctx.lineTo(54, y + 10);
    ttctx.moveTo(250, y);
    ttctx.lineTo(202, y + 10);
    ttctx.stroke();
  }
  // Subtle sidewall brand lettering along edge strips
  ttctx.fillStyle = 'rgba(200, 208, 220, 0.35)';
  ttctx.font = 'bold 11px sans-serif';
  ttctx.textAlign = 'center';
  ttctx.fillText('APEX GT-PRO', 30, 80);
  ttctx.fillText('R20 SLICK', 226, 200);
  const tireTreadMap = configureTexture(ttc, true, aniso, 1, 2);

  // 5. Burnt Titanium Exhaust Tip Texture (silver -> bronze -> cobalt blue rim)
  const [tic, tictx] = makeCanvas(64, 128);
  const tiGrad = tictx.createLinearGradient(0, 0, 0, 128);
  tiGrad.addColorStop(0.0, '#1d4ed8');
  tiGrad.addColorStop(0.18, '#6366f1');
  tiGrad.addColorStop(0.32, '#b48a60');
  tiGrad.addColorStop(0.48, '#cbd5e1');
  tiGrad.addColorStop(1.0, '#94a3b8');
  tictx.fillStyle = tiGrad;
  tictx.fillRect(0, 0, 64, 128);
  const titaniumMap = configureTexture(tic, true, aniso, 1, 1);
  titaniumMap.wrapT = THREE.ClampToEdgeWrapping;

  // 6. Alpha-Tested Organic Tree Foliage Card Texture (branching serrated leaf clusters — ZERO circles!)
  const [flc, flctx] = makeCanvas(256, 256);
  flctx.clearRect(0, 0, 256, 256);
  // Central dark woody branch & twigs
  flctx.strokeStyle = '#2d2318';
  flctx.lineWidth = 5;
  flctx.beginPath();
  flctx.moveTo(128, 250);
  flctx.quadraticCurveTo(124, 165, 130, 42);
  flctx.stroke();
  for (const [bx, by, tx, ty] of [
    [126, 205, 62, 165],
    [128, 198, 198, 158],
    [127, 156, 48, 112],
    [129, 148, 210, 108],
    [128, 102, 74, 58],
    [130, 96, 186, 52],
  ]) {
    flctx.lineWidth = 3;
    flctx.beginPath();
    flctx.moveTo(bx, by);
    flctx.lineTo(tx, ty);
    flctx.stroke();
  }
  // Clustered serrated leaves around branches (varying shades for self-shading depth)
  const leafColors = ['#1f381b', '#274721', '#2f5627', '#3a682e', '#1a2f16'];
  for (let i = 0; i < 340; i++) {
    const t = Math.random();
    const angle = Math.random() * Math.PI * 2;
    const crownW = 28 + Math.sin(t * Math.PI) * 90;
    const lx = 128 + (Math.random() - 0.5) * 2 * crownW;
    const ly = 228 - t * 204 + (Math.random() - 0.5) * 20;
    const lrx = 7 + Math.random() * 11;
    const lry = 3.5 + Math.random() * 5.5;
    flctx.save();
    flctx.translate(lx, ly);
    flctx.rotate(angle);
    // Darker underside leaves toward bottom, brighter toward top crown
    const cIdx = ly > 160 ? (Math.random() > 0.35 ? 4 : 0) : Math.floor(Math.random() * 4);
    flctx.fillStyle = leafColors[cIdx];
    flctx.beginPath();
    flctx.moveTo(-lrx, 0);
    flctx.quadraticCurveTo(0, -lry, lrx, 0);
    flctx.quadraticCurveTo(0, lry, -lrx, 0);
    flctx.fill();
    flctx.restore();
  }
  const foliageCardMap = new THREE.CanvasTexture(flc);
  foliageCardMap.colorSpace = THREE.SRGBColorSpace;
  foliageCardMap.anisotropy = Math.min(8, aniso);

  // 7. Weathered Red-White Rumble Kerb
  const [kc, kctx] = makeCanvas(256, 256);
  for (let y = 0; y < 256; y += 64) {
    kctx.fillStyle = (y / 64) % 2 === 0 ? '#be2323' : '#dfe2e6';
    kctx.fillRect(0, y, 256, 64);
    kctx.fillStyle = 'rgba(0,0,0,0.22)';
    kctx.fillRect(0, y, 256, 5);
    kctx.fillStyle = 'rgba(255,255,255,0.1)';
    kctx.fillRect(0, y + 58, 256, 4);
  }
  kctx.fillStyle = 'rgba(12, 14, 18, 0.38)';
  for (let i = 0; i < 20; i++) {
    kctx.fillRect(Math.random() * 120, Math.random() * 256, 6 + Math.random() * 16, 24 + Math.random() * 64);
  }
  const kerbMap = configureTexture(kc, true, aniso, 1, 1);

  // 8. Coarse Gravel Trap Runoff
  const [grvc, grvctx] = makeCanvas(512, 512);
  const [grvbc, grvbctx] = makeCanvas(512, 512);
  grvctx.fillStyle = '#5e594d';
  grvctx.fillRect(0, 0, 512, 512);
  grvbctx.fillStyle = '#787878';
  grvbctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 20000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const sz = 1 + Math.random() * 2.8;
    const v = 64 + Math.floor(Math.random() * 76);
    grvctx.fillStyle = `rgb(${v + 9}, ${v + 5}, ${v - 5})`;
    grvctx.fillRect(x, y, sz, sz);
    const bv = 50 + Math.floor(Math.random() * 185);
    grvbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    grvbctx.fillRect(x, y, sz, sz);
  }
  const gravelMap = configureTexture(grvc, true, aniso, 1, 1);
  const gravelBump = configureTexture(grvbc, false, aniso, 1, 1);

  // 9. Natural Multi-Tone Grass (green + dry olive + earthy patches)
  const [gc, gctx] = makeCanvas(512, 512);
  gctx.fillStyle = '#2d4022';
  gctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const rad = 30 + Math.random() * 75;
    const gr = gctx.createRadialGradient(gx, gy, 4, gx, gy, rad);
    gr.addColorStop(0, i % 2 === 0 ? 'rgba(92, 82, 46, 0.25)' : 'rgba(28, 46, 18, 0.28)');
    gr.addColorStop(1, 'rgba(45, 64, 34, 0)');
    gctx.fillStyle = gr;
    gctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = Math.random();
    gctx.fillStyle =
      s < 0.35 ? 'rgba(26, 42, 18, 0.5)' : s < 0.72 ? 'rgba(66, 88, 38, 0.38)' : 'rgba(116, 102, 58, 0.28)';
    gctx.fillRect(x, y, 2 + Math.random() * 2.5, 3 + Math.random() * 6);
  }
  const grassMap = configureTexture(gc, true, aniso, 48, 48);
  const [gbc, gbctx] = makeCanvas(256, 256);
  const gbImg = gbctx.createImageData(256, 256);
  for (let i = 0; i < gbImg.data.length; i += 4) {
    const v = 76 + Math.floor(Math.random() * 155);
    gbImg.data[i] = gbImg.data[i + 1] = gbImg.data[i + 2] = v;
    gbImg.data[i + 3] = 255;
  }
  gbctx.putImageData(gbImg, 0, 0);
  const grassBump = configureTexture(gbc, false, aniso, 48, 48);

  // 10. Bark
  const [bkc, bkctx] = makeCanvas(128, 256);
  bkctx.fillStyle = '#36271c';
  bkctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 460; i++) {
    bkctx.fillStyle = Math.random() > 0.5 ? 'rgba(20,12,8,0.55)' : 'rgba(84,62,44,0.38)';
    bkctx.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 4, 18 + Math.random() * 52);
  }
  const barkMap = configureTexture(bkc, true, aniso, 1, 2);

  // 11. Checkered Start/Finish
  const [cc, cctx] = makeCanvas(512, 128);
  const sq = 32;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      cctx.fillStyle = ((x / sq) + (y / sq)) % 2 === 0 ? '#d8dce2' : '#111318';
      cctx.fillRect(x, y, sq, sq);
    }
  }
  const checkeredMap = configureTexture(cc, true, aniso, 1, 1);
  checkeredMap.wrapS = THREE.ClampToEdgeWrapping;
  checkeredMap.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Soft Contact Shadow
  const [sc, sctx] = makeCanvas(256, 256);
  const sgrad = sctx.createRadialGradient(128, 128, 18, 128, 128, 118);
  sgrad.addColorStop(0.0, 'rgba(0,0,0,0.92)');
  sgrad.addColorStop(0.45, 'rgba(0,0,0,0.60)');
  sgrad.addColorStop(0.75, 'rgba(0,0,0,0.22)');
  sgrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(sc);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 13. Subtle Feathered Headlight Ground Projection
  const [hbc, hbctx] = makeCanvas(256, 256);
  const hbGrad = hbctx.createRadialGradient(128, 252, 4, 128, 145, 152);
  hbGrad.addColorStop(0.0, 'rgba(255, 246, 220, 0.85)');
  hbGrad.addColorStop(0.28, 'rgba(255, 238, 198, 0.35)');
  hbGrad.addColorStop(0.62, 'rgba(235, 228, 195, 0.10)');
  hbGrad.addColorStop(1.0, 'rgba(255, 232, 180, 0)');
  hbctx.fillStyle = hbGrad;
  hbctx.beginPath();
  hbctx.moveTo(96, 255);
  hbctx.lineTo(160, 255);
  hbctx.lineTo(246, 4);
  hbctx.lineTo(10, 4);
  hbctx.closePath();
  hbctx.fill();
  const headlightBeam = new THREE.CanvasTexture(hbc);
  headlightBeam.colorSpace = THREE.SRGBColorSpace;

  // 14. Soft Ground Light Pool (for hooded street lamps)
  const [lpc, lpctx] = makeCanvas(256, 256);
  const lpGrad = lpctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  lpGrad.addColorStop(0.0, 'rgba(255, 230, 184, 0.65)');
  lpGrad.addColorStop(0.38, 'rgba(255, 212, 150, 0.24)');
  lpGrad.addColorStop(0.72, 'rgba(255, 192, 120, 0.05)');
  lpGrad.addColorStop(1.0, 'rgba(255, 180, 100, 0)');
  lpctx.fillStyle = lpGrad;
  lpctx.fillRect(0, 0, 256, 256);
  const lightPoolTex = new THREE.CanvasTexture(lpc);
  lightPoolTex.colorSpace = THREE.SRGBColorSpace;

  // 15. Soft Cloud Noise Smoke Sprite (layered organic radial puffs)
  const [pc, pctx] = makeCanvas(128, 128);
  pctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 6; i++) {
    const ox = 64 + (Math.random() - 0.5) * 32;
    const oy = 64 + (Math.random() - 0.5) * 32;
    const rr = 26 + Math.random() * 24;
    const pg = pctx.createRadialGradient(ox, oy, 2, ox, oy, rr);
    pg.addColorStop(0.0, 'rgba(245,246,248,0.42)');
    pg.addColorStop(0.45, 'rgba(225,228,234,0.18)');
    pg.addColorStop(1.0, 'rgba(255,255,255,0)');
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 128, 128);
  }
  const softParticle = new THREE.CanvasTexture(pc);
  softParticle.colorSpace = THREE.SRGBColorSpace;

  // 16. Corrugated W-Beam Metallic Guardrail
  const [grc, grctx] = makeCanvas(512, 128);
  const grGrad = grctx.createLinearGradient(0, 0, 0, 128);
  grGrad.addColorStop(0.0, '#646c78');
  grGrad.addColorStop(0.18, '#cfd4dc');
  grGrad.addColorStop(0.36, '#464e5a');
  grGrad.addColorStop(0.52, '#d8dde5');
  grGrad.addColorStop(0.7, '#343b46');
  grGrad.addColorStop(0.86, '#bfc6d0');
  grGrad.addColorStop(1.0, '#1e242e');
  grctx.fillStyle = grGrad;
  grctx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 64) {
    grctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(215, 52, 52, 0.9)' : 'rgba(230, 234, 240, 0.9)';
    grctx.fillRect(x, 54, 44, 16);
  }
  const guardrailMap = configureTexture(grc, true, aniso, 1, 1);

  // 17. Rear License Plate ("APEX GT")
  const [plc, plctx] = makeCanvas(256, 64);
  plctx.fillStyle = '#0f172a';
  plctx.fillRect(0, 0, 256, 64);
  plctx.strokeStyle = '#cbd5e1';
  plctx.lineWidth = 4;
  plctx.strokeRect(4, 4, 248, 56);
  plctx.fillStyle = '#b91c1c';
  plctx.fillRect(4, 4, 26, 56);
  plctx.fillStyle = '#e2e8f0';
  plctx.font = 'bold 34px sans-serif';
  plctx.textAlign = 'center';
  plctx.textBaseline = 'middle';
  plctx.fillText('APEX GT', 142, 34);
  const plateMap = new THREE.CanvasTexture(plc);
  plateMap.colorSpace = THREE.SRGBColorSpace;

  // 18. 5 Distinct Realistic Motorsport Sponsor Boards
  const sponsorDefs = [
    { bg: '#11161f', accent: '#f59e0b', title: 'APEX TIRE', sub: 'PRO COMPOUND R20' },
    { bg: '#0c2336', accent: '#38bdf8', title: 'VOLT LUBRICANTS', sub: 'SYNTHETIC RACING OIL' },
    { bg: '#18141a', accent: '#e2e8f0', title: 'KRONOS WATCHES', sub: 'OFFICIAL TIMEKEEPER' },
    { bg: '#2f0a0e', accent: '#ef4444', title: 'AEROFLOW CARBON', sub: 'MOTORSPORT COMPOSITES' },
    { bg: '#0f241c', accent: '#34d399', title: 'ZENITH FUEL', sub: 'OCTANE 102 RACING' },
  ];
  const sponsorMaps = sponsorDefs.map((s) => {
    const [bc, bctx] = makeCanvas(512, 128);
    bctx.fillStyle = s.bg;
    bctx.fillRect(0, 0, 512, 128);
    bctx.fillStyle = s.accent;
    bctx.fillRect(0, 0, 14, 128);
    bctx.fillRect(498, 0, 14, 128);
    bctx.fillRect(0, 114, 512, 14);
    bctx.fillStyle = '#f1f5f9';
    bctx.font = 'bold 42px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(s.title, 256, 52);
    bctx.fillStyle = s.accent;
    bctx.font = 'bold 18px sans-serif';
    bctx.fillText(s.sub, 256, 90);
    const tex = new THREE.CanvasTexture(bc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, aniso);
    return tex;
  });

  // 19. Braking Distance Markers
  const distanceMaps = {} as Record<150 | 100 | 50, THREE.CanvasTexture>;
  for (const dist of [150, 100, 50] as const) {
    const [dc, dctx] = makeCanvas(256, 256);
    dctx.fillStyle = '#e5e7eb';
    dctx.fillRect(0, 0, 256, 256);
    dctx.strokeStyle = dist === 50 ? '#b91c1c' : '#0f172a';
    dctx.lineWidth = 18;
    dctx.strokeRect(9, 9, 238, 238);
    dctx.fillStyle = dist === 50 ? '#b91c1c' : '#0f172a';
    dctx.font = 'bold 104px sans-serif';
    dctx.textAlign = 'center';
    dctx.textBaseline = 'middle';
    dctx.fillText(`${dist}`, 128, 118);
    dctx.font = 'bold 34px sans-serif';
    dctx.fillText('METERS', 128, 198);
    const tex = new THREE.CanvasTexture(dc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, aniso);
    distanceMaps[dist] = tex;
  }

  // 20. Race Control Tower Glass Grid
  const [wc, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#090d14';
  wctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const lit = Math.random() > 0.28;
      wctx.fillStyle = lit ? (row === 3 ? '#f3d98c' : '#93c5fd') : '#1c2636';
      wctx.fillRect(col * 42 + 6, row * 62 + 12, 30, 38);
    }
  }
  const windowGridMap = new THREE.CanvasTexture(wc);
  windowGridMap.colorSpace = THREE.SRGBColorSpace;

  // 21. LED Race Timing / Position Leaderboard Tower Texture
  const [ltc, ltctx] = makeCanvas(128, 384);
  ltctx.fillStyle = '#06090f';
  ltctx.fillRect(0, 0, 128, 384);
  ltctx.fillStyle = '#dc2626';
  ltctx.fillRect(0, 0, 128, 42);
  ltctx.fillStyle = '#ffffff';
  ltctx.font = 'bold 20px sans-serif';
  ltctx.textAlign = 'center';
  ltctx.fillText('POS  GAP', 64, 28);
  const rows = [
    { p: '1', c: '#ef4444', g: 'LEADER' },
    { p: '2', c: '#3b82f6', g: '+0.42s' },
    { p: '3', c: '#f59e0b', g: '+1.08s' },
    { p: '4', c: '#10b981', g: '+1.76s' },
    { p: '5', c: '#e5e7eb', g: '+2.34s' },
    { p: '6', c: '#94a3b8', g: '+3.15s' },
  ];
  rows.forEach((row, i) => {
    const ry = 60 + i * 52;
    ltctx.fillStyle = '#111827';
    ltctx.fillRect(8, ry - 18, 112, 42);
    ltctx.fillStyle = row.c;
    ltctx.fillRect(8, ry - 18, 10, 42);
    ltctx.fillStyle = '#f8fafc';
    ltctx.font = 'bold 22px sans-serif';
    ltctx.textAlign = 'left';
    ltctx.fillText(row.p, 26, ry + 10);
    ltctx.fillStyle = '#fbbf24';
    ltctx.font = 'bold 15px sans-serif';
    ltctx.textAlign = 'right';
    ltctx.fillText(row.g, 112, ry + 8);
  });
  const timingTowerMap = new THREE.CanvasTexture(ltc);
  timingTowerMap.colorSpace = THREE.SRGBColorSpace;

  return {
    asphaltMap,
    asphaltBump,
    asphaltRoughDry,
    asphaltRoughNight,
    carbonMap,
    carbonBump,
    honeycombMap,
    tireTreadMap,
    titaniumMap,
    foliageCardMap,
    kerbMap,
    gravelMap,
    gravelBump,
    grassMap,
    grassBump,
    barkMap,
    checkeredMap,
    contactShadow,
    headlightBeam,
    lightPoolTex,
    softParticle,
    guardrailMap,
    plateMap,
    sponsorMaps,
    distanceMaps,
    windowGridMap,
    timingTowerMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltRoughDry.dispose();
      asphaltRoughNight.dispose();
      carbonMap.dispose();
      carbonBump.dispose();
      honeycombMap.dispose();
      tireTreadMap.dispose();
      titaniumMap.dispose();
      foliageCardMap.dispose();
      kerbMap.dispose();
      gravelMap.dispose();
      gravelBump.dispose();
      grassMap.dispose();
      grassBump.dispose();
      barkMap.dispose();
      checkeredMap.dispose();
      contactShadow.dispose();
      headlightBeam.dispose();
      lightPoolTex.dispose();
      softParticle.dispose();
      guardrailMap.dispose();
      plateMap.dispose();
      windowGridMap.dispose();
      timingTowerMap.dispose();
      sponsorMaps.forEach((m) => m.dispose());
      Object.values(distanceMaps).forEach((m) => m.dispose());
    },
  };
}

export function createSkyTexture(theme: TimeTheme): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);

  if (theme === 'sunset') {
    grad.addColorStop(0.0, '#131b35');
    grad.addColorStop(0.24, '#36274e');
    grad.addColorStop(0.44, '#8d434e');
    grad.addColorStop(0.58, '#cb6e4a');
    grad.addColorStop(0.70, '#dfa060');
    grad.addColorStop(0.78, '#e8c48d');
    grad.addColorStop(0.86, '#624744');
    grad.addColorStop(1.0, '#2a2229');
  } else if (theme === 'day') {
    grad.addColorStop(0.0, '#12509c');
    grad.addColorStop(0.32, '#4083cc');
    grad.addColorStop(0.58, '#8ec2eb');
    grad.addColorStop(0.76, '#cfe5f5');
    grad.addColorStop(0.88, '#c2d7e6');
    grad.addColorStop(1.0, '#5a7852');
  } else {
    grad.addColorStop(0.0, '#010308');
    grad.addColorStop(0.34, '#040915');
    grad.addColorStop(0.58, '#091229');
    grad.addColorStop(0.73, '#131f3b');
    grad.addColorStop(0.84, '#151c33');
    grad.addColorStop(1.0, '#04060c');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  if (theme === 'night') {
    // Ultra-subtle dark Milky Way misty band (sharp native-pixel stars rendered via THREE.Points!)
    ctx.save();
    ctx.translate(512, 160);
    ctx.rotate(-0.22);
    const mw = ctx.createLinearGradient(0, -60, 0, 60);
    mw.addColorStop(0, 'rgba(30, 58, 110, 0)');
    mw.addColorStop(0.5, 'rgba(56, 86, 138, 0.12)');
    mw.addColorStop(1, 'rgba(30, 58, 110, 0)');
    ctx.fillStyle = mw;
    ctx.fillRect(-600, -60, 1200, 120);
    ctx.restore();

    // Thin dark horizon cloud wisps
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(10, 16, 30, 0.38)';
      ctx.beginPath();
      ctx.ellipse(Math.random() * 1024, 245 + Math.random() * 90, 95 + Math.random() * 140, 8 + Math.random() * 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp modest moon (won't explode bloom!)
    const mg = ctx.createRadialGradient(745, 115, 5, 745, 115, 42);
    mg.addColorStop(0, 'rgba(240, 246, 255, 0.96)');
    mg.addColorStop(0.24, 'rgba(198, 218, 248, 0.45)');
    mg.addColorStop(0.6, 'rgba(80, 125, 200, 0.10)');
    mg.addColorStop(1, 'rgba(30, 58, 138, 0)');
    ctx.fillStyle = mg;
    ctx.fillRect(695, 65, 100, 100);
  } else {
    // Layered realistic clouds
    for (let i = 0; i < 34; i++) {
      const cx = Math.random() * 1024;
      const cy = 115 + Math.random() * 195;
      const rw = 65 + Math.random() * 155;
      const rh = 6 + Math.random() * 16;
      ctx.fillStyle =
        theme === 'sunset'
          ? `rgba(238, 185, 138, ${0.10 + Math.random() * 0.12})`
          : `rgba(255, 255, 255, ${0.20 + Math.random() * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Restrained natural sun disc glow (no bloom explosion!)
    const sx = 760;
    const sy = theme === 'sunset' ? 326 : 138;
    const sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, theme === 'sunset' ? 96 : 68);
    sg.addColorStop(0, 'rgba(255, 248, 224, 0.92)');
    sg.addColorStop(0.22, theme === 'sunset' ? 'rgba(238, 165, 92, 0.52)' : 'rgba(255, 244, 210, 0.42)');
    sg.addColorStop(0.55, theme === 'sunset' ? 'rgba(218, 108, 48, 0.16)' : 'rgba(186, 230, 253, 0.12)');
    sg.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx - 110, sy - 110, 220, 220);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Balanced procedural PMREM environment map for crisp clearcoat reflections
 * WITHOUT blowing out sunset/daytime paint into harsh white blobs.
 */
export interface EnvMapHandle {
  texture: THREE.Texture;
  dispose: () => void;
}

export function buildProceduralEnvMap(
  renderer: THREE.WebGLRenderer,
  theme: TimeTheme,
  skyTex: THREE.CanvasTexture,
): EnvMapHandle {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(52, 28, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Rich ground bounce plane so lower rocker panels & diffusers pick up subtle tarmac contrast
  const floorGeo = new THREE.CircleGeometry(48, 28);
  floorGeo.rotateX(-Math.PI / 2);
  const floorColor = theme === 'night' ? 0x0a101d : theme === 'sunset' ? 0x2f252a : 0x3b4340;
  const floorMat = new THREE.MeshBasicMaterial({ color: floorColor });
  envScene.add(new THREE.Mesh(floorGeo, floorMat));

  // Subtle horizon bounce ring (creates that crisp dark-to-bright automotive bodyline crease!)
  const horizonGeo = new THREE.CylinderGeometry(44, 44, 7.5, 32, 1, true);
  const horizonColor = theme === 'night' ? 0x162b4d : theme === 'sunset' ? 0xd98a54 : 0xdbeeff;
  const horizonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(horizonColor).multiplyScalar(theme === 'night' ? 0.95 : 1.15),
    side: THREE.BackSide,
  });
  const horizonRing = new THREE.Mesh(horizonGeo, horizonMat);
  horizonRing.position.y = 3.2;
  envScene.add(horizonRing);

  // Sculpted overhead automotive softbox ribbons for sleek curved-panel clearcoat highlights
  const stripColor = theme === 'night' ? 0xbcd8fa : theme === 'sunset' ? 0xf7d4a8 : 0xf8fbff;
  const stripIntensity = theme === 'night' ? 2.5 : theme === 'sunset' ? 1.7 : 1.65;
  const stripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(stripColor).multiplyScalar(stripIntensity),
  });
  const stripGeo = new THREE.PlaneGeometry(16, 1.6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const panel = new THREE.Mesh(stripGeo, stripMat);
    panel.position.set(Math.cos(a) * 26, 13 + (i % 2) * 5, Math.sin(a) * 26);
    panel.lookAt(0, 0, 0);
    envScene.add(panel);
  }

  // Overhead zenith softbox giving hoods & roofs a silky studio sheen
  const zenithGeo = new THREE.PlaneGeometry(24, 9);
  zenithGeo.rotateX(Math.PI / 2);
  const zenithMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(theme === 'night' ? 0x3b66a8 : theme === 'sunset' ? 0xe8b594 : 0xffffff).multiplyScalar(
      theme === 'night' ? 1.15 : 1.35,
    ),
  });
  const zenith = new THREE.Mesh(zenithGeo, zenithMat);
  zenith.position.set(0, 26, 0);
  envScene.add(zenith);

  // Balanced horizon sun/moon key reflection (controlled so bloom never blows out)
  const keyColor = theme === 'night' ? 0x93c5fd : theme === 'sunset' ? 0xf2aa63 : 0xfff7e2;
  const keyGeo = new THREE.SphereGeometry(2.8, 12, 12);
  const keyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(keyColor).multiplyScalar(theme === 'night' ? 2.1 : 2.35),
  });
  const keySun = new THREE.Mesh(keyGeo, keyMat);
  keySun.position.set(theme === 'night' ? -22 : 26, theme === 'sunset' ? 9.5 : 23, -24);
  envScene.add(keySun);

  const prevTarget = renderer.getRenderTarget();
  const rt = pmrem.fromScene(envScene, 0.04);
  renderer.setRenderTarget(prevTarget);

  skyGeo.dispose();
  skyMat.dispose();
  floorGeo.dispose();
  floorMat.dispose();
  horizonGeo.dispose();
  horizonMat.dispose();
  stripGeo.dispose();
  stripMat.dispose();
  zenithGeo.dispose();
  zenithMat.dispose();
  keyGeo.dispose();
  keyMat.dispose();
  pmrem.dispose();

  return {
    texture: rt.texture,
    dispose: () => rt.dispose(),
  };
}
