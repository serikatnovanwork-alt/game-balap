# Apex Horizon — Balapan Mobil 3D

Game balapan mobil 3D dengan **POV kursi pembalap** (setir + tangan sarung
tangan, dasbor hidup, kaca spion virtual), fisika Simcade, drift, lawan AI,
audio Web Audio, dan Pit Studio AI.

Dokumentasi sistem POV (4 pendekatan: matematika, trik animator, jurnal
grafika komputer, arsitektur engine): [`src/game/pov/README.md`](src/game/pov/README.md)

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
