import { getCircuitById } from './circuits';
import type { BrakeMarkerDef, CircuitId, SurfaceType, TrackData, TrackPointSample } from './types';

interface Vec2 {
  x: number;
  z: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export const ROAD_HALF_WIDTH = 10.5; // 21m wide racing track
export const KERB_WIDTH = 1.65;
export const BARRIER_OFFSET = 17.5; // outer guardrail distance from centerline
export const NUM_SAMPLES = 420;
export const CHECKPOINT_COUNT = 8;

export function buildTrackData(circuitId: CircuitId = 'apex-gp'): TrackData {
  const controlPoints = getCircuitById(circuitId).controlPoints;
  const nCtrl = controlPoints.length;
  const rawPts: Vec2[] = [];

  for (let i = 0; i < NUM_SAMPLES; i++) {
    const u = (i / NUM_SAMPLES) * nCtrl;
    const seg = Math.floor(u) % nCtrl;
    const localT = u - Math.floor(u);

    const p0 = controlPoints[(seg - 1 + nCtrl) % nCtrl];
    const p1 = controlPoints[seg];
    const p2 = controlPoints[(seg + 1) % nCtrl];
    const p3 = controlPoints[(seg + 2) % nCtrl];

    rawPts.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
    });
  }

  let cumulative = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const samples: TrackPointSample[] = [];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const prev = rawPts[(i - 1 + NUM_SAMPLES) % NUM_SAMPLES];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % NUM_SAMPLES];

    if (i > 0) {
      cumulative += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    }

    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Right-hand normal when moving forward along (tx, tz) in XZ plane (+Y up):
    // forward = (tx, 0, tz), up = (0, 1, 0), right = forward x up = (-tz, 0, tx)
    const nx = -tz;
    const nz = tx;

    const ddx = next.x - 2 * curr.x + prev.x;
    const ddz = next.z - 2 * curr.z + prev.z;
    const segLen = Math.hypot(next.x - curr.x, next.z - curr.z) || 1;
    const avgLen2 = segLen * segLen;
    // Cross product of tangent and second derivative gives signed turn direction (+ right, - left)
    const signedCurv = (tx * ddz - tz * ddx) / Math.max(avgLen2, 0.001);

    minX = Math.min(minX, curr.x);
    maxX = Math.max(maxX, curr.x);
    minZ = Math.min(minZ, curr.z);
    maxZ = Math.max(maxZ, curr.z);

    const absCurv = Math.abs(signedCurv);
    const hasKerbLeft = absCurv > 0.0085 && signedCurv < 0;
    const hasKerbRight = absCurv > 0.0085 && signedCurv > 0;
    // Also place exit kerbs on outside of sharper turns
    const sharpExitLeft = absCurv > 0.015 && signedCurv > 0;
    const sharpExitRight = absCurv > 0.015 && signedCurv < 0;

    samples.push({
      t: i / NUM_SAMPLES,
      x: curr.x,
      y: 0,
      z: curr.z,
      tx,
      tz,
      nx,
      nz,
      curvature: signedCurv,
      distFromStart: cumulative,
      hasKerbLeft: hasKerbLeft || sharpExitLeft,
      hasKerbRight: hasKerbRight || sharpExitRight,
      hasTireBarrierLeft: signedCurv > 0.012,
      hasTireBarrierRight: signedCurv < -0.012,
    });
  }

  const last = rawPts[NUM_SAMPLES - 1];
  const first = rawPts[0];
  const totalLength = cumulative + Math.hypot(first.x - last.x, first.z - last.z);

  const checkpointIndices: number[] = [];
  for (let c = 0; c < CHECKPOINT_COUNT; c++) {
    checkpointIndices.push(Math.floor((c / CHECKPOINT_COUNT) * NUM_SAMPLES));
  }

  // Detect major braking zones (entering a high-curvature corner from a lower-curvature section)
  const brakeMarkers: BrakeMarkerDef[] = [];
  let lastZoneIdx = -40;
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const curv = Math.abs(samples[i].curvature);
    const prevCurv = Math.abs(samples[(i - 6 + NUM_SAMPLES) % NUM_SAMPLES].curvature);
    if (curv > 0.018 && prevCurv < 0.01 && i - lastZoneIdx > 45) {
      lastZoneIdx = i;
      const side: -1 | 1 = samples[i].curvature > 0 ? -1 : 1; // outside of the corner
      const targetDist = samples[i].distFromStart;
      for (const dLabel of [150, 100, 50] as const) {
        const markerDist = (targetDist - dLabel * 0.42 + totalLength) % totalLength;
        const mIdx = findSampleIndexByDistance(samples, markerDist);
        brakeMarkers.push({
          sampleIndex: mIdx,
          side,
          distanceLabel: dLabel,
        });
      }
    }
  }

  return {
    samples,
    totalLength,
    roadHalfWidth: ROAD_HALF_WIDTH,
    kerbWidth: KERB_WIDTH,
    barrierOffset: BARRIER_OFFSET,
    checkpointIndices,
    brakeMarkers,
    bounds: { minX: minX - 28, maxX: maxX + 28, minZ: minZ - 28, maxZ: maxZ + 28 },
  };
}

