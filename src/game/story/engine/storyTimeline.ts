/**
 * Pendekatan ARSITEKTUR ENGINE — Data cerita (screenplay) sebagai kode.
 * ====================================================================
 * Cerita = data murni: bab → shot → pose kamera relatif + narasi + event.
 * Eksekusi dilakukan StorySequencer/StoryDirector — tidak ada logika visual
 * di sini, sehingga screenplay mudah diuji dan diperluas.
 *
 * Pose relatif terhadap mobil hero ('hero') atau dunia ('world'):
 *   o* = posisi kamera, l* = titik pandang, dalam meter.
 */

import type { EasingName } from '../math/timeline';

export interface PoseRel {
  ox: number;
  oy: number;
  oz: number;
  lx: number;
  ly: number;
  lz: number;
  fov?: number;
  roll?: number;
}

export type StoryEvent =
  | { type: 'headlights'; on: boolean }
  | { type: 'cockpit'; visible: boolean }
  | { type: 'cheer'; intensity: number }
  | { type: 'confetti'; count?: number }
  | { type: 'spotlights'; on: boolean }
  | { type: 'theme'; theme: 'day' | 'sunset' | 'night' }
  | { type: 'exposure'; value: number };

export interface HeroMotion {
  /** Sasaran posisi dunia mobil hero selama shot. */
  toX?: number;
  toZ?: number;
  toYaw?: number;
  ease?: EasingName;
}

export interface StoryShot {
  id: string;
  duration: number;
  follow: 'hero' | 'world';
  camera: {
    from: PoseRel;
    to: PoseRel;
    mid?: Partial<PoseRel>;
    ease?: EasingName;
    easeLook?: EasingName;
    handheld?: number;
  };
  narration?: string;
  /** File audio narasi (opsional, diisi oleh pipeline suara). */
  audio?: string;
  hero?: HeroMotion;
  cars?: Array<{ index: number; x: number; z: number; yaw: number }>;
  events?: StoryEvent[];
  fade?: { in?: number; out?: number };
}

export interface ChapterLook {
  exposure: number;
  fogDensity: number;
  fogColor: number;
  /** Filter CSS gradasi warna film (dipasang pada elemen kanvas). */
  gradeCss: string;
}

export interface StoryChapter {
  id: string;
  title: string;
  tagline: string;
  theme: 'day' | 'sunset' | 'night';
  look: ChapterLook;
  shots: StoryShot[];
}

export interface StoryTimeline {
  id: string;
  title: string;
  chapters: StoryChapter[];
  totalDuration: number;
}

const NIGHT: ChapterLook = {
  exposure: 1.05,
  fogDensity: 0.012,
  fogColor: 0x0b1526,
  gradeCss: 'saturate(1.18) contrast(1.1) brightness(0.96) hue-rotate(-6deg)',
};
const GARAGE: ChapterLook = {
  exposure: 1.16,
  fogDensity: 0.006,
  fogColor: 0x241813,
  gradeCss: 'saturate(1.22) contrast(1.12) sepia(0.14) brightness(1.02)',
};
const GOLDEN: ChapterLook = {
  exposure: 1.12,
  fogDensity: 0.008,
  fogColor: 0x3a2418,
  gradeCss: 'saturate(1.26) contrast(1.08) brightness(1.02)',
};
const SUNSET: ChapterLook = {
  exposure: 1.1,
  fogDensity: 0.013,
  fogColor: 0x472420,
  gradeCss: 'saturate(1.32) contrast(1.14) hue-rotate(4deg)',
};
const TENSION: ChapterLook = {
  exposure: 0.98,
  fogDensity: 0.018,
  fogColor: 0x2b1c22,
  gradeCss: 'contrast(1.22) saturate(0.88) brightness(0.94)',
};
const EPIC: ChapterLook = {
  exposure: 1.24,
  fogDensity: 0.01,
  fogColor: 0x52301c,
  gradeCss: 'saturate(1.36) contrast(1.16) brightness(1.05)',
};

