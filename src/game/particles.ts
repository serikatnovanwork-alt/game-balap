import * as THREE from 'three';

interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startSize: number;
  endSize: number;
  r: number;
  g: number;
  b: number;
  bounced: boolean;
}

interface SkidItem {
  active: boolean;
  age: number;
  maxAge: number;
}

const MAX_PARTICLES = 260;
const MAX_SKIDS = 280;

/**
 * Zero-GC pooled particle & fading skid-mark manager:
 * - Soft radial cloud-noise drift smoke
 * - Micro physical collision sparks (tiny sharp streaks, gravity + 1 bounce, die in 0.4-0.6s)
 */
export class RaceEffectsPool {
  private scene: THREE.Scene;
  private smokePool: ParticleItem[] = [];
  private smokeMesh: THREE.InstancedMesh;
  private smokeCursor = 0;

  private sparkPool: ParticleItem[] = [];
  private sparkMesh: THREE.InstancedMesh;
  private sparkCursor = 0;

  private skidPool: SkidItem[] = [];
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;

  private dummy = new THREE.Object3D();
  private colorScratch = new THREE.Color();

  constructor(scene: THREE.Scene, softParticleTex: THREE.CanvasTexture) {
    this.scene = scene;

    // 1. Soft Radial Cloud-Noise Tire Smoke & Off-Track Dust
    const smokeGeo = new THREE.SphereGeometry(0.45, 7, 7);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      map: softParticleTex,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_PARTICLES);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.smokePool.push({
        active: false, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0,
        age: 0, maxAge: 1, startSize: 0.3, endSize: 1.5, r: 1, g: 1, b: 1, bounced: false,
      });
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeMesh.setColorAt(i, this.colorScratch.setRGB(1, 1, 1));
    }
    scene.add(this.smokeMesh);

    // 2. Micro Sharp Collision Sparks (NOT oversized floating capsules!)
    const sparkGeo = new THREE.BoxGeometry(0.026, 0.026, 0.24);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, 140);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 140; i++) {
      this.sparkPool.push({
        active: false, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0,
        age: 0, maxAge: 0.45, startSize: 1, endSize: 0.2, r: 1.45, g: 0.95, b: 0.35, bounced: false,
      });
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.colorScratch.setRGB(1.45, 0.95, 0.35));
    }
    scene.add(this.sparkMesh);

    // 3. Fading Tire Skid Marks
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.05);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x07080a,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidPool.push({ active: false, age: 0, maxAge: 16 });
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    scene.add(this.skidMesh);
  }

  public spawnSmoke(x: number, y: number, z: number, isDust: boolean): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_PARTICLES;

    p.active = true;
    p.x = x + (Math.random() - 0.5) * 0.34;
    p.y = y + 0.14;
    p.z = z + (Math.random() - 0.5) * 0.34;
    p.vx = (Math.random() - 0.5) * 1.4;
    p.vy = 0.55 + Math.random() * 0.85;
    p.vz = (Math.random() - 0.5) * 1.4;
    p.age = 0;
    p.maxAge = isDust ? 0.65 + Math.random() * 0.35 : 0.9 + Math.random() * 0.45;
    p.startSize = isDust ? 0.52 : 0.62;
    p.endSize = isDust ? 2.6 : 3.4;
    p.bounced = false;
    if (isDust) {
      p.r = 0.58; p.g = 0.48; p.b = 0.34;
    } else {
      const shade = 0.82 + Math.random() * 0.12;
      p.r = shade; p.g = shade; p.b = shade;
    }
  }

  public spawnSparks(x: number, z: number, count: number): void {
    const actualCount = Math.min(18, count);
    for (let i = 0; i < actualCount; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
      const angle = Math.random() * Math.PI * 2;
      const spd = 6.5 + Math.random() * 11;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.18;
      p.y = 0.42 + Math.random() * 0.18;
      p.z = z + (Math.random() - 0.5) * 0.18;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.6 + Math.random() * 4.2;
      p.vz = Math.sin(angle) * spd;
      p.age = 0;
      p.maxAge = 0.36 + Math.random() * 0.24; // dies cleanly in 0.36-0.60s
      p.startSize = 1.0;
      p.endSize = 0.18;
      p.bounced = false;
      // Crisp white-yellow-orange micro spark (controlled HDR — never huge glare!)
      const hot = Math.random();
      if (hot > 0.72) {
        p.r = 1.55; p.g = 1.42; p.b = 1.05;
      } else {
        p.r = 1.5; p.g = 0.82 + Math.random() * 0.45; p.b = 0.18;
      }
    }
  }

  public spawnSkidMark(x: number, z: number, yaw: number): void {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % MAX_SKIDS;
    const item = this.skidPool[idx];
    item.active = true;
    item.age = 0;
    item.maxAge = 18;

    this.dummy.position.set(x, 0.068, z);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(idx, this.dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public clearAll(): void {
    for (let i = 0; i < this.smokePool.length; i++) {
      this.smokePool[i].active = false;
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.sparkPool.length; i++) {
      this.sparkPool[i].active = false;
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.skidPool.length; i++) {
      this.skidPool[i].active = false;
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    let smokeDirty = false;
    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const t = p.age / p.maxAge;
      const drag = Math.exp(-2.8 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 0.16 * dt;

      const s = p.startSize + (p.endSize - p.startSize) * Math.pow(t, 0.68);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(0, t * 1.8, 0);
      this.dummy.scale.set(s, s * 0.62, s);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);

      const fade = (1 - t) * (1 - t * 0.45);
      this.colorScratch.setRGB(p.r * fade, p.g * fade, p.b * fade);
      this.smokeMesh.setColorAt(i, this.colorScratch);
    }
    if (smokeDirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    let sparkDirty = false;
    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      sparkDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const t = p.age / p.maxAge;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 22 * dt;
      if (p.y < 0.06) {
        if (!p.bounced) {
          p.y = 0.06;
          p.vy *= -0.38;
          p.vx *= 0.65;
          p.vz *= 0.65;
          p.bounced = true;
        } else {
          // Extinguish shortly after resting
          p.age = Math.max(p.age, p.maxAge * 0.9);
          p.y = 0.06;
        }
      }

      const s = p.startSize + (p.endSize - p.startSize) * t;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(0, Math.atan2(p.vx, p.vz), 0);
      this.dummy.scale.set(s, s, s * 1.4);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      const fade = 1 - t * 0.72;
      this.colorScratch.setRGB(p.r * fade, p.g * fade, p.b * fade);
      this.sparkMesh.setColorAt(i, this.colorScratch);
    }
    if (sparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }

    let skidDirty = false;
    for (let i = 0; i < this.skidPool.length; i++) {
      const sk = this.skidPool[i];
      if (!sk.active) continue;
      sk.age += dt;
      if (sk.age >= sk.maxAge) {
        sk.active = false;
        skidDirty = true;
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.skidMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    if (skidDirty) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.scene.remove(this.smokeMesh, this.sparkMesh, this.skidMesh);
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
  }
}
