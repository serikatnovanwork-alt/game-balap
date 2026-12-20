/**
 * Pendekatan MATEMATIKA — Evaluasi pose kamera sinematik.
 * ======================================================
 * Pose kamera film dievaluasi deterministik dari waktu:
 *  - Posisi: kuadratik Bézier (from → mid → to) bila ada titik kontrol,
 *    atau garis lurus ber-easing.
 *  - Titik pandang (look): interpolasi terpisah dengan easing sendiri.
 *  - FOV & roll: lerp halus (breathing focal length khas film).
 *  - Handheld: noise berjumlah sinus (deterministik, tanpa RNG) untuk
 *    guncangan kamera genggam — terikat amplitudo.
 *
 * Semua keluaran berhingga; satu NaN tidak boleh meracuni matriks kamera.
 */

import { clamp01, ease, lerp, type EasingName } from './timeline';

export interface CameraPose {
  px: number;
  py: number;
  pz: number;
  lx: number;
  ly: number;
  lz: number;
  fov: number;
  roll: number;
}

export interface ShotCamera {
  from: CameraPose;
  to: CameraPose;
  /** Titik kontrol opsional Bézier kuadratik (membuat gerak melengkung). */
  mid?: Partial<CameraPose>;
  ease?: EasingName;
  easeLook?: EasingName;
  /** Amplitudo guncangan handheld 0..1 (0 = tripod). */
  handheld?: number;
}

export function makePose(
  px: number,
  py: number,
  pz: number,
  lx: number,
  ly: number,
  lz: number,
  fov = 45,
  roll = 0,
): CameraPose {
  return { px, py, pz, lx, ly, lz, fov, roll };
}

function safeNum(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function bezier2(p0: number, p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
}

/** Noise berjumlah sinus — deterministik, terikat di [-1, 1]. */
export function handNoise(t: number, seed: number): number {
  const x = safeNum(t, 0) * 1.13 + safeNum(seed, 0) * 7.31;
  const n =
    Math.sin(x) * 0.52 +
    Math.sin(x * 2.17 + 1.7) * 0.31 +
    Math.sin(x * 4.31 + 3.1) * 0.17;
  return Math.max(-1, Math.min(1, n));
}

/**
 * Evaluasi pose kamera pada progres t (0..1) dalam shot.
 * `timeSec` dipakai untuk noise handheld agar kontinu antar frame.
 */
export function evalCameraPose(
  cam: ShotCamera,
  tRaw: number,
  timeSec: number,
  out?: CameraPose,
): CameraPose {
  const t = clamp01(Number.isFinite(tRaw) ? tRaw : 0);
  const ePos = ease(t, cam.ease ?? 'easeInOutSine');
  const eLook = ease(t, cam.easeLook ?? 'easeInOutSine');

  const f = cam.from;
  const to = cam.to;
  const m = cam.mid ?? {};

  const hasMid = cam.mid !== undefined && cam.mid !== null;
  const mpx = safeNum(m.px ?? 0, (f.px + to.px) / 2);
  const mpy = safeNum(m.py ?? 0, (f.py + to.py) / 2);
  const mpz = safeNum(m.pz ?? 0, (f.pz + to.pz) / 2);
  const mlx = safeNum(m.lx ?? 0, (f.lx + to.lx) / 2);
  const mly = safeNum(m.ly ?? 0, (f.ly + to.ly) / 2);
  const mlz = safeNum(m.lz ?? 0, (f.lz + to.lz) / 2);

  let px = hasMid ? bezier2(f.px, mpx, to.px, ePos) : lerp(f.px, to.px, ePos);
  let py = hasMid ? bezier2(f.py, mpy, to.py, ePos) : lerp(f.py, to.py, ePos);
  let pz = hasMid ? bezier2(f.pz, mpz, to.pz, ePos) : lerp(f.pz, to.pz, ePos);

  const lx = hasMid ? bezier2(f.lx, mlx, to.lx, eLook) : lerp(f.lx, to.lx, eLook);
  const ly = hasMid ? bezier2(f.ly, mly, to.ly, eLook) : lerp(f.ly, to.ly, eLook);
  const lz = hasMid ? bezier2(f.lz, mlz, to.lz, eLook) : lerp(f.lz, to.lz, eLook);

  const fov = lerp(safeNum(f.fov, 45), safeNum(to.fov, 45), ePos);
  const roll = lerp(safeNum(f.roll, 0), safeNum(to.roll, 0), ePos);

  const amp = Math.max(0, Math.min(1, cam.handheld ?? 0));
  let shX = 0;
  let shY = 0;
  let shRoll = 0;
  if (amp > 0) {
    shX = handNoise(timeSec, 1) * amp * 0.11;
    shY = handNoise(timeSec, 2) * amp * 0.08;
    shRoll = handNoise(timeSec, 3) * amp * 0.012;
    px += shX;
    py += shY;
  }

  const res = out ?? ({} as CameraPose);
  res.px = safeNum(px, 0);
  res.py = safeNum(py, 1);
  res.pz = safeNum(pz, 0);
  res.lx = safeNum(lx, 0);
  res.ly = safeNum(ly, 1);
  res.lz = safeNum(lz, 0);
  res.fov = clampFov(fov);
  res.roll = safeNum(roll + shRoll, 0);
  return res;
}

export function clampFov(fov: number): number {
  return Math.max(18, Math.min(95, safeNum(fov, 45)));
}
