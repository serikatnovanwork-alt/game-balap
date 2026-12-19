# POV "Kursi Pembalap" — Driver's-Seat First-Person View

Sistem Point-of-View (POV) balapan: mata pembalap berada **di dalam kabin**,
dengan setir yang berputar, dasbor hidup, kaca spion yang menampilkan mobil
pengejar, kepala yang menoleh ke apex tikungan, dan getaran kabin yang terasa.

Seluruh implementasi **dipisah menjadi 4 pendekatan**, masing-masing satu
folder:

```
src/game/pov/
├── math/        ← MATEMATIKA
├── animator/    ← TRIK ANIMATOR
├── graphics/    ← JURNAL GRAFIKA KOMPUTER
├── engine/      ← ARSITEKTUR ENGINE
├── cockpitProfiles.ts   (data konfigurasi 100 mobil → 10 arketipe kabin)
└── index.ts             (facade: createPovSystem())
```

Alur data tiap frame (lihat `engine/povPipeline.ts`):

```
Gameplay (RacingEngine)
   │  telemetry + event (tabrakan/kerb/persneling)
   ▼
┌──────────────┐   ┌──────────────┐   ┌───────────────┐
│ 1. SIMULASI  │ → │ 2. ANIMASI   │ → │ 3. PRESENTASI │
│ HeadRig pegas│   │ setir, LED,  │   │ CameraDirector│
│ + trauma     │   │ trauma shake │   │ pose kamera   │
└──────────────┘   └──────────────┘   └───────────────┘
   ▼
Kamera THREE.js + cockpitView (setir, dasbor, spion)
```

---

## 1. `math/` — Matematika

Semua gerak organik berakar pada model matematika murni (pure function,
zero-allocation, aman dipanggi 144× per detik).

| Modul | Konsep | Referensi |
|---|---|---|
| `springs.ts` | ODE massa-redam orde-2 `x'' + 2ζωₙx' + ωₙ²(x−xₜ) = 0`, diintegrasikan **semi-implicit (symplectic) Euler** — error energi ter-bounded, stabil untuk ωₙ·dt < 1 | Fiedler, *Fix Your Timestep!* (2004); Eberly, *Game Physics* (2004) |
| `noise.ts` | **Value noise** kontinu (interpolasi smoothstep Hermite) + **fBm** (fractal Brownian motion) untuk getaran berfrekuensi terkontrol — deterministik, bukan `Math.random()` | Perlin, *An Image Synthesizer*, SIGGRAPH 1985 |
| `easing.ts` | `damp` eksponensial frame-rate independent, `smoothstep`, `easeOutBack` (overshoot), interpolasi sudut wrap-around pada lingkaran S¹ (`lerpAngle`) | Penner, *Programming Macromedia Flash MX*; Holmér, *Frame-rate independent damping* (2023) |
| `steering.ts` | **Geometri Ackermann** (roda dalam lebih tajam: `δ = atan(L/(R∓t/2))`), rasio setir sensitif-kecepatan, torsi self-centering ban | Ackermann (c. 1817); teori *aligning torque* dinamika kendaraan (Milliken & Milliken, *Race Car Vehicle Dynamics*) |
| `harmonics.ts` | Getaran mesin sebagai **deret Fourier** orde mesin: `v(t) = a₁sin(2πf₁t) + a₂sin(2πf₂t)`, frekuensi naik dengan RPM (EV hening) | Fourier (1822); analisis NVH otomotif standar |
| `ik.ts` | **Inverse kinematics dua tulang** analitik (hukum cosinus segitiga root–siku–target) untuk lengan pembalap; vektor pole mengontrol arah tekukan siku; kasus over-reach di-clamp (stretch 0..1) | Craig, *Introduction to Robotics: Mechanics and Planning*, ch. 3 |

## 2. `animator/` — Trik Animator

Prinsip animasi klasik (Thomas & Johnston, *The Illusion of Life: Disney
Animation*, 1981) diterapkan pada kamera & interior:

| Modul | Trik yang dipakai |
|---|---|
| `headRig.ts` | **Anticipation** — mata menoleh ke apex tikungan *sebelum* mobil berbelok (look-to-apex). **Follow-through** — tendangan momentum saat ganti gigi memundurkan badan lalu kembali lembut. **Secondary motion** — napas halus (micro-sway ~2 mm), getaran harmonik mesin, hentakan kerb. Semua lewat pegas orde-2 (slow-in/slow-out otomatis) |
| `cameraShake.ts` | **Trauma shake** ala industri (Eiserloh, *1080 Flavors of Camera Shake*, GDC 2016): game menambah trauma 0..1, magnitudo = trauma² — benturan kecil halus, trauma penuh menggoyang kuat. Lintasan **arcs** (noise fBm, bukan kedut acak), **layers of motion** (oktaf rendah = goyangan badan, oktaf tinggi = getaran gigi) |
| `cockpitAnimator.ts` | **Slow-in / slow-out** pada setir (damping eksponensial + rate limit seperti roda fisik), **overshoot & settle** mikro saat counter-steer, LED shift bar sebagai **anticipation** menuju redline (menyala berurutan sebelum ganti gigi) |
| `handsRig.ts` | **Glued grip + grip slide** — tangan mengikuti setir di posisi 9 & 3 o'clock, lalu titik cengkeraman meluncur ~12° ke bawah rim saat setir mendekati batas putar (pergelangan tidak "patah"). **Overlap/lag** — twist pergelangan memakai sudut setir ter-damp (tangan mengikuti dengan berat). **Breathing** — micro-sway lengan saat menunggu lampu start |

