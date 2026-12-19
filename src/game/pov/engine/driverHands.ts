/**
 * =============================================================================
 *  POV / ARSITEKTUR ENGINE — Tangan & Lengan Pembalap (Scene-Graph + IK)
 * =============================================================================
 *
 *  Geometri prosedural tangan bersarung tangan yang mencengkeram setir:
 *  • FIST + 4 jari melengkung di atas rim + ibu jari ke arah palang setir,
 *    pergelangan + manset aksen, lengan atas & bawah seperti seragam balap.
 *  • Tangan diposisikan di ruang interior dengan TRANSFORM SETIR dikomposisikan
 *    (posisi grip = wheelPivot.matrix × titik rim; rotasi = wheelPivot.quaternion ×
 *    rotZ lokal tangan) — sehingga tangan menempel sempurna pada rim yang
 *    berputar tanpa harus menjadi child wheelPivot.
 *  • LENGAN dirakit ulang tiap frame memakai IK dua tulang (pov/math/ik.ts):
 *    bahu (jangkar tetap di kursi) → siku (hasil IK) → pergelangan
 *    (titik grip yang diproyeksikan ke ruang interior).
 *  • Resource lifecycle: semua geometry/material dicatat → `dispose()`,
 *    konsisten dengan pola cockpitView (tidak ada leak GPU saat ganti mobil).
 *
 *  Tangan kiri = cermin geometri tangan kanan (parameter `side` = −1):
 *  offset X dibalik, rotasi dibalik — tanpa negative-scale (pencahayaan
 *  PBR tetap benar).
 */

import * as THREE from 'three';
import { solveTwoBoneIK, vec3, type Vec3 } from '../math/ik';
import type { HandGripState } from '../animator/handsRig';

export interface DriverHandsConfig {
  /** Posisi pusat setir di ruang interior (sama dengan wheelPivot) */
  wheelX: number;
  wheelY: number;
  wheelZ: number;
  /** Jari-jari rim / jarak grip dari pusat setir (m) */
  gripRadius: number;
  /** Offset Z grip (dish depth rim) */
  gripZ: number;
  /** Jarak lateral bahu dari pusat setir (m) */
  shoulderSpread: number;
  /** Warna sarung tangan (kulit gelap) */
  gloveHex: string;
  /** Warna lengan seragam */
  sleeveHex: string;
  /** Warna manset / jahitan aksen */
  accentHex: string;
}

export interface DriverHandsRig {
  /** Pasang sebagai child dari interior group (satu sibling dengan wheelPivot) */
  root: THREE.Group;
  /** Dipanggil SETELAH wheelPivot.rotation diperbarui tiap frame */
  update: (wheelPivot: THREE.Object3D, grip: HandGripState) => void;
  dispose: () => void;
}

interface HandBuild {
  group: THREE.Group;
  /** Titik pergelangan dalam koordinat lokal tangan (sebelum rotZ lokal) */
  wristLocal: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _wrist = new THREE.Vector3();
const _localQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _elbow = vec3();
const _target = vec3();
const _pole = vec3();
const _elbowVec = new THREE.Vector3();
const _shoulderVec = new THREE.Vector3();

/** Merakit satu tangan (side = +1 kanan, −1 kiri = cermin X). */
function buildHand(
  side: number,
  gloveMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  geoms: THREE.BufferGeometry[],
): HandBuild {
  const group = new THREE.Group();
  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  // Telapak: bola gepeng yang "memeluk" rim di belakang tube
  const palm = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.041, 14, 10)), gloveMat);
  palm.scale.set(1.02, 1.28, 0.88);
  palm.position.set(side * 0.008, 0, 0.033);
  group.add(palm);

  // Buku-buku jari: tonjolan di depan tube
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.021;
    const knuckle = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.0125, 8, 6)), gloveMat);
    knuckle.position.set(side * -0.024, y, 0.024);
    group.add(knuckle);
  }

  // 4 jari melengkung di atas rim (capsule mendatar melintasi tube)
  for (let i = 0; i < 4; i++) {
    const y = 0.031 - i * 0.021;
    const finger = new THREE.Mesh(trackG(new THREE.CapsuleGeometry(0.0112, 0.031, 4, 8)), gloveMat);
    finger.rotation.z = Math.PI / 2 + side * (0.18 - i * 0.12);
    finger.position.set(side * -0.014, y, 0.016);
    group.add(finger);
  }

  // Ibu jari: menuju palang setir (atas-dalam)
  const thumb = new THREE.Mesh(trackG(new THREE.CapsuleGeometry(0.0128, 0.034, 4, 8)), gloveMat);
  thumb.rotation.z = side * -0.95;
  thumb.rotation.x = 0.55;
  thumb.position.set(side * -0.012, 0.042, 0.030);
  group.add(thumb);

  // Pergelangan + manset aksen (mengarah ke lengan, +Z ke pembalap)
  const wrist = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.0305, 0.0285, 0.034, 12)), gloveMat);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(side * 0.006, -0.014, 0.078);
  group.add(wrist);

  const cuff = new THREE.Mesh(trackG(new THREE.TorusGeometry(0.0325, 0.0068, 8, 16)), accentMat);
  cuff.position.set(side * 0.006, -0.016, 0.092);
  group.add(cuff);

  return { group, wristLocal: new THREE.Vector3(side * 0.006, -0.014, 0.092) };
}

/** Rentangkan silinder segmen lengan di antara dua titik. */
function poseSegment(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
  _dir.subVectors(to, from);
  const dist = Math.max(0.02, _dir.length());
  _dir.divideScalar(dist);
  _mid.addVectors(from, to).multiplyScalar(0.5);
  mesh.position.copy(_mid);
  mesh.quaternion.setFromUnitVectors(UP, _dir);
  mesh.scale.set(1, dist, 1);
}