function shot(
  id: string,
  duration: number,
  follow: 'hero' | 'world',
  from: PoseRel,
  to: PoseRel,
  extra: Partial<Omit<StoryShot, 'camera' | 'id' | 'duration' | 'follow'>> & {
    ease?: EasingName;
    easeLook?: EasingName;
    handheld?: number;
    mid?: Partial<PoseRel>;
  } = {},
): StoryShot {
  const { ease: e, easeLook: el, handheld: h, mid, ...rest } = extra;
  const camera: StoryShot['camera'] = { from, to };
  if (e) camera.ease = e;
  if (el) camera.easeLook = el;
  if (h !== undefined) camera.handheld = h;
  if (mid) camera.mid = mid;
  return { id, duration, follow, camera, ...rest };
}

const P = (
  ox: number,
  oy: number,
  oz: number,
  lx: number,
  ly: number,
  lz: number,
  fov = 45,
  roll = 0,
): PoseRel => ({ ox, oy, oz, lx, ly, lz, fov, roll });

/* ═══════════════ BAB I — KOTA YANG TAK PERNAH TIDUR ═══════════════ */
const bab1: StoryChapter = {
  id: 'bab1',
  title: 'BAB I',
  tagline: 'Kota yang Tak Pernah Tidur',
  theme: 'night',
  look: NIGHT,
  shots: [
    shot('1.1-udara-kota', 26, 'world', P(80, 42, 210, 135, 0, 252, 52), P(20, 30, 250, 135, 2, 252, 48), {
      ease: 'slowDolly',
      narration: 'Di bawah langit malam kota Horizon, dunia berhenti demi satu hal: balapan.',
      audio: '/audio/story/n1.mp3',
      events: [{ type: 'spotlights', on: true }],
    }),
    shot('1.2-crane-tikungan', 22, 'world', P(-10, 22, 300, 135, 1, 260, 44), P(60, 10, 320, 137, 1, 280, 40), {
      ease: 'easeInOutCubic',
      mid: { oy: 14 },
      narration: 'Setiap sudut sirkuit ini menyimpan cerita. Setiap garis aspal, sebuah sumpah.',
    }),
    shot('1.3-grandstand', 18, 'world', P(30, 6, 330, 136, 4, 262, 40), P(52, 9, 300, 134, 3, 252, 38), {
      ease: 'easeInOutSine',
      handheld: 0.22,
      narration: 'Malam ini, ribuan orang akan datang. Dan satu orang akan mengubah segalanya.',
    }),
    shot('1.4-searchlight', 16, 'world', P(150, 12, 240, 135, 26, 252, 55), P(120, 8, 220, 133, 18, 246, 50), {
      ease: 'easeOutCubic',
      narration: 'Mereka menyebutnya malam para legenda.',
    }),
    shot('1.5-aspal-start', 15, 'world', P(133, 1.2, 226, 135, 0.4, 252, 34), P(135.5, 2.2, 236, 135.5, 0.6, 258, 36), {
      ease: 'easeInOutSine',
      narration: 'Di garis inilah segalanya bermula — dan tidak ada yang pernah sama lagi.',
      audio: '/audio/story/n4.mp3',
    }),
    shot('1.6-pit-malam', 20, 'world', P(108, 5, 250, 135, 1.5, 252, 42), P(118, 3.4, 242, 135, 1.2, 252, 40), {
      ease: 'slowDolly',
      handheld: 0.14,
      narration: 'Inilah kisahnya. Sebelum lampu merah padam.',
    }),
    shot('1.7-judul-terbang', 24, 'world', P(135, 2.6, 214, 135, 2, 252, 38), P(135, 9, 224, 135, 1.6, 252, 34), {
      ease: 'easeOutQuint',
      fade: { out: 0.35 },
      narration: 'Jalan Sang Legenda.',
    }),
  ],
};

