/**
 * =============================================================================
 *  POV / MATEMATIKA — Sistem Pegas Massa-Redam (Spring-Mass-Damper) 2nd Order
 * =============================================================================
 *
 *  Model ODE orde dua untuk seluruh gerak organik POV (kepala, setir, kamera):
 *
 *      x'' + 2 * ζ * ω_n * x' + ω_n² * (x - x_target) = 0
 *
 *  dengan:
 *      ω_n  = frekuensi alami (rad/s)   — "kekakuan" pegas
 *      ζ    = damping ratio (0..1)      — ζ < 1 underdamped (mantul),
 *                                        ζ = 1 critically damped (ideal untuk
 *                                        kamera/kepala: cepat tapi tak mantul),
 *                                        ζ > 1 overdamped.
 *
 *  Integrasi memakai SEMI-IMPLICIT (SYMLECTIC) EULER:
 *      v_{t+1} = v_t + a_t * dt
 *      x_{t+1} = x_t + v_{t+1} * dt     ← memakai v yang SUDAH di-update
 *
 *  Sifat symplectic: memetakan volume phase-space, error energi ter-bounded,
 *  jadi pegas tidak pernah "meledak" meski dt naik-turun (30–144 Hz) selama
 *  syarat stabilitas ω_n · dt < 1 terpenuhi (selalu benar untuk rig kamera
 *  dengan ω_n ≤ 30 pada frame ≥ 25 fps).
 *  Referensi: Glenn Fiedler, "Fix Your Timestep!" (2004); David Eberly,
 *  "Game Physics" (2004).
 */

export interface SpringTuning {
  /** Frekuensi alami ω_n (rad/s), biasanya 5..30 untuk rig kamera/kepala */
  omegaN: number;
  /** Rasio redam ζ. 0.8–0.95 terasa hidup namun tetap terkontrol */
  dampingRatio: number;
}

export interface SpringState {
  pos: number;
  vel: number;
}

export function createSpringState(initial = 0): SpringState {
  return { pos: initial, vel: 0 };
}

/**
 * Satu langkah integrasi symplectic Euler pada 1-DOF spring.
 * `state` di-mutasi in-place (zero allocation untuk game loop).
 */
export function stepSpring(state: SpringState, target: number, tuning: SpringTuning, dt: number): number {
  const dtc = Math.max(1e-4, Math.min(0.05, dt));
  const wn2 = tuning.omegaN * tuning.omegaN;
  const twoZetaWn = 2 * tuning.dampingRatio * tuning.omegaN;
  const acc = wn2 * (target - state.pos) - twoZetaWn * state.vel;
  state.vel += acc * dtc;
  state.pos += state.vel * dtc;
  return state.pos;
}

/**
 * Alpha untuk smoothing eksponensial yang setara dengan pegas critically damped:
 *   alpha = 1 - exp(-lambda * dt),  lambda ≈ ω_n (karena ζ = 1).
 * Dipakai animator untuk follow-target yang tidak boleh mantul sama sekali.
 */
export function criticallyDampedAlpha(omegaN: number, dt: number): number {
  return 1 - Math.exp(-Math.max(1e-4, Math.min(0.05, dt)) * omegaN);
}

/**
 * Impulse satu-langkah: menambah kecepatan pegas (mis. tendangan persneling,
 * hantaman tabrakan, hentakan kerb) tanpa langsung memindahkan posisi —
 * inilah "anticipation & follow-through" secara matematis.
 */
export function applySpringImpulse(state: SpringState, impulse: number): void {
  state.vel += impulse;
}