export function createDriverHands(cfg: DriverHandsConfig): DriverHandsRig {
  const root = new THREE.Group();
  root.name = 'DriverHands';

  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const gloveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.gloveHex),
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.sleeveHex),
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.accentHex),
    roughness: 0.45,
    metalness: 0.25,
    emissive: new THREE.Color(cfg.accentHex),
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  });
  mats.push(gloveMat, sleeveMat, accentMat);

  // ── Tangan kiri & kanan (child root; posisi grip di ruang interior per frame) ──
  const handR = buildHand(1, gloveMat, accentMat, geoms);
  const handL = buildHand(-1, gloveMat, accentMat, geoms);
  root.add(handR.group, handL.group);

  // ── Lengan: silinder direntang per frame oleh IK (bahu → siku → pergelangan) ──
  const makeArmMesh = (rTop: number, rBottom: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, 1, 10), sleeveMat);
    geoms.push(m.geometry);
    root.add(m);
    return m;
  };
  const foreR = makeArmMesh(0.031, 0.046);
  const foreL = makeArmMesh(0.031, 0.046);
  const upperR = makeArmMesh(0.046, 0.058);
  const upperL = makeArmMesh(0.046, 0.058);

  // Bahu: bantalan seragam kecil di jangkar bahu
  const shoulderGeo = new THREE.SphereGeometry(0.062, 10, 8);
  geoms.push(shoulderGeo);
  const shoulderR = new THREE.Mesh(shoulderGeo, sleeveMat);
  const shoulderL = new THREE.Mesh(shoulderGeo, sleeveMat);
  root.add(shoulderR, shoulderL);

  // Jangkar bahu di ruang interior (tetap di kursi)
  const shoulderRPos = vec3(cfg.wheelX + cfg.shoulderSpread, cfg.wheelY + 0.048, cfg.wheelZ + 0.465);
  const shoulderLPos = vec3(cfg.wheelX - cfg.shoulderSpread, cfg.wheelY + 0.048, cfg.wheelZ + 0.465);
  shoulderR.position.set(shoulderRPos.x, shoulderRPos.y, shoulderRPos.z);
  shoulderL.position.set(shoulderLPos.x, shoulderLPos.y, shoulderLPos.z);

  // Panjang lengan (m) — proporsi manusia dewasa
  const UPPER_LEN = 0.285;
  const FORE_LEN = 0.272;

  // Matrix lokal wheelPivot (di-refresh tiap update)
  const wheelMatrix = new THREE.Matrix4();
  const wheelQuat = new THREE.Quaternion();

  const updateHand = (
    hand: HandBuild,
    side: number,
    shoulder: Vec3,
    gripAngleRad: number,
    wristCompRad: number,
    breathX: number,
    breathY: number,
    poleX: number,
    upperMesh: THREE.Mesh,
    foreMesh: THREE.Mesh,
  ) => {
    // 1. Titik grip pada rim, frame setir lokal (θ dari 12 o'clock)
    _grip.set(
      Math.sin(gripAngleRad) * cfg.gripRadius,
      Math.cos(gripAngleRad) * cfg.gripRadius,
      cfg.gripZ,
    );

    // 2. Rotasi lokal tangan: tangen rim + kompensasi twist pergelangan
    _localQuat.setFromAxisAngle(_zAxis, gripAngleRad - side * (Math.PI / 2) + wristCompRad);

    // 3. Titik pergelangan di frame setir (rotZ lokal pada offset wrist)
    _wrist.copy(hand.wristLocal).applyQuaternion(_localQuat).add(_grip);

    // 4. Proyeksikan ke ruang interior via transform wheelPivot
    _wrist.applyMatrix4(wheelMatrix);

    // 5. Terapkan transform tangan di ruang interior (posisi + rotasi pivot×lokal)
    hand.group.position.copy(_grip).applyMatrix4(wheelMatrix);
    hand.group.quaternion.copy(wheelQuat).multiply(_localQuat);

    // 6. IK bahu → pergelangan (pole: siku bawah-keluar-belakang)
    _target.x = _wrist.x + breathX;
    _target.y = _wrist.y + breathY;
    _target.z = _wrist.z;
    _pole.x = poleX;
    _pole.y = -1;
    _pole.z = 0.32;
    solveTwoBoneIK(shoulder, _target, UPPER_LEN, FORE_LEN, _pole, _elbow);

    // 7. Rentangkan segmen lengan
    _shoulderVec.set(shoulder.x, shoulder.y, shoulder.z);
    _elbowVec.set(_elbow.x, _elbow.y, _elbow.z);
    poseSegment(upperMesh, _shoulderVec, _elbowVec);
    poseSegment(foreMesh, _elbowVec, _wrist);
  };

  let disposed = false;

  return {
    root,
    update: (wheelPivot, grip) => {
      if (disposed) return;
      // Pastikan matrix lokal wheelPivot segar (rotasi setir berubah tiap frame)
      wheelPivot.updateMatrix();
      wheelMatrix.copy(wheelPivot.matrix);
      wheelQuat.copy(wheelPivot.quaternion);

      updateHand(
        handR,
        1,
        shoulderRPos,
        grip.rightGripAngleRad,
        grip.wristCompRad,
        grip.breathX,
        grip.breathY,
        0.52,
        upperR,
        foreR,
      );
      updateHand(
        handL,
        -1,
        shoulderLPos,
        grip.leftGripAngleRad,
        grip.wristCompRad,
        grip.breathX,
        grip.breathY,
        -0.52,
        upperL,
        foreL,
      );
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