/* ═══════════════ BAB II — SANG PENANTANG ═══════════════ */
const bab2: StoryChapter = {
  id: 'bab2',
  title: 'BAB II',
  tagline: 'Sang Penantang',
  theme: 'night',
  look: GARAGE,
  shots: [
    shot('2.1-reveal-orbit', 24, 'hero', P(-7, 2.2, -6, 0, 1, 0, 40), P(6.5, 2.6, -6.5, 0, 1.1, 0, 38), {
      ease: 'slowDolly',
      mid: { oy: 3.4, oz: -9 },
      narration: 'Mereka memanggilnya Sang Penantang. Mesin V8-nya bernyanyi seperti badai yang tenang.',
      audio: '/audio/story/n5.mp3',
      events: [{ type: 'cockpit', visible: false }, { type: 'headlights', on: true }],
    }),
    shot('2.2-velg-dekat', 16, 'hero', P(-3.2, 0.7, -2.6, -0.8, 0.55, -0.4, 30), P(-2.6, 0.9, -3.4, -0.6, 0.6, -0.2, 32), {
      ease: 'easeInOutSine',
      handheld: 0.16,
      narration: 'Setiap lekukan bodinya lahir dari satu keyakinan: kecepatan adalah seni.',
    }),
    shot('2.3-lampu-menyala', 14, 'hero', P(0.4, 0.9, 6.2, 0, 0.95, 0.6, 30), P(0, 1.15, 4.6, 0, 1, 0, 28), {
      ease: 'easeOutCubic',
      narration: 'Dan ketika lampunya menyala, gelap tahu diri.',
    }),
    shot('2.4-tangan-setir', 18, 'hero', P(0.15, 1.28, 0.55, 0, 1.16, -0.4, 40), P(-0.1, 1.24, 0.42, 0, 1.12, -0.5, 38), {
      ease: 'easeInOutSine',
      handheld: 0.3,
      narration: 'Di balik setir, sepasang tangan yang tak pernah gemetar.',
      audio: '/audio/story/n7.mp3',
      events: [{ type: 'cockpit', visible: true }],
    }),
    shot('2.5-kokpit-malam', 16, 'hero', P(0.05, 1.3, 0.3, 0, 1.12, -2.2, 46), P(0, 1.26, 0.15, 0, 1.1, -3, 44), {
      ease: 'easeInOutSine',
      handheld: 0.24,
      narration: 'Pandangan yang sudah hafal setiap tikungan sebelum balapan dimulai.',
    }),
    shot('2.6-belakang-rendah', 18, 'hero', P(0.2, 0.85, -6.4, 0, 1, -0.2, 36), P(-0.4, 1.35, -5.2, 0, 1.05, 0, 34), {
      ease: 'easeInOutCubic',
      narration: 'Dan malam ini, seni itu akan diuji.',
      events: [{ type: 'cockpit', visible: false }],
    }),
    shot('2.7-putar-tinggi', 20, 'hero', P(7, 4.2, 4, 0, 1, 0, 42), P(-5, 5, 6, 0, 1, 0, 40), {
      ease: 'easeInOutSine',
      mid: { oy: 6.2 },
    }),
    shot('2.8-siap', 18, 'hero', P(-2.4, 1.6, 7, 0, 1.1, 0.4, 34), P(2.4, 1.9, 7.4, 0, 1.1, 0.2, 33), {
      ease: 'slowDolly',
      fade: { out: 0.3 },
      narration: 'Sang Penantang menunggu. Dan waktu mulai berdetak.',
    }),
  ],
};

