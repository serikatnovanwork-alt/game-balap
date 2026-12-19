/**
 * =============================================================================
 *  POV / MATEMATIKA — Inverse Kinematics Dua Tulang (Two-Bone IK Analitik)
 * =============================================================================
 *
 *  Masalah: lengan atas (upper) + lengan bawah (fore) harus menempatkan
 *  pergelangan (wrist) tepat di titik cengkeraman setir, siku (elbow)
 *  melengkung secara natural.
 *
 *  Solusi analitik dengan HUKUM COSINUS segitiga (root–elbow–target):
 *
 *      d = |target − root|                       (jarak yang harus diraih)
 *      cos A = (L1² + d² − L2²) / (2 · L1 · d)   (sudut di bahu)
 *      elbow = root + d̂ · (L1 cos A) + p̂ · (L1 sin A)
 *
 *  dengan L1 = panjang lengan atas, L2 = lengan bawah, d̂ = arah ke target,
 *  dan p̂ = proyeksi vektor "pole" (arah siku menghadap: bawah-keluar)
 *  yang di-orthonormal-kan terhadap d̂.
 *
 *  Kasus khusus:
 *  • d > L1 + L2 (target terlalu jauh)  → lengan diluruskan (stretched),
 *    nilai clamp menjaga sudut tetap valid (tidak NaN pada acos).
 *  • d < |L1 − L2| (target terlalu dekat) → dinaikkan ke minimum lipatan.
 *
 *  Referensi: solusi analitik 2-link IK standar robotics
 *  (Craig, "Introduction to Robotics: Mechanics and Planning", ch. 3).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

/** Panjang vektor. */
function len3(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/**
 * Solve two-bone IK: isi `outElbow` dengan posisi siku, kembalikan
 * faktor "stretch" 0..1 (0 = tekukan penuh, 1 = lengan lurus maksimum).
 */
export function solveTwoBoneIK(
  root: Vec3,
  target: Vec3,
  upperLen: number,
  lowerLen: number,
  pole: Vec3,
  outElbow: Vec3,
): number {
  // Vektor root → target
  const toT = vec3(target.x - root.x, target.y - root.y, target.z - root.z);
  let d = len3(toT);
  const maxReach = (upperLen + lowerLen) * 0.999;
  const minReach = Math.abs(upperLen - lowerLen) * 1.001 + 1e-4;

  // Faktor stretch: 0 saat tekuk normal, →1 saat lengan dipaksa lurus
  const stretch = d > maxReach ? 1 : 0;
  if (d > maxReach) d = maxReach;
  if (d < minReach) d = minReach;

  // d̂ — arah unit ke target
  const invD = 1 / (d || 1e-6);
  const dx = toT.x * invD;
  const dy = toT.y * invD;
  const dz = toT.z * invD;

  // Hukum cosinus: sudut di antara upper-arm dan garis root→target
  const cosA = (upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d);
  const cosClamped = Math.max(-1, Math.min(1, cosA));
  const sinA = Math.sqrt(Math.max(0, 1 - cosClamped * cosClamped));

  // p̂ — komponen pole yang tegak lurus d̂ (arah tekukan siku)
  const dotP = pole.x * dx + pole.y * dy + pole.z * dz;
  let px = pole.x - dx * dotP;
  let py = pole.y - dy * dotP;
  let pz = pole.z - dz * dotP;
  const plen = Math.sqrt(px * px + py * py + pz * pz);
  if (plen < 1e-5) {
    // Pole hampir sejajar d̋ — pakai fallback "bawah" dunia
    px = -dx * 0 + 0;
    py = -dy * 0 - 1;
    pz = -dz * 0 + 0;
    const dot2 = px * dx + py * dy + pz * dz;
    px -= dx * dot2;
    py -= dy * dot2;
    pz -= dz * dot2;
    const p2 = Math.sqrt(px * px + py * py + pz * pz) || 1;
    px /= p2;
    py /= p2;
    pz /= p2;
  } else {
    px /= plen;
    py /= plen;
    pz /= plen;
  }

  // elbow = root + d̂·(L1 cos A) + p̂·(L1 sin A)
  outElbow.x = root.x + dx * (upperLen * cosClamped) + px * (upperLen * sinA);
  outElbow.y = root.y + dy * (upperLen * cosClamped) + py * (upperLen * sinA);
  outElbow.z = root.z + dz * (upperLen * cosClamped) + pz * (upperLen * sinA);
  return stretch;
}
