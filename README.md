# Apex Horizon — Balapan Mobil 3D

Game balapan mobil 3D dengan **POV kursi pembalap** (setir + tangan sarung
tangan, dasbor hidup, kaca spion virtual), fisika Simcade, drift, lawan AI,
audio Web Audio, dan Pit Studio AI.

Dokumentasi sistem POV (4 pendekatan: matematika, trik animator, jurnal
grafika komputer, arsitektur engine): [`src/game/pov/README.md`](src/game/pov/README.md)

## ⬇️ Download Game (Windows)

### [👉 Klik di sini untuk mengunduh ApexHorizon.exe (±88 MB)](https://github.com/serikatnovanwork-alt/game-balap/raw/main/release/ApexHorizon.exe)

> **Windows 64-bit · tanpa install · double-click untuk langsung main.**

Cara pakai:
1. Klik link di atas untuk mengunduh `ApexHorizon.exe`
   (alternatif: buka folder [`release/`](release/) lalu klik **Download**).
2. **Double-click** file hasil unduhan — game terbuka di jendela aplikasi.
3. Jika muncul peringatan **Windows SmartScreen**: pilih
   **"Info lainnya" → "Tetap jalankan"** (file belum ditandatangani, wajar
   untuk aplikasi personal).
4. Saat bermain, ada ikon kecil di **system tray** (dekat jam) untuk
   membuka kembali atau keluar dari game.

Fitur: **Mode Cerita sinematik (~15 menit, 6 bab — narasi suara, kartu bab,
letterbox film, color grading)** yang berakhir mulus di grid start · POV kursi
pembalap (setir + tangan sarung tangan, dasbor hidup, kaca spion virtual) ·
fisika Simcade (substepping real-time), drift, lawan AI · audio Web Audio ·
splash studio **SERIKA GAME** saat boot + dashboard responsif.

## Menjalankan (development)

```bash
npm install --legacy-peer-deps
npm run dev        # → http://localhost:3000
```

## Build web

```bash
npm run build      # hasil: dist/ + dist-server/
npm run lint       # type-check
```

## Build Desktop Windows (.exe)

Dua jalur:

| Script | Hasil | Kebutuhan |
|---|---|---|
| `npm run build:portable` | **`release/ApexHorizon.exe`** — satu file portable (game tersemat di dalam exe, ikon tray, jendela app-mode) | Zig via npm (`@zigc/*`), bisa jalan offline |
| `npm run build:exe` | Installer NSIS + portable (Electron) | Unduhan Electron dari GitHub |

`build:portable` adalah jalur yang dipakai untuk rilis: cross-compile launcher
(`desktop/launcher.c`) dengan Zig untuk target `x86_64-windows-gnu`, lalu
seluruh isi `dist/` dikemas ke dalam exe (arsip `APEXPKG`). Pengguna cukup
mengunduh satu file `.exe`, double-click, dan bermain — tanpa install apa pun.

Fitur launcher: server statis lokal (127.0.0.1), jendela aplikasi via
`msedge --app` (fallback Chrome / browser default), ikon tray (Buka/Keluar),
single-instance, dan keluar otomatis saat idle.

## Uji

```bash
npx tsx --test src/game/pov/pov.test.ts src/game/cockpit.test.ts src/game/physics.test.ts src/game/trackMath.test.ts src/game/renderOptimizer.test.ts
```
