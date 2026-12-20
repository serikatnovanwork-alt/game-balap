/**
 * Pendekatan JURNAL GRAFIKA KOMPUTER — Prop sinematik hemat GPU.
 * ==============================================================
 * Properti adegan film (lampu sorot langit, confetti, kilatan kamera media)
 * dibuat dari geometri murah: cone transparan + points. Tanpa tekstur berat,
 * tanpa shadow tambahan — aman untuk performa.
 */

import * as THREE from 'three';

export interface SpotlightRig {
  root: THREE.Group;
  /** Arahkan sinar ke target dunia. */
  aim: (x: number, y: number, z: number) => void;
  setOn: (on: boolean) => void;
  dispose: () => void;
}

/** Dua lampu sorot menyapu langit (silang) — ikonik untuk adegan malam balapan. */
export function buildSpotlightRig(): SpotlightRig {
  const root = new THREE.Group();
  root.name = 'StorySpotlightRig';
  const beams: THREE.Mesh[] = [];
  const mat = new THREE.MeshBasicMaterial({
    color: 0xbfd8ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const geo = new THREE.ConeGeometry(2.6, 60, 12, 1, true);
  geo.translate(0, -30, 0); // puncak cone di origin, memanjang ke bawah

  for (let i = 0; i < 2; i++) {
    const beam = new THREE.Mesh(geo, mat);
    beam.position.set(i === 0 ? -34 : 34, 2, i === 0 ? -12 : 12);
    beam.rotation.z = i === 0 ? 0.22 : -0.22;
    beams.push(beam);
    root.add(beam);
  }

  return {
    root,
    aim: (x, y, z) => {
      // Orientasikan kedua beam menuju target (sumbu -Y konus = arah sinar)
      for (const beam of beams) {
        const dir = new THREE.Vector3(x - beam.position.x, y - beam.position.y, z - beam.position.z);
        if (dir.lengthSq() < 1e-6) continue;
        dir.normalize();
        // rotasi yang memetakan (0,-1,0) ke dir
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      }
    },
    setOn: (on) => {
      root.visible = on;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface ConfettiField {
  root: THREE.Points;
  update: (dt: number) => void;
  dispose: () => void;
}

/** Confetti jatuh pelan (points + animasi CPU ringan, maks 400 partikel). */
export function buildConfettiField(count = 300, center = new THREE.Vector3(135, 24, 252)): ConfettiField {
  const n = Math.max(0, Math.min(400, Math.floor(count)));
  const positions = new Float32Array(n * 3);
  const speeds = new Float32Array(n);
  const phases = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    positions[i * 3 + 0] = center.x + (Math.random() - 0.5) * 60;
    positions[i * 3 + 1] = center.y + Math.random() * 26;
    positions[i * 3 + 2] = center.z + (Math.random() - 0.5) * 60;
    speeds[i] = 1.2 + Math.random() * 2.2;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffc46b,
    size: 0.42,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const root = new THREE.Points(geo, mat);
  root.name = 'StoryConfetti';
  let t = 0;
  return {
    root,
    update: (dt: number) => {
      t += dt;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < n; i++) {
        arr[i * 3 + 1] -= speeds[i] * dt;
        arr[i * 3 + 0] += Math.sin(t * 1.3 + phases[i]) * dt * 1.4;
        if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = center.y + 22 + Math.random() * 8;
      }
      pos.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface FlashField {
  root: THREE.Points;
  update: (dt: number) => void;
  dispose: () => void;
}

/** Kilatan kamera media di sekitar grid (points berkelip). */
export function buildFlashField(count = 26, center = new THREE.Vector3(135, 2.4, 252)): FlashField {
  const n = Math.max(0, Math.min(80, Math.floor(count)));
  const positions = new Float32Array(n * 3);
  const phases = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 18;
    positions[i * 3 + 0] = center.x + Math.cos(ang) * r;
    positions[i * 3 + 1] = 1.4 + Math.random() * 3.2;
    positions[i * 3 + 2] = center.z + Math.sin(ang) * r;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.5,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const root = new THREE.Points(geo, mat);
  root.name = 'StoryFlashes';
  let t = 0;
  return {
    root,
    update: (dt: number) => {
      t += dt;
      mat.opacity = 0.22 + 0.7 * Math.max(0, Math.sin(t * 2.4) * Math.sin(t * 0.7 + 1.2));
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
