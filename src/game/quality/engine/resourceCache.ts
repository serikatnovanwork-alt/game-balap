/**
 * Pendekatan ARSITEKTUR ENGINE — Cache resource mahal.
 * ====================================================
 * Masalah: ganti tema (Siang/Sunset/Malam) membangun ulang env map prosedural
 * (render scene ke cube render target) setiap kali — mahal (ratusan ms di GPU
 * kelas menengah, detik-an di software GL) padahal hasilnya deterministik
 * per kunci (tema × sirkuit).
 *
 * Pola arsitektur: memoize builder → bangun SEKALI per kunci, pakai selamanya.
 * Kontrak: semua resource yang di-cache wajib di-dispose saat engine mati
 * atau context GPU hilang.
 */

export class ResourceCache<K extends string | number, T> {
  private map = new Map<K, T>();

  constructor(private readonly defaultBuild?: (key: K) => T) {}

  /** Ambil dari cache; bila belum ada, bangun (builder per-panggilan meng-override default). */
  get(key: K, build?: (key: K) => T): T {
    const existing = this.map.get(key);
    if (existing !== undefined) return existing;
    const builder = build ?? this.defaultBuild;
    if (!builder) throw new Error('ResourceCache: tidak ada builder');
    const fresh = builder(key);
    this.map.set(key, fresh);
    return fresh;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  /** Buang satu entri (dengan dispose) — mis. saat rebuild paksa / context loss. */
  delete(key: K, dispose: (value: T) => void): void {
    const v = this.map.get(key);
    if (v !== undefined) {
      dispose(v);
      this.map.delete(key);
    }
  }

  get size(): number {
    return this.map.size;
  }

  /** Dispose setiap entri (panggil dispose per resource) lalu kosongkan cache. */
  disposeEach(dispose: (value: T) => void): void {
    for (const v of this.map.values()) dispose(v);
    this.map.clear();
  }
}
