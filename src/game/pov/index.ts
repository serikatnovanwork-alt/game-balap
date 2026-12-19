/**
 * =============================================================================
 *  POV — Sistem "Kursi Pembalap" (Driver's-Seat POV) — Facade
 * =============================================================================
 *
 *  Seluruh pengalaman POV pembalap (setir, dasbor, kaca spion, kepala yang
 *  menoleh, getaran kabin) dibangun di sini dan DIPISAHKAN menjadi empat
 *  pendekatan yang bekerja sama:
 *
 *      math/     — MATEMATIKA            : pegas ODE, noise fBm, deret Fourier,
 *                                          geometri Ackermann, easing S1.
 *      animator/ — TRIK ANIMATOR         : anticipation, follow-through,
 *                                          secondary motion, slow-in/slow-out,
 *                                          trauma camera shake.
 *      graphics/ — JURNAL GRAFIKA KOMPUTER: Fresnel Schlick 1994, PBR microfacet
 *                                          (Cook-Torrance/GGX), kaca spion
 *                                          analitik zero-pass, canvas texture.
 *      engine/   — ARSITEKTUR ENGINE     : pipeline fase sim→anim→present,
 *                                          event queue, scene graph interior,
 *                                          camera director.
 *
 *  Cara pakai (dari RacingEngine):
 *
 *      const pov = createPovSystem();
 *      const frame = pov.update(profile, telemetry, shockScale);
 *      // frame.pose → kamera; frame.pose.wheelVisualAngleRad → setir cockpit
 *
 *  Dokumentasi lengkap: src/game/pov/README.md
 */

export { createPovSystem, PovSystem, PovEventType, type PovFrameState } from './engine/povPipeline';
export {
  CameraDirector,
  createPovPose,
  type PovCarTelemetry,
  type PovPose,
} from './engine/cameraDirector';
export {
  createCockpitRig,
  type CockpitRig,
  type CockpitUpdateParams,
  type MirrorRivalBlip,
} from './engine/cockpitView';
export {
  createHeadRigOutput,
  HeadRig,
  type HeadRigInput,
  type HeadRigOutput,
} from './animator/headRig';
export { TraumaShake, createShakeOffsets, type ShakeOffsets } from './animator/cameraShake';
export {
  SteeringWheelAnimator,
  computeShiftLedColors,
  DEFAULT_LED_PALETTE,
} from './animator/cockpitAnimator';
export {
  DriverHandsAnimator,
  createHandGripState,
  GRIP_SLIDE_LIMIT_RAD,
  type HandGripState,
} from './animator/handsRig';
export {
  createDriverHands,
  type DriverHandsConfig,
  type DriverHandsRig,
} from './engine/driverHands';
export { solveTwoBoneIK, vec3, type Vec3 } from './math/ik';
export {
  getCockpitProfile,
  type CockpitProfile,
  type CockpitArchetype,
  type SteeringWheelStyle,
  type ClusterTheme,
} from './cockpitProfiles';
