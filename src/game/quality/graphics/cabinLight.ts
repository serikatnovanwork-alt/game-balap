/**
 * Pendekatan JURNAL GRAFIKA KOMPUTER — Pencahayaan kabin & exposure lokal.
 * ======================================================================
 * Masalah: interior kokpit (setir, tangan sarung tangan, dasbor) terlalu
 * gelap — nyaris menyatu dengan bayangan. Praktik render interior mobil
 * (film & game: "cabin bounce lighting"):
 *
 *  - Lampu isian (fill light) hangat berjarak dekat di dalam kabin — mensimulasikan
 *    pantulan cahaya dari kaca & permukaan interior (interreflection orde-1).
 *  - "Local exposure lift": material gelap (luminansi rendah) diberi emissive
 *    hangat kecil — setara peningkatan exposure lokal, bukan global, sehingga
 *    langit/aspal di luar tidak ikut pudar.
 *  - Peningkatan envMapIntensity pada material interior — memperkuat kontribusi
 *    IBL (image-based lighting) pada permukaan matte yang menyerap cahaya.
 *
 * Semua perubahan dilakukan pada subtree kokpit saja (scoped), tidak
 * memengaruhi pencahayaan dunia.
 */

import * as THREE from 'three';

/** Ambang luminansi material yang dianggap "gelap" (persepsi: linier-ish). */
const DARK_LUMINANCE = 0.16;

export interface CabinLightingOptions {
  /** Warna lampu isian (default: hangat seperti pantulan interior). */
  lightColor?: number;
  /** Intensitas lampu isian. */
  lightIntensity?: number;
  /** Jarak efektif lampu (meter) — pendek agar tidak bocor ke luar kabin. */
  lightDistance?: number;
  /** Warna emissive untuk material gelap. */
  warmEmissive?: number;
  /** Kekuatan emissive (0..1) untuk material gelap. */
  emissiveLift?: number;
}

function luminanceOf(color: THREE.Color): number {
  // Persepsi luminance (Rec. 709) pada komponen linear
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

/**
 * Terapkan pencahayaan kabin ke subtree kokpit (setir + tangan + dasbor).
 * @returns lampu isian yang dipasang (untuk di-update/di-dispose pemanggil).
 */
export function applyCabinLighting(
  cockpitRoot: THREE.Object3D,
  options: CabinLightingOptions = {},
): THREE.PointLight {
  const {
    lightColor = 0xffd9b4,
    lightIntensity = 2.4,
    lightDistance = 2.8,
    warmEmissive = 0x2a1c12,
    emissiveLift = 0.55,
  } = options;

  // 1. Fill light hangat jarak dekat — terikat pada root (ikut bergerak/miring)
  const fill = new THREE.PointLight(lightColor, lightIntensity, lightDistance, 2.0);
  fill.position.set(0, 1.12, -0.15);
  fill.name = 'CabinFillLight';
  cockpitRoot.add(fill);

  // 2. Local exposure lift untuk material gelap dalam kabin
  const warm = new THREE.Color(warmEmissive);
  cockpitRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      // Lewati material transparan (kaca) — emissive pada kaca terlihat palsu
      if (std.transparent && (std.opacity ?? 1) < 0.9) continue;

      const lum = std.color ? luminanceOf(std.color) : 1;
      if (lum < DARK_LUMINANCE) {
        if (!std.emissive) std.emissive = new THREE.Color(0, 0, 0);
        std.emissive.copy(warm).multiplyScalar(emissiveLift);
        std.needsUpdate = true;
      }
      // 3. Perkuat IBL pada semua material interior
      std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.3);
    }
  });

  return fill;
}

/**
 * Peningkatan kecerahan untuk permukaan cermin analitik: kurangi vignette
 * gelap & angkat palet dasar agar terbaca seperti kaca spion sungguhan.
 */
export const MIRROR_BRIGHTNESS_GAIN = 1.16;
export const MIRROR_VIGNETTE_FLOOR = 0.84;
