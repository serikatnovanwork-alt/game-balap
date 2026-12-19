/**
 * Pendekatan ARSITEKTUR ENGINE — Sentinel pipeline aset.
 * ======================================================
 * Lapisan orkestrasi yang memasang penjaga matematis + validasi grafika ke
 * dalam pipeline pemuatan aset GLB (mobil & sirkuit):
 *
 *  - Muat byte mentah lebih dulu (fetch), validasi wadah glTF, baru parse.
 *    Urutan ini mengubah kegagalan yang SILENT (mesh hilang diam-diam / data
 *    sampah ter-render) menjadi kegagalan yang TERDETEKSI dan ter-diagnosis.
 *  - Kebijakan degradasi anggun: bila aset tidak valid → lempar error yang
 *    jelas sehingga pemanggil memakai fallback prosedural yang TERLIHAT,
 *    bukan menyembunyikan objek (akar gejala "mobil hilang tanpa bekas").
 *  - Semua kejadian dicatat dengan checksum FNV-1a (jejak untuk debugging
 *    lapangan — cukup bandingkan checksum di log pengguna dengan build kita).
 */

import { validateGlbContainer } from '../graphics/glbGuard';
import { fnv1a64Hex } from '../math/integrity';

export interface GlbLoadReport {
  url: string;
  bytes: number;
  checksum: string;
  ok: boolean;
  reason?: string;
}

type ReportListener = (report: GlbLoadReport) => void;
const listeners = new Set<ReportListener>();

/** Dengarkan laporan sentinel (dipakai HUD/diagnostik & pengujian). */
export function onGlbLoadReport(listener: ReportListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(report: GlbLoadReport): void {
  for (const l of listeners) l(report);
  if (!report.ok) {
    console.warn(
      `[Aset] GLB ditolak: ${report.url} — ${report.reason} ` +
        `(checksum=${report.checksum}, ${report.bytes} byte) → memakai fallback prosedural`,
    );
  }
}

/**
 * Unduh + validasi satu file GLB. Melempar Error dengan diagnosis lengkap
 * bila byte tidak utuh — pemanggil WAJIB punya jalur fallback yang terlihat.
 */
export async function fetchValidatedGlb(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    emit({ url, bytes: 0, checksum: '-', ok: false, reason: `HTTP ${res.status}` });
    throw new Error(`Gagal mengunduh GLB ${url}: HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const checksum = fnv1a64Hex(bytes);
  const verdict = validateGlbContainer(bytes);
  if (!verdict.ok) {
    emit({ url, bytes: bytes.length, checksum, ok: false, reason: verdict.reason });
    throw new Error(`GLB tidak valid (${url}): ${verdict.reason}`);
  }
  emit({ url, bytes: bytes.length, checksum, ok: true });
  return buf;
}