## 3. `graphics/` — Jurnal Grafika Komputer

Teknik rendering yang dikutip langsung dari jurnal/buku teks grafika komputer:

| Modul | Teknik | Referensi |
|---|---|---|
| `windshield.ts` | **Aproksimasi Fresnel Schlick** `F(θ) ≈ F₀ + (1−F₀)(1−cosθ)⁵` dengan F₀ = 0.04 (kaca laminasi IOR ≈ 1.5) + anti-glare sunstrip via smoothstep UV | Schlick, *An Inexpensive BRDF Model for Physically-based Rendering*, CGF 13(3), 1994 |
| `virtualMirror.ts` | Kaca spion **analitik zero-pass** — langit, horizon, aspal menjauh (pemetaan proyektif z = 1/y), marka, dan lampu mobil pengejar dirender prosedural dalam 1 fragmen; tanpa render pass kedua | Teknik environment-proxy mirror era PS2/Xbox; ground-plane proyektif (Blinn, *Me and the (Fake) Sky*, 2001); pendekatan reflektif PBR (Lagarde & de Rousiers, *Moving Frostbite to PBR*, SIGGRAPH 2014) |
| `interiorTextures.ts` | Peta **mikro-surface PBR prosedural** (serat karbon, forged carbon, walnut, brushed metal, pori kulit) — height/bump untuk ilusi detail (Blinn 1978), pasangan metalness-roughness **microfacet** (Cook-Torrance 1982; GGX Walter et al. 2007), sRGB decode + anisotropic filtering | Blinn, *Simulation of Wrinkled Surfaces*, SIGGRAPH 1978; Cook & Torrance, ACM TOG 1982; Walter et al., EGSR 2007 |
| `clusterDisplay.ts` | Klaster instrumen via **dynamic canvas texture** yang diunggah ke GPU maksimal 20 Hz, warna sRGB, anisotropik — desain mengikuti keterbacaan instrumen SAE J211 | Standar rendering linear/sRGB (GPU Gems 2, ch. 26) |

## 4. `engine/` — Arsitektur Engine

Pola struktur engine (Jason Gregory, *Game Engine Architecture*, 3rd ed.;
Nystrom, *Game Programming Patterns*):

| Modul | Pola |
|---|---|
| `povPipeline.ts` | **Update loop berfase tetap** — SIMULASI → ANIMASI → PRESENTASI, urutan deterministik tiap frame (sistem tidak pernah membaca "masa depan"). **Event queue** — hantaman/trauma dari gameplay diantrekan, dieksekusi di awal fase simulasi (bebas glitch order-dependent). Zero-GC hot path |
| `cameraDirector.ts` | **Sistem kamera terpusat** (camera service): pose kursi lokal → pose kamera dunia; "glance behind" (menoleh ke belakang) sebagai spring sudut; look-to-apex; horizon-lock roll. Kamera tidak pernah dipindah instan |
| `cockpitView.ts` | **Scene graph subtree** interior (parent-child THREE.Group yang ikut transform sasis), **data-driven flyweight** (100 mobil berbagi 10 profil arketipe), **resource lifecycle** (geometry/material dicatat → `dispose()`), kebijakan shadow batch-friendly |
| `driverHands.ts` | Tangan & lengan pembalap: geometri prosedural (kepalan + 4 jari melengkung di rim + ibu jari + manset aksen), tangan mengikuti transform setir (grip = matrix setir × titik rim), lengan dirakit tiap frame dengan **IK dua tulang** (`math/ik.ts`) dari jangkar bahu di kursi |

---

## Cara Pakai (integrasi ke RacingEngine)

```ts
import { createPovSystem, createCockpitRig } from './pov';

const pov = createPovSystem();
const cockpit = createCockpitRig(spec);

// tiap frame:
const frame = pov.update(cockpitProfile, telemetry, /* shockScale */ 0.18);
camera.position.set(frame.pose.eyeX + frame.pose.shakeX, ...);
camera.lookAt(frame.pose.lookX, frame.pose.lookY, frame.pose.lookZ);
cockpit.update({ steerAngle: frame.pose.wheelVisualAngleRad, ... });

// gameplay → POV:
pov.addImpact(collision.intensity);  // tendangan kepala + trauma
pov.addTrauma(0.12);                 // getaran halus (kerb, near-miss)
```

Mode kamera default balapan adalah **`cockpit` (POV PEMBALAP)** — tekan `C`
untuk berpindah ke chase/hood. Tombol "tengok belakang" di mode POV tidak
memindahkan kamera: kepala pembalap yang menoleh (glance spring).

## Uji

```bash
npx tsx --test src/game/pov/pov.test.ts src/game/cockpit.test.ts
```
