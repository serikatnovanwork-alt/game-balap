/**
 * Modul stabilitas rendering — 4 pendekatan (mirip struktur src/game/pov):
 *  - math/integrity.ts      → deteksi korupsi (FNV-1a) & penjaga numerik (NaN/∞)
 *  - graphics/glbGuard.ts   → validasi wadah glTF 2.0 & degradasi anggun
 *  - engine/assetSentinel.ts→ orkestrasi pipeline aset yang ter-diagnosis
 *  - animator/heroFraming.ts→ jaminan framing kamera showcase
 */
export * from './math/integrity';
export * from './graphics/glbGuard';
export * from './engine/assetSentinel';
export * from './animator/heroFraming';