/* ═══════════════ BAB III — DENYUT PADDOCK ═══════════════ */
const bab3: StoryChapter = {
  id: 'bab3',
  title: 'BAB III',
  tagline: 'Denyut Paddock',
  theme: 'sunset',
  look: GOLDEN,
  shots: [
    shot('3.1-kerumunan', 22, 'world', P(120, 8, 300, 135, 2, 252, 44), P(100, 10, 280, 135, 3, 252, 42), {
      ease: 'easeInOutSine',
      narration: 'Denyut paddock. Suara kamera, bendera berkibar, harapan yang berdesir di udara.',
      events: [{ type: 'theme', theme: 'sunset' }, { type: 'cheer', intensity: 0.5 }],
    }),
    shot('3.2-flash-media', 16, 'world', P(150, 3, 260, 135, 1.6, 252, 38), P(142, 2.4, 254, 135, 1.4, 252, 36), {
      ease: 'easeOutCubic',
      handheld: 0.35,
      narration: 'Ratusan lensa menanti satu momen yang layak dikenang.',
    }),
    shot('3.3-rival-tiba', 20, 'world', P(137, 2, 320, 136, 1.2, 262, 42), P(133, 3, 300, 135, 1.4, 256, 40), {
      ease: 'easeInOutCubic',
      narration: 'Para rival berdatangan. Masing-masing membawa mimpi yang sama.',
      cars: [
        { index: 1, x: 133, z: 268, yaw: 3.53 },
        { index: 2, x: 138, z: 274, yaw: 3.53 },
        { index: 3, x: 131, z: 262, yaw: 3.53 },
      ],
    }),
    shot('3.4-bendera', 14, 'world', P(128, 4.5, 246, 135, 6, 250, 40), P(132, 6, 242, 136, 8, 248, 38), {
      ease: 'easeOutQuad',
      narration: 'Bendera-bendera berkibar seperti doa yang tak diucapkan.',
    }),
    shot('3.5-anak-anak', 16, 'world', P(148, 2.2, 244, 135, 1.6, 250, 36), P(144, 2.8, 248, 135, 1.8, 251, 35), {
      ease: 'easeInOutSine',
      handheld: 0.26,
      narration: 'Di antara kerumunan, ada yang datang bukan untuk menonton — tapi untuk percaya.',
    }),
    shot('3.6-hero-paddock', 18, 'hero', P(6, 2.4, 8, 0, 1.1, 0, 40), P(-6, 2.8, 9, 0, 1.1, 0, 38), {
      ease: 'easeInOutCubic',
      narration: 'Dan Sang Penantang berdiri di tengahnya — tenang, siap, sempurna.',
    }),
    shot('3.7-langit-emas', 16, 'world', P(135, 3, 220, 135, 22, 252, 58), P(140, 6, 226, 135, 14, 252, 52), {
      ease: 'easeOutQuint',
    }),
    shot('3.8-peralihan', 18, 'world', P(126, 2.2, 238, 135, 1.4, 252, 36), P(131, 3, 242, 135, 1.4, 252, 35), {
      ease: 'slowDolly',
      fade: { out: 0.3 },
      narration: 'Waktu menuju garis. Dan tidak ada yang bisa menghentikannya.',
    }),
  ],
};

