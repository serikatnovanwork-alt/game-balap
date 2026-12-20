/**
 * Pendekatan TRIK ANIMATOR — Cue countdown sinematik.
 * ==================================================
 * "Showmanship": lampu start saja kurang dramatis. Game balap komersial
 * menampilkan angka besar 3-2-1-GO yang mem-pop tepat pada ketukan lampu.
 * Model cue dipisah sebagai logika murni (teruji), presentasi React
 * (CountdownOverlay) cukup merender hasilnya.
 */

export interface CountdownCue {
  visible: boolean;
  text: string;
  phase: 'count' | 'go';
}

const HIDDEN: CountdownCue = { visible: false, text: '', phase: 'count' };

/**
 * Petakan langkah countdown engine ke cue visual.
 * Kontrak engine: step 0 = tersembunyi, 1..5 = lampu merah menyala
 * berurutan, 6 = GO!. Angka besar tampil pada 3 hitungan terakhir.
 */
export function computeCountdownCue(step: number): CountdownCue {
  if (!Number.isFinite(step) || step <= 0) return HIDDEN;
  if (step >= 6) return { visible: true, text: 'GO!', phase: 'go' };
  if (step >= 3) return { visible: true, text: String(6 - step), phase: 'count' };
  return HIDDEN;
}
