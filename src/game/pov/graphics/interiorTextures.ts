/**
 * =============================================================================
 *  POV / JURNAL GRAFIKA KOMPUTER — Mikro-surface PBR Prosedural (Canvas Maps)
 * =============================================================================
 *
 *  Teknik yang dipakai (dikutip dari jurnal & buku teks grafika komputer):
 *
 *  • BUMP / NORMAL PERTURBATION
 *    Blinn, J.F., "Simulation of Wrinkled Surfaces", SIGGRAPH 1978 —
 *    tekstur abu-abu (height map) yang memvariasikan normal permukaan
 *    memberi ilusi detail kulit/karbon tanpa menambah poligon.
 *
 *  • MICROFACET REFLECTANCE (PBR)
 *    Cook, R.L. & Torrance, K.E., "A Reflectance Model for Computer
 *    Graphics", ACM TOG 1982; diperhalus oleh Walter et al., "Microfacet
 *    Models for Refraction through Rough Surfaces", EGSR 2007 (GGX) —
 *    semua material MeshStandard/Physical di kabin memakai pasangan
 *    metalness/roughness yang mengikuti model ini.
 *
 *  • PROCEDURAL TEXTURE SYNTHESIS
 *    tanpa aset eksternal: serat karbon, forged carbon, kayu walnut (serat
 *    sinusoidal multi-oktaf), brushed metal (goresan horizontal stokastik),
 *    dan pori kulit dibangkitkan dari LCG + noise — deterministik dan hemat
 *    memori (masing-masing ≤ 128×128 px).
 *
 *  • sRGB DECODE & ANISOTROPIC FILTERING
 *    setiap peta warna ditandai `colorSpace = SRGBColorSpace` (koreksi gamma
 *    sesuai standar rendering linear) dan `anisotropy = 4` untuk mempertajam
 *    permukaan miring (dasbor) saat kamera bergerak cepat.
 */

import * as THREE from 'three';

export interface CockpitSharedTextures {
  carbonAlbedo: THREE.CanvasTexture;
  forgedCarbonAlbedo: THREE.CanvasTexture;
  walnutAlbedo: THREE.CanvasTexture;
  brushedMetalAlbedo: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  windowNetAlpha: THREE.CanvasTexture;
  dispose: () => void;
}

/** LCG kecil deterministik (Park-Miller) untuk sintesis tekstur prosedural. */
function makeRand(seed0: number): () => number {
  let seed = seed0;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function makeCarbonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = diag ? '#222938' : '#10141c';
      ctx.fillRect(x, y, 4, 4);
      ctx.fillStyle = diag ? '#1a202d' : '#161c28';
      ctx.fillRect(x + 4, y + 4, 4, 4);
      ctx.fillStyle = diag ? '#12161f' : '#202634';
      ctx.fillRect(x + 4, y, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeForgedCarbonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#13161d';
  ctx.fillRect(0, 0, 128, 128);
  const rand = makeRand(4217);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const w = 6 + rand() * 18;
    const h = 3 + rand() * 8;
    const ang = rand() * Math.PI;
    const v = Math.floor(18 + rand() * 34);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 8})`;
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeWalnutTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(256, 128);
  const d = img.data;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const nx = x / 256;
      const ny = y / 128;
      // Multi-octave burl walnut swirl math
      const swirl =
        Math.sin(nx * 14 + Math.sin(ny * 10 + nx * 6) * 1.9) * 0.5 +
        Math.cos(ny * 22 - Math.sin(nx * 18) * 1.4) * 0.35 +
        Math.sin((nx + ny) * 34) * 0.15;
      const ring = 0.5 + 0.5 * Math.sin((ny * 18 + swirl * 2.4) * Math.PI);
      const r = Math.floor(48 + ring * 66);
      const g = Math.floor(24 + ring * 34);
      const b = Math.floor(12 + ring * 16);
      const idx = (y * 256 + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBrushedMetalTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9ea8b8';
  ctx.fillRect(0, 0, 128, 128);
  const rand = makeRand(9182);
  for (let y = 0; y < 128; y++) {
    const shade = Math.floor(136 + rand() * 44);
    ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLeatherBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c7c7c';
  ctx.fillRect(0, 0, 128, 128);
  const rand = makeRand(1337);
  for (let i = 0; i < 650; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const rad = 1.1 + rand() * 2.1;
    const v = Math.floor(96 + rand() * 72);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 10);
  tex.anisotropy = 4;
  return tex;
}

function makeWindowNetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#11161f';
  ctx.lineWidth = 7;
  for (let i = 16; i < 128; i += 28) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  // Red motorsport top strap
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 128, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCockpitSharedTextures(): CockpitSharedTextures {
  const carbonAlbedo = makeCarbonTexture();
  const forgedCarbonAlbedo = makeForgedCarbonTexture();
  const walnutAlbedo = makeWalnutTexture();
  const brushedMetalAlbedo = makeBrushedMetalTexture();
  const leatherBump = makeLeatherBumpTexture();
  const windowNetAlpha = makeWindowNetTexture();

  return {
    carbonAlbedo,
    forgedCarbonAlbedo,
    walnutAlbedo,
    brushedMetalAlbedo,
    leatherBump,
    windowNetAlpha,
    dispose: () => {
      carbonAlbedo.dispose();
      forgedCarbonAlbedo.dispose();
      walnutAlbedo.dispose();
      brushedMetalAlbedo.dispose();
      leatherBump.dispose();
      windowNetAlpha.dispose();
    },
  };
}
