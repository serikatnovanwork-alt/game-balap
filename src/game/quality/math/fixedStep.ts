/**
 * Pendekatan MATEMATIKA — Akumulator fixed-step (substepping).
 * ============================================================
 * Masalah: dt di-clamp ≤ 0,05 s tanpa substep → di bawah 20 fps waktu game
 * melambat (slow-motion), karena hanya satu klip langkah per frame.
 *
 * Solusi klasik simulasi game (Fix Your Timestep, Gaffer on Games):
 *   akumulasi waktu nyata → jalankan N langkah berukuran tetap (fixedDt)
 *   per frame → sisa akumulasi dibawa ke frame berikutnya.
 *
 * Sifat matematis:
 *  - Σ langkah × fixedDt ≈ waktu nyata (selama fps ≥ 1/(maxSteps·fixedDt)),
 *    sehingga game berjalan real-time bahkan di 4 fps sekalipun.
 *  - Setiap langkah fisika menerima dt identik → kestabilan integrator
 *    (syarat ω_n·dt < 1 untuk integrator semi-implisit terpenuhi konsisten).
 *  - Perlindungan spiral of death: bila backlog melebihi kapasitas
 *    (maxSteps), sisa akumulasi dibuang — frame berikutnya mulai bersih
 *    alih-alih mengejar ketertinggalan tanpa henti.
 */

export interface FixedStepConfig {
  /** Ukuran langkah tetap dalam detik (default 50 Hz). */
  fixedDt: number;
  /** Maksimum langkah per frame (default 12 → kapasitas 0,24 s/frame). */
  maxStepsPerFrame: number;
}

export const DEFAULT_FIXED_STEP: FixedStepConfig = {
  fixedDt: 1 / 50,
  maxStepsPerFrame: 12,
};

export class FixedStepAccumulator {
  private accum = 0;
  readonly fixedDt: number;
  readonly maxStepsPerFrame: number;

  constructor(config: Partial<FixedStepConfig> = {}) {
    this.fixedDt = config.fixedDt ?? DEFAULT_FIXED_STEP.fixedDt;
    this.maxStepsPerFrame = config.maxStepsPerFrame ?? DEFAULT_FIXED_STEP.maxStepsPerFrame;
    if (!(this.fixedDt > 0) || !(this.maxStepsPerFrame >= 1)) {
      throw new Error('FixedStepAccumulator: konfigurasi tidak valid');
    }
  }

  /**
   * Masukkan waktu frame (detik) → kembalikan jumlah langkah tetap yang harus
   * dijalankan. Nilai tidak berhingga/negatif diabaikan (penjaga NaN).
   */
  advance(frameDt: number): number {
    if (!Number.isFinite(frameDt) || frameDt <= 0) return 0;
    this.accum += frameDt;

    // Epsilon relatif — pembulatan biner (mis. 0,1 = 5×0,02) tidak boleh
    // menggagalkan langkah yang secara matematis tepat.
    const eps = this.fixedDt * 1e-6;
    let steps = 0;
    while (this.accum >= this.fixedDt - eps && steps < this.maxStepsPerFrame) {
      this.accum -= this.fixedDt;
      steps++;
    }
    if (this.accum < 0 && this.accum > -eps) this.accum = 0;

    // Spiral-of-death protection: buang backlog yang tak tertangani.
    if (steps >= this.maxStepsPerFrame && this.accum > this.fixedDt) {
      this.accum = 0;
    }
    return steps;
  }

  /** Sisa akumulasi saat ini (detik) — untuk pengujian/diagnostik. */
  get remainder(): number {
    return this.accum;
  }

  reset(): void {
    this.accum = 0;
  }
}
