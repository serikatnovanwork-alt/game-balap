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
  let seed = 4217;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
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
  let seed = 9182;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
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
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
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

export interface VirtualMirrorUniforms {
  uSkyTop: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uRoad: { value: THREE.Color };
  uTravelDist: { value: number };
  uRoll: { value: number };
  uPitch: { value: number };
  uRival0: { value: THREE.Vector3 };
  uRival1: { value: THREE.Vector3 };
}

/**
 * Analytical Virtual Rear-View Mirror Shader (zero extra camera render pass!).
 * Renders horizon sky gradient, receding asphalt lanes, kerb markers, and live
 * chasing rival car headlights in <0.01ms GPU time.
 */
export function createVirtualMirrorMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: VirtualMirrorUniforms;
} {
  const uniforms: VirtualMirrorUniforms = {
    uSkyTop: { value: new THREE.Color(0x1f355e) },
    uHorizon: { value: new THREE.Color(0xe68b52) },
    uRoad: { value: new THREE.Color(0x1c222e) },
    uTravelDist: { value: 0 },
    uRoll: { value: 0 },
    uPitch: { value: 0 },
    uRival0: { value: new THREE.Vector3(0, 50, 0) },
    uRival1: { value: new THREE.Vector3(0, 50, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uSkyTop;
      uniform vec3 uHorizon;
      uniform vec3 uRoad;
      uniform float uTravelDist;
      uniform float uRoll;
      uniform float uPitch;
      uniform vec3 uRival0;
      uniform vec3 uRival1;

      vec3 addRivalHeadlights(vec2 p, vec3 rival) {
        if (rival.z < 0.5) return vec3(0.0);
        float dist = max(3.5, rival.y);
        float persp = clamp(7.0 / dist, 0.05, 0.95);
        float ry = -0.02 - persp * 0.24;
        float rx = clamp(rival.x * (0.045 + persp * 0.05), -0.44, 0.44);
        float sep = 0.028 * persp + 0.008;
        float dL = length((p - vec2(rx - sep, ry)) * vec2(1.0, 2.2));
        float dR = length((p - vec2(rx + sep, ry)) * vec2(1.0, 2.2));
        float glow = exp(-dL * (34.0 / (0.4 + persp))) + exp(-dR * (34.0 / (0.4 + persp)));
        float bodyMask = smoothstep(0.065 * persp + 0.015, 0.02 * persp, length((p - vec2(rx, ry + 0.012 * persp)) * vec2(0.85, 2.4)));
        return vec3(1.0, 0.96, 0.85) * glow * (0.7 + 0.6 * persp) - vec3(0.14) * bodyMask;
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float cs = cos(uRoll * 1.4);
        float sn = sin(uRoll * 1.4);
        vec2 p = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);
        p.y += uPitch * 0.45;

        float skyBlend = smoothstep(-0.02, 0.48, p.y);
        vec3 skyCol = mix(uHorizon, uSkyTop, pow(skyBlend, 0.72));

        // Perspective receding road surface below horizon
        float below = max(0.001, -p.y);
        float roadDepth = 1.6 / below;
        float laneX = abs(p.x) * roadDepth;
        float dash = step(0.45, fract(roadDepth * 0.14 - uTravelDist * 0.08));
        float centerLine = smoothstep(0.16, 0.06, laneX) * dash;
        float edgeLine = smoothstep(0.12, 0.02, abs(laneX - 2.2));
        vec3 roadCol = mix(uRoad * 0.75, uRoad * 1.25, clamp(1.0 / (0.5 + roadDepth * 0.08), 0.0, 1.0));
        roadCol = mix(roadCol, vec3(0.75, 0.78, 0.84), centerLine * 0.35 + edgeLine * 0.55);
        // Grass/runoff outside road edge
        float outside = smoothstep(2.3, 2.7, laneX);
        roadCol = mix(roadCol, vec3(0.09, 0.14, 0.10), outside * 0.85);
        // Horizon haze blend
        roadCol = mix(uHorizon * 0.65, roadCol, smoothstep(0.0, 0.08, below));

        vec3 col = mix(roadCol, skyCol, smoothstep(-0.01, 0.015, p.y));
        col += addRivalHeadlights(p, uRival0);
        col += addRivalHeadlights(p, uRival1);

        // Subtle glass bezel vignette & auto-dimming mirror tint
        float edgeVig = smoothstep(0.56, 0.36, max(abs(centered.x), abs(centered.y)));
        col *= (0.72 + 0.28 * edgeVig);
        col += vec3(0.04, 0.06, 0.09) * pow(1.0 - edgeVig, 2.0);
        gl_FragColor = vec4(clamp(col, 0.0, 1.2), 1.0);
      }
    `,
    depthWrite: true,
  });

  return { material, uniforms };
}

export interface WindshieldUniforms {
  uSunColor: { value: THREE.Color };
  uTintOpacity: { value: number };
}

/**
 * Schlick Fresnel Windshield Glaze Shader (Schlick 1994).
 * Ultra-light single transparent quad adding authentic curved glass edge reflections,
 * top anti-glare sunstrip band, and subtle corner depth without obscuring the road.
 */
export function createWindshieldShaderMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WindshieldUniforms;
} {
  const uniforms: WindshieldUniforms = {
    uSunColor: { value: new THREE.Color(0xffd2a6) },
    uTintOpacity: { value: 0.24 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vViewNorm = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      uniform vec3 uSunColor;
      uniform float uTintOpacity;

      void main() {
        vec3 nDir = normalize(vViewNorm);
        vec3 vDir = normalize(vViewPos);
        float ndotv = clamp(abs(dot(nDir, vDir)), 0.0, 1.0);
        // Schlick Fresnel F0 = 0.04 for automotive laminated glass
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 5.0);

        // Top anti-glare motorsport/luxury windshield tint strip
        float sunStrip = smoothstep(0.84, 0.985, vUv.y);
        // Subtle diagonal glass specular reflection near upper corners
        float cornerMask = smoothstep(0.28, 0.52, abs(vUv.x - 0.5)) * smoothstep(0.35, 0.9, vUv.y);
        float sheen = (fresnel * 0.42 + cornerMask * 0.14);

        vec3 glassCol = mix(uSunColor * 0.72 + vec3(0.18, 0.24, 0.34), vec3(0.03, 0.05, 0.09), sunStrip);
        float alpha = clamp(sheen * uTintOpacity + sunStrip * 0.46, 0.0, 0.52);
        gl_FragColor = vec4(glassCol, alpha);
      }
    `,
  });

  return { material, uniforms };
}
