/**
 * Pendekatan JURNAL GRAFIKA KOMPUTER — Validasi wadah glTF & degradasi anggun.
 * ============================================================================
 * Praktik yang diikuti (spesifikasi industri grafika komputer):
 *  - glTF 2.0 Specification (Khronos): wadah GLB harus diawali magic 'glTF',
 *    little-endian, versi 2, dan panjang terdeklarasi pada byte 8..12 harus
 *    sama dengan ukuran file aktual — indikator paling awal & termurah untuk
 *    byte terpotong/tergadai (kasus race condition I/O).
 *  - Chunk pertama wadah GLB harus bertipe 'JSON' (spesifikasi §4.4) — tanda
 *    struktur inti masih utuh sebelum kita membayar biaya parse mesh.
 *  - "Graceful degradation" (Fernando, GPU Gems): bila aset gagal validasi,
 *    JANGAN hancur — kembalikan kejelasan status sehingga pipeline memilih
 *    bentuk prosedural (fallback) alih-alih menyembunyikan objek diam-diam.
 */

export interface GlbVerdict {
  ok: boolean;
  reason?: string;
  declaredLength?: number;
  actualLength?: number;
}

const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian
const CHUNK_JSON = 0x4e4f534a; // 'JSON' little-endian

/**
 * Validasi struktural wadah GLB (tanpa mem-parse mesh — murah & deterministik).
 * @param bytes seluruh byte file .glb
 */
export function validateGlbContainer(bytes: Uint8Array): GlbVerdict {
  const actualLength = bytes.length;
  if (actualLength < 20) {
    return { ok: false, reason: `GLB terlalu pendek (${actualLength} byte, minimal 20)`, actualLength };
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const magic = dv.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    return { ok: false, reason: 'Magic header bukan \'glTF\' — byte tergadai/terpotong', actualLength };
  }

  const version = dv.getUint32(4, true);
  if (version !== 2) {
    return { ok: false, reason: `Versi glTF ${version} tidak didukung (harus 2)`, actualLength };
  }

  const declaredLength = dv.getUint32(8, true);
  if (declaredLength !== actualLength) {
    return {
      ok: false,
      reason: `Panjang terdeklarasi ${declaredLength} ≠ aktual ${actualLength} — byte tidak utuh`,
      declaredLength,
      actualLength,
    };
  }

  // Chunk header pertama (offset 12): length u32 + type u32
  const chunk0Len = dv.getUint32(12, true);
  const chunk0Type = dv.getUint32(16, true);
  if (chunk0Type !== CHUNK_JSON) {
    return { ok: false, reason: 'Chunk pertama bukan JSON — struktur glTF rusak', declaredLength, actualLength };
  }
  if (20 + chunk0Len > actualLength) {
    return { ok: false, reason: 'Chunk JSON melampaui ukuran file', declaredLength, actualLength };
  }

  return { ok: true, declaredLength, actualLength };
}
