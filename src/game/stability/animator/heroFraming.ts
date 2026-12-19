/**
 * Pendekatan TRIK ANIMATOR — Jaminan framing hero shot.
 * ====================================================
 * "The show must go on": kamera showcase menu harus SELALU membingkai mobil
 * hero dengan komposisi yang terkontrol, apa pun yang terjadi pada state
 * (posisi mobil tak terhingga, sudut orbit rusak, dt NaN saat tab kembali dari
 * background). Trik animator klasik:
 *
 *  - Radius orbit di-clamp (7.4 m) dan tinggi mata di-clamp (1.9 ± 0.22) —
 *    aman untuk mobil berukuran apa pun (frustum fov 45° selalu memuat bodi).
 *  - Sudut orbit dinormalisasi mod 2π agar tidak melompat setelah lama idle.
 *  - Target lookAt di-sanitasi per-komponen: satu NaN tidak boleh meracuni
 *    matriks view (gejala "layar jadi sampah segitiga").
 *  - Pose darurat terdefinisi: bila target benar-benar tidak valid, kamera
 *    kembali ke pose hero default yang artistik — tidak pernah menampilkan
 *    pemandangan kosong/aneh.
 */

import { clampFinite, safeAngle, sanitizeVec3 } from '../math/integrity';

export interface HeroCameraPose {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
}

/** Pose showcase default yang aman & artistik (dipakai saat target rusak). */
export const HERO_FALLBACK_POSE: HeroCameraPose = {
  posX: 5.6,
  posY: 1.95,
  posZ: 6.4,
  lookX: -1.35,
  lookY: 0.85,
  lookZ: -0.8,
  fov: 45,
};

const HERO_RADIUS = 7.4;
const HERO_BASE_HEIGHT = 1.9;
const HERO_BOB = 0.22;
const HERO_FOV = 45;

/**
 * Hitung pose kamera orbit hero. Numerik dijamin berhingga dan ter-clamp.
 * @param targetX posisi fokus (biasanya posisi mobil pemain)
 * @param targetZ posisi fokus
 * @param orbitAngle sudut orbit (radian) — dinormalisasi
 * @param timeSec waktu animasi untuk goyangan vertikal halus
 */
export function computeHeroCameraPose(
  targetX: number,
  targetZ: number,
  orbitAngle: number,
  timeSec: number,
): HeroCameraPose {
  // Jika target tidak valid — kembalikan pose darurat (tanpa memaksakan orbit).
  if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) {
    return { ...HERO_FALLBACK_POSE };
  }

  const angle = safeAngle(orbitAngle) % (Math.PI * 2);
  const t = safeAngle(timeSec);

  // Sin/cos terikat [-1,1]; radius & tinggi di-clamp sebagai pertahanan berlapis.
  const radius = clampFinite(HERO_RADIUS, 4.5, 12, HERO_RADIUS);
  const bob = clampFinite(Math.sin(t * 0.35) * HERO_BOB, -HERO_BOB, HERO_BOB, 0);
  const height = clampFinite(HERO_BASE_HEIGHT + bob, 1.2, 3.2, HERO_BASE_HEIGHT);

  const posX = targetX + Math.sin(angle) * radius;
  const posZ = targetZ + Math.cos(angle) * radius;

  // Fokus framing: geser 1.35 m agar mobil berdiri anggun di kanan-tengah layar
  // (panel garasi berada di kiri — komposisi "hero offset" standar).
  const look = sanitizeVec3(targetX - 1.35, 0.82, targetZ - 0.5, {
    x: targetX,
    y: 0.85,
    z: targetZ,
  });

  return {
    posX,
    posY: height,
    posZ,
    lookX: look.x,
    lookY: look.y,
    lookZ: look.z,
    fov: HERO_FOV,
  };
}

/**
 * Pose instan untuk perpindahan mendadak (rebuild sirkuit / ganti mobil):
 * sudut tetap 45° (belakang-kanan) seperti perilaku lama.
 */
export function computeHeroInitialPose(targetX: number, targetZ: number): HeroCameraPose {
  if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) {
    return { ...HERO_FALLBACK_POSE };
  }
  return {
    posX: targetX + 5.6,
    posY: 1.95,
    posZ: targetZ + 6.4,
    lookX: targetX - 1.35,
    lookY: 0.85,
    lookZ: targetZ - 0.8,
    fov: 45,
  };
}
