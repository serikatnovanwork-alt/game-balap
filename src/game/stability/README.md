# Perbaikan Stabilitas Rendering — 4 Pendekatan Terpisah

## Gejala (dari .exe di mesin pengguna)

Menu menampilkan: mobil showcase **hilang**, "band hitam berbintik" di atas,
pola segitiga aneh di tanah — padahal UI HTML normal. Uji ulang build produksi
di browser headless menunjukkan scene **sempurna**, sehingga akar masalah bukan
di rendering, melainkan di **transport aset**.

## Akar Masalah

`desktop/launcher.c` lama memakai **satu handle file untuk semua thread HTTP**
dengan `SetFilePointerEx` + `ReadFile`. Posisi baca file adalah *state yang
dibagikan*: saat browser memuat GLB **paralel** (6 koneksi), thread saling
menggeser posisi baca → byte file tergadai. Urutan pemuatan menjelaskan pola
gejala: HTML/CSS/JS kecil dimuat lebih dulu (sedikit konkurensi → utuh), GLB
besar dimuat berkelompok paralel → hancur berat. Byte GLB yang teracak
menghasilkan mesh sampah ("bintik") atau scene kosong ("mobil hilang").

---

## 1. Matematika — `math/integrity.ts`

Deteksi korupsi & penjaga numerik:

- **Checksum FNV-1a 64-bit** (h₀=0xcbf2_9ce4_8422_2325, hᵢ₊₁=(hᵢ⊕bᵢ)·0x100000001B3 mod 2⁶⁴)
  — hash murah untuk jejak integritas byte di log diagnostik.
- **Penjaga isFinite** untuk vektor/sudut: NaN/∞ bersifat *absorbing* dalam
  matriks (NaN·x=NaN); satu NaN pada posisi kamera meracuni matriks view dan
  memproyeksikan segitiga sembarang — persis gejala "pola segitiga".
- `clampFinite`, `sanitizeVec3`, `safeAngle` — pertahanan per-komponen.

## 2. Jurnal Grafika Komputer — `graphics/glbGuard.ts`

Praktik standar grafika yang diikuti:

- **glTF 2.0 Specification (Khronos)**: validasi wadah GLB — magic `glTF`,
  versi 2, **panjang terdeklarasi == ukuran aktual** (indikator termurah byte
  terpotong/tergadai), chunk pertama bertipe `JSON`.
- **Graceful degradation** (GPU Gems): aset gagal validasi → status jelas +
  fallback prosedural yang terlihat, bukan objek hilang diam-diam.
- Perbaikan shadow map: `PCFSoftShadowMap` (dihapus di versi three ini) →
  `PCFShadowMap` standar dengan bias yang sudah di-tune.

## 3. Arsitektur Engine — `engine/assetSentinel.ts` + `desktop/launcher.c`

- **FIX AKAR**: launcher kini **membaca seluruh arsip ke memori sekali saat
  startup** (buffer immutable) dan menyajikan HTTP dari RAM — tidak ada lagi
  handle file yang dibagikan antar thread → race pointer-posisi-file musnah.
- **Pipeline aset ter-diagnosis**: `fetch → validasi wadah → parse`. Kegagalan
  yang dulu *silent* (mesh sampah ter-render) menjadi *loud* (error jelas +
  fallback prosedural terlihat).
- **Jaring pengaman**: GLB "valid" tapi tanpa mesh tidak boleh menggantikan
  mobil prosedural (dulu: prosedural disembunyikan → mobil hilang total).

## 4. Trik Animator — `animator/heroFraming.ts`

"The show must go on" — kamera showcase tidak boleh pernah menampilkan
pemandangan rusak:

- **Hero shot terjamin**: orbit 7,4 m + tinggi 1,9 ± 0,22 m di-clamp; komposisi
  *hero offset* (mobil di kanan-tengah, panel garasi di kiri) dipusatkan di satu
  fungsi.
- **Normalisasi sudut** orbit (mod 2π) — tidak melompat setelah idle lama.
- **Pose darurat**: bila target tidak berhingga, kamera kembali ke pose hero
  default yang artistik, bukan melayang ke view yang rusak.
- Shadow snapping di-skip saat posisi pemain tidak berhingga.

## Pengujian

`stability.test.ts` — 11 tes: vektor uji FNV-1a vs referensi BigInt, validasi
GLB (panjang terdeklarasi ≠ aktual, magic salah, terpotong, chunk bukan JSON),
penjaga numerik, dan framing hero (pose normal, target NaN → pose darurat,
orbit ∞ tidak bocor).
