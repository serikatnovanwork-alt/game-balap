/**
 * Pure mathematical rendering optimization module:
 * 1. EWMA + PID Dynamic Resolution Scaling (DRS) with hysteresis & resize cooldown
 * 2. Light-space Texel Snapping for shimmer-free Directional Shadow Maps
 * 3. Gribb & Hartmann (2001) Frustum Plane Extraction + Sphere/Distance Culling
 *
 * Zero Three.js runtime allocations in hot paths so this runs cleanly in both
 * browser render loops and Node.js unit tests.
 */

export interface DrsOptions {
  targetFps?: number;
  minScale?: number;
  maxScale?: number;
  initialScale?: number;
  ewmaAlpha?: number;
  kp?: number;
  ki?: number;
  kd?: number;
  deadbandMs?: number;
  stepSize?: number;
  cooldownMs?: number;
}

export interface DrsUpdateResult {
  scale: number;
  changed: boolean;
  smoothedFrameMs: number;
}

export class DynamicResolutionController {
  private readonly targetFrameMs: number;
  private readonly minScale: number;
  private readonly maxScale: number;
  private readonly alpha: number;
  private readonly kp: number;
  private readonly ki: number;
  private readonly kd: number;
  private readonly deadbandMs: number;
  private readonly stepSize: number;
  private readonly cooldownMs: number;

  private smoothedMs: number;
  private rawScale: number;
  private appliedScale: number;
  private integral = 0;
  private prevError = 0;
  private elapsedSinceApplyMs = 0;
  private warmupFrames = 20;

  constructor(opts: DrsOptions = {}) {
    const targetFps = opts.targetFps ?? 60;
    this.targetFrameMs = 1000 / Math.max(15, targetFps);
    this.minScale = Math.max(0.5, opts.minScale ?? 0.65);
    this.maxScale = Math.max(this.minScale, opts.maxScale ?? 1.25);
    const startScale = Math.max(this.minScale, Math.min(this.maxScale, opts.initialScale ?? Math.min(1.15, this.maxScale)));
    this.alpha = Math.max(0.02, Math.min(0.8, opts.ewmaAlpha ?? 0.12));
    this.kp = opts.kp ?? 0.0085;
    this.ki = opts.ki ?? 0.0008;
    this.kd = opts.kd ?? 0.0025;
    this.deadbandMs = opts.deadbandMs ?? 2.4;
    this.stepSize = Math.max(0.02, opts.stepSize ?? 0.05);
    this.cooldownMs = opts.cooldownMs ?? 850;

    this.smoothedMs = this.targetFrameMs;
    this.rawScale = startScale;
    this.appliedScale = this.quantize(startScale);
  }

  private quantize(value: number): number {
    const clamped = Math.max(this.minScale, Math.min(this.maxScale, value));
    const stepped = Math.round(clamped / this.stepSize) * this.stepSize;
    return Number(Math.max(this.minScale, Math.min(this.maxScale, stepped)).toFixed(3));
  }

  public getScale(): number {
    return this.appliedScale;
  }

  public getSmoothedFrameMs(): number {
    return this.smoothedMs;
  }

  public reset(scale?: number): void {
    const next = scale ?? Math.min(1.15, this.maxScale);
    this.rawScale = Math.max(this.minScale, Math.min(this.maxScale, next));
    this.appliedScale = this.quantize(this.rawScale);
    this.smoothedMs = this.targetFrameMs;
    this.integral = 0;
    this.prevError = 0;
    this.elapsedSinceApplyMs = 0;
    this.warmupFrames = 12;
  }

  public update(rawFrameMs: number): DrsUpdateResult {
    // Ignore tab-switch / background pauses (>250ms) and zero/negative deltas
    const clampedMs = Math.max(2, Math.min(120, Number.isFinite(rawFrameMs) ? rawFrameMs : this.targetFrameMs));

    // 1. Exponentially Weighted Moving Average (EWMA)
    this.smoothedMs = this.alpha * clampedMs + (1 - this.alpha) * this.smoothedMs;
    this.elapsedSinceApplyMs += clampedMs;

    if (this.warmupFrames > 0) {
      this.warmupFrames--;
      return { scale: this.appliedScale, changed: false, smoothedFrameMs: this.smoothedMs };
    }

    // 2. PID Error with deadband hysteresis (prevents resize oscillation)
    const error = this.smoothedMs - this.targetFrameMs;
    if (Math.abs(error) < this.deadbandMs) {
      // Gently bleed integral so steady-state stays quiet
      this.integral *= 0.92;
      this.prevError = error;
      return { scale: this.appliedScale, changed: false, smoothedFrameMs: this.smoothedMs };
    }

    const dtSec = clampedMs / 1000;
    // Asymmetric response: scale DOWN briskly under lag, recover UP smoothly
    const gainMult = error > 0 ? 1.0 : 0.45;
    this.integral = Math.max(-40, Math.min(40, this.integral + error * dtSec));
    const derivative = (error - this.prevError) / Math.max(0.008, dtSec);
    this.prevError = error;

    const control = (this.kp * error + this.ki * this.integral + this.kd * derivative) * gainMult;
    this.rawScale = Math.max(this.minScale, Math.min(this.maxScale, this.rawScale - control));

    const quantized = this.quantize(this.rawScale);
    const significantDiff = Math.abs(quantized - this.appliedScale) >= this.stepSize - 1e-4;
    if (significantDiff && this.elapsedSinceApplyMs >= this.cooldownMs) {
      this.appliedScale = quantized;
      this.elapsedSinceApplyMs = 0;
      return { scale: this.appliedScale, changed: true, smoothedFrameMs: this.smoothedMs };
    }

    return { scale: this.appliedScale, changed: false, smoothedFrameMs: this.smoothedMs };
  }
}