/* ═══════════════ BAB IV — MENUJU GRID ═══════════════ */
const bab4: StoryChapter = {
  id: 'bab4',
  title: 'BAB IV',
  tagline: 'Menuju Grid',
  theme: 'sunset',
  look: SUNSET,
  shots: [
    shot('4.1-ban-aspal', 16, 'hero', P(-2.2, 0.55, -3, -0.6, 0.4, -1, 32), P(-1.6, 0.7, -3.8, -0.4, 0.45, -1.2, 30), {
      ease: 'easeInOutSine',
      handheld: 0.3,
      narration: 'Ban menyentuh aspal hangat. Perjalanan singkat menuju garis takdir.',
      audio: '/audio/story/n12.mp3',
    }),
    shot('4.2-pit-keluar', 22, 'hero', P(-5, 2.2, -7, 0, 1, 2, 42), P(-3.4, 1.8, -5.6, 0, 1, 5, 40), {
      ease: 'easeInOutCubic',
      hero: { toX: 135.6, toZ: 268 },
      narration: 'Pit lane membuka. Dan Sang Penantang meluncur keluar seperti janji yang ditepati.',
    }),
    shot('4.3-tracking-samping', 20, 'hero', P(-6.2, 1.5, -1.5, 0, 1, 2.5, 38), P(-6.4, 1.7, 1.8, 0, 1, 1, 36), {
      ease: 'linear',
      hero: { toX: 136, toZ: 292 },
      narration: 'Setiap meter membawa ribuan jam latihan yang tak pernah terlihat siapa pun.',
    }),
    shot('4.4-helikopter', 22, 'world', P(120, 26, 300, 136, 1, 272, 48), P(150, 22, 288, 136, 1, 280, 46), {
      ease: 'easeInOutSine',
      hero: { toX: 136.4, toZ: 308 },
      narration: 'Dari udara, mobil itu hanyalah satu titik di antara jutaan cahaya.',
    }),
    shot('4.5-depan-rendah', 18, 'hero', P(2.2, 0.9, 8, 0, 0.95, 1, 34), P(-1.8, 1.1, 7, 0, 1, 1, 33), {
      ease: 'easeInOutSine',
      hero: { toX: 136, toZ: 296 },
      narration: 'Tapi bukan untuk mereka yang menunggu.',
    }),
    shot('4.6-kokpit-jalan', 20, 'hero', P(0.06, 1.3, 0.35, 0, 1.12, -3, 48), P(0, 1.28, 0.25, 0, 1.1, -3.4, 46), {
      ease: 'easeInOutSine',
      handheld: 0.34,
      hero: { toX: 135.8, toZ: 280 },
      events: [{ type: 'cockpit', visible: true }],
      narration: 'Dari dalam kokpit, dunia menyempit menjadi satu hal: jalan di depan.',
    }),
    shot('4.7-masuk-grid', 20, 'world', P(128, 4, 300, 135, 1, 258, 42), P(132, 5.5, 286, 135, 1, 254, 40), {
      ease: 'slowDolly',
      hero: { toX: 135, toZ: 254 },
      events: [{ type: 'cockpit', visible: false }],
    }),
    shot('4.8-berhenti', 16, 'hero', P(2.8, 1.7, 7.2, 0, 1.1, 0, 34), P(-2, 1.9, 6.8, 0, 1.1, 0, 33), {
      ease: 'easeOutCubic',
      fade: { out: 0.3 },
      narration: 'Grid start. Tempat semua mimpi berdiri sejajar.',
    }),
  ],
};

/* ═══════════════ BAB V — DETIK YANG ABADI ═══════════════ */
const bab5: StoryChapter = {
  id: 'bab5',
  title: 'BAB V',
  tagline: 'Detik yang Abadi',
  theme: 'sunset',
  look: TENSION,
  shots: [
    shot('5.1-grid-atas', 20, 'world', P(135, 12, 272, 135, 0.8, 252, 40), P(134, 9, 262, 135, 1, 252, 38), {
      ease: 'easeInOutSine',
      narration: 'Detik-detik terakhir selalu terasa paling lama.',
      audio: '/audio/story/n16.mp3',
    }),
    shot('5.2-suspense-mobil', 18, 'hero', P(-4.2, 1.2, -4.5, 0, 1, 0, 32), P(-4.6, 1.5, -3.2, 0, 1, 0, 31), {
      ease: 'slowDolly',
      handheld: 0.2,
    }),
    shot('5.3-penonton-menahan', 16, 'world', P(124, 3.4, 240, 135, 3, 250, 38), P(128, 4, 244, 135, 3.6, 251, 37), {
      ease: 'easeInOutSine',
      narration: 'Napas ditahan di ribuan dada.',
    }),
    shot('5.4-lampu-test', 18, 'world', P(135, 3, 232, 135, 11, 243, 36), P(135, 4, 235, 135, 11, 243, 34), {
      ease: 'easeOutQuad',
      narration: 'Lampu gantry mulai menyala satu per satu.',
    }),
    shot('5.5-tangan-remas', 16, 'hero', P(0.18, 1.26, 0.5, 0, 1.14, -0.45, 38), P(-0.12, 1.24, 0.4, 0, 1.12, -0.5, 36), {
      ease: 'easeInOutSine',
      handheld: 0.42,
      events: [{ type: 'cockpit', visible: true }],
      narration: 'Jari-jari meremas setir. Mesin meraung memanggil.',
    }),
    shot('5.6-roda-bergetar', 14, 'hero', P(-2.6, 0.62, -3.2, -0.8, 0.5, -1, 30), P(-2.2, 0.72, -3.6, -0.6, 0.55, -1, 29), {
      ease: 'linear',
      handheld: 0.5,
    }),
    shot('5.7-wajah-waktu', 18, 'world', P(142, 2, 246, 135, 1.5, 252, 34), P(138, 2.6, 248, 135, 1.6, 252, 33), {
      ease: 'easeInOutCubic',
      narration: 'Inilah batas antara mimpi dan kenyataan.',
      events: [{ type: 'cockpit', visible: false }],
    }),
    shot('5.8-senja-terakhir', 20, 'world', P(135, 6, 214, 135, 3, 252, 46), P(135, 9, 220, 135, 4, 252, 42), {
      ease: 'easeOutQuint',
      fade: { out: 0.3 },
    }),
  ],
};