export function findSampleIndexByDistance(samples: TrackPointSample[], dist: number): number {
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const diff = Math.abs(samples[i].distFromStart - dist);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

export interface ClosestTrackResult {
  sampleIndex: number;
  sample: TrackPointSample;
  lateralOffset: number; // positive = right side of track, negative = left side
  distanceSq: number;
  surface: SurfaceType;
  progressT: number; // 0..1 continuous around track
}

export function queryTrackPosition(
  track: TrackData,
  x: number,
  z: number,
  hintIndex?: number,
): ClosestTrackResult {
  const { samples, roadHalfWidth, kerbWidth } = track;
  const n = samples.length;
  if (n === 0) {
    throw new Error('Track has no samples');
  }
  const safeX = Number.isFinite(x) ? x : samples[0].x;
  const safeZ = Number.isFinite(z) ? z : samples[0].z;

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && Number.isInteger(hintIndex) && hintIndex >= 0 && hintIndex < n) {
    const window = 24;
    for (let o = -window; o <= window; o++) {
      const idx = (hintIndex + o + n) % n;
      const s = samples[idx];
      const dx = safeX - s.x;
      const dz = safeZ - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  }

  // Fallback full search if car drifted far from hint
  if (bestDistSq > 45 * 45) {
    bestDistSq = Infinity;
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dx = safeX - s.x;
      const dz = safeZ - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const dx = safeX - s.x;
  const dz = safeZ - s.z;
  const lateralOffset = dx * s.nx + dz * s.nz;
  const absLat = Math.abs(lateralOffset);

  let surface: SurfaceType = 'asphalt';
  if (absLat > roadHalfWidth + kerbWidth) {
    surface = 'grass';
  } else if (absLat > roadHalfWidth - 0.35) {
    const hasKerbHere = lateralOffset < 0 ? s.hasKerbLeft : s.hasKerbRight;
    surface = hasKerbHere ? 'kerb' : 'grass';
  }

  const alongOffset = dx * s.tx + dz * s.tz;
  const segLen = track.totalLength / n;
  const frac = Math.max(-0.5, Math.min(0.5, alongOffset / Math.max(segLen, 0.1)));
  const progressT = ((bestIdx + frac) % n + n) % n / n;

  return {
    sampleIndex: bestIdx,
    sample: s,
    lateralOffset,
    distanceSq: bestDistSq,
    surface,
    progressT,
  };
}

export function getSurfaceAt(track: TrackData, x: number, z: number, hintIndex?: number): SurfaceType {
  return queryTrackPosition(track, x, z, hintIndex).surface;
}

export function isWrongWay(
  sample: TrackPointSample,
  headingX: number,
  headingZ: number,
  speed: number,
): boolean {
  if (speed < 4) return false;
  const dot = sample.tx * headingX + sample.tz * headingZ;
  return dot < -0.45;
}

export function getCheckpointIndexForSample(track: TrackData, sampleIndex: number): number {
  return Math.floor((sampleIndex / track.samples.length) * track.checkpointIndices.length);
}

export interface CheckpointState {
  nextCheckpoint: number; // 1..CHECKPOINT_COUNT-1, then 0 to cross finish line
  passedCount: number;
  lap: number;
}

/**
 * Anti-cheat checkpoint progression: a lap only increments when the driver has
 * sequentially passed all required checkpoints before crossing index 0.
 */
export function updateCheckpointProgress(
  state: CheckpointState,
  currentSampleIndex: number,
  totalSamples: number,
): { crossedFinishLine: boolean; checkpointState: CheckpointState } {
  const safeTotal = Math.max(1, totalSamples);
  const wrappedIndex = ((Math.floor(currentSampleIndex) % safeTotal) + safeTotal) % safeTotal;
  const sector = Math.max(
    0,
    Math.min(CHECKPOINT_COUNT - 1, Math.floor((wrappedIndex / safeTotal) * CHECKPOINT_COUNT)),
  );
  let { nextCheckpoint, passedCount, lap } = state;
  let crossedFinishLine = false;

  if (sector === nextCheckpoint) {
    if (nextCheckpoint === 0 && passedCount >= CHECKPOINT_COUNT - 1) {
      crossedFinishLine = true;
      lap += 1;
      passedCount = 0;
      nextCheckpoint = 1;
    } else if (nextCheckpoint !== 0) {
      passedCount += 1;
      nextCheckpoint = (nextCheckpoint + 1) % CHECKPOINT_COUNT;
    }
  } else if (sector === (nextCheckpoint + 1) % CHECKPOINT_COUNT && sector !== 0 && nextCheckpoint !== 0) {
    // Allow skipping one sector only if forward-adjacent (prevents missing tiny edge)
    passedCount += 1;
    nextCheckpoint = (sector + 1) % CHECKPOINT_COUNT;
  }

  return {
    crossedFinishLine,
    checkpointState: { nextCheckpoint, passedCount, lap },
  };
}

export function headingToAngle(tx: number, tz: number): number {
  // Car local forward is -Z, so heading angle yaw = atan2(-tx, -tz)
  return Math.atan2(-tx, -tz);
}

export function angleToForward(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}