export interface SnappedShadowCoords {
  targetX: number;
  targetY: number;
  targetZ: number;
  lightX: number;
  lightY: number;
  lightZ: number;
}

/**
 * Light-space Texel Snapping for directional shadow cameras.
 * Quantizes the shadow frustum center onto exact multiples of one shadow-map texel
 * along the light's orthonormal Right/Up axes so moving shadows never shimmer or crawl.
 */
export function computeTexelSnappedShadowCoords(
  focusX: number,
  focusY: number,
  focusZ: number,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  halfExtent: number,
  shadowMapSize: number,
  out?: SnappedShadowCoords,
): SnappedShadowCoords {
  const res = out ?? { targetX: 0, targetY: 0, targetZ: 0, lightX: 0, lightY: 0, lightZ: 0 };

  const len = Math.hypot(offsetX, offsetY, offsetZ) || 1;
  // Light forward direction (from target toward light)
  const fx = offsetX / len;
  const fy = offsetY / len;
  const fz = offsetZ / len;

  // Orthonormal basis: Right = normalize(Up x Forward), UpLight = Forward x Right
  const upX = Math.abs(fy) > 0.98 ? 1 : 0;
  const upY = Math.abs(fy) > 0.98 ? 0 : 1;
  const upZ = 0;

  let rx = upY * fz - upZ * fy;
  let ry = upZ * fx - upX * fz;
  let rz = upX * fy - upY * fx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;

  const worldUnitsPerTexel = (2 * Math.max(1, halfExtent)) / Math.max(64, shadowMapSize);

  const projR = focusX * rx + focusY * ry + focusZ * rz;
  const projU = focusX * ux + focusY * uy + focusZ * uz;
  const projF = focusX * fx + focusY * fy + focusZ * fz;

  const snapR = Math.round(projR / worldUnitsPerTexel) * worldUnitsPerTexel;
  const snapU = Math.round(projU / worldUnitsPerTexel) * worldUnitsPerTexel;

  const tx = snapR * rx + snapU * ux + projF * fx;
  const ty = snapR * ry + snapU * uy + projF * fy;
  const tz = snapR * rz + snapU * uz + projF * fz;

  res.targetX = tx;
  res.targetY = ty;
  res.targetZ = tz;
  res.lightX = tx + offsetX;
  res.lightY = ty + offsetY;
  res.lightZ = tz + offsetZ;
  return res;
}

/**
 * Gribb & Hartmann (2001) Fast Extraction of 6 Normalized Viewing Frustum Planes
 * directly from a column-major 4x4 View-Projection matrix (Three.js Matrix4.elements).
 * Writes 6 planes as [a, b, c, d] * 6 into `outPlanes` (length >= 24).
 */
export function extractFrustumPlanes(m: ArrayLike<number>, outPlanes: Float32Array): Float32Array {
  // Column-major layout: row r is [m[r], m[4+r], m[8+r], m[12+r]]
  const setPlane = (idx: number, a: number, b: number, c: number, d: number) => {
    const invLen = 1 / (Math.hypot(a, b, c) || 1);
    const o = idx * 4;
    outPlanes[o] = a * invLen;
    outPlanes[o + 1] = b * invLen;
    outPlanes[o + 2] = c * invLen;
    outPlanes[o + 3] = d * invLen;
  };

  // Left: row3 + row0
  setPlane(0, m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]);
  // Right: row3 - row0
  setPlane(1, m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]);
  // Bottom: row3 + row1
  setPlane(2, m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]);
  // Top: row3 - row1
  setPlane(3, m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]);
  // Near: row3 + row2
  setPlane(4, m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]);
  // Far: row3 - row2
  setPlane(5, m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]);

  return outPlanes;
}

/**
 * Tests whether a world-space bounding sphere is both within `maxDist` of the camera
 * and intersects the 6 extracted Gribb-Hartmann frustum planes.
 */
export function isSphereInFrustumAndRange(
  planes: ArrayLike<number>,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  camX: number,
  camY: number,
  camZ: number,
  maxDist: number,
): boolean {
  const dx = cx - camX;
  const dy = cy - camY;
  const dz = cz - camZ;
  const maxR = maxDist + radius;
  if (dx * dx + dy * dy + dz * dz > maxR * maxR) {
    return false;
  }

  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    const dist = planes[o] * cx + planes[o + 1] * cy + planes[o + 2] * cz + planes[o + 3];
    if (dist < -radius) {
      return false;
    }
  }
  return true;
}