/* ═══════════════ BAB VI — MENUJU LEGENDA ═══════════════ */
const bab6: StoryChapter = {
  id: 'bab6',
  title: 'BAB VI',
  tagline: 'Menuju Legenda',
  theme: 'day',
  look: EPIC,
  shots: [
    shot('6.1-emas-fajar', 22, 'world', P(100, 18, 220, 135, 2, 252, 50), P(118, 12, 232, 135, 2, 252, 46), {
      ease: 'easeInOutCubic',
      narration: 'Ketika lampu padam, yang tersisa hanyalah keberanian.',
      audio: '/audio/story/n19.mp3',
      events: [{ type: 'theme', theme: 'day' }],
    }),
    shot('6.2-hero-rendah', 18, 'hero', P(-3, 0.9, 7.5, 0, 1, 0, 32), P(3, 1.2, 7.8, 0, 1, 0, 31), {
      ease: 'easeInOutSine',
      narration: 'Satu lintasan. Satu kesempatan.',
    }),
    shot('6.3-putar-final', 22, 'hero', P(8, 3, -4, 0, 1.1, 0, 40), P(-8, 3.6, -4, 0, 1.1, 0, 38), {
      ease: 'easeInOutCubic',
      mid: { oy: 5.2, oz: -7 },
      narration: 'Satu jalan menuju legenda.',
    }),
    shot('6.4-kokpit-napas', 18, 'hero', P(0.05, 1.3, 0.32, 0, 1.12, -3, 46), P(0, 1.27, 0.2, 0, 1.1, -3.6, 44), {
      ease: 'easeInOutSine',
      handheld: 0.28,
      events: [{ type: 'cockpit', visible: true }],
    }),
    shot('6.5-gantry-naik', 22, 'world', P(135, 3, 230, 135, 8, 243, 40), P(135, 14, 236, 135, 2, 252, 44), {
      ease: 'easeOutQuint',
      narration: 'Sekarang, giliranmu.',
      audio: '/audio/story/n21.mp3',
      events: [{ type: 'cockpit', visible: false }, { type: 'cheer', intensity: 1 }],
    }),
    shot('6.6-menuju-lampu', 20, 'world', P(135, 12, 242, 135, 1, 252, 42), P(135, 5, 246, 135, 1, 252, 38), {
      ease: 'holdBreath',
      fade: { out: 0.5 },
      narration: 'Dan ketika lampu merah padam — cerita baru saja dimulai.',
      events: [{ type: 'confetti', count: 160 }],
    }),
  ],
};

function computeTotal(chapters: StoryChapter[]): number {
  let t = 0;
  for (const ch of chapters) for (const s of ch.shots) t += Math.max(0, s.duration);
  return t;
}

const CHAPTERS: StoryChapter[] = [bab1, bab2, bab3, bab4, bab5, bab6];

export const APEX_STORY: StoryTimeline = {
  id: 'jalan-sang-legenda',
  title: 'Jalan Sang Legenda',
  chapters: CHAPTERS,
  totalDuration: computeTotal(CHAPTERS),
};

/** Durasi setiap shot dalam satu array rata (untuk findSegment). */
export function flattenShotDurations(timeline: StoryTimeline): number[] {
  const out: number[] = [];
  for (const ch of timeline.chapters) for (const s of ch.shots) out.push(s.duration);
  return out;
}
