import * as THREE from 'three';
import { RacingAudio } from './audio';
import { getLuxuryCarById, LUXURY_CARS } from './carCatalog';
import { createSportsCar, type CarRig } from './carModel';
import { buildCircuitEnvironment, type CircuitEnvironment } from './circuitScene';
import {
  createCockpitRig,
  createPovSystem,
  type CockpitRig,
  type MirrorRivalBlip,
  type PovCarTelemetry,
  type PovSystem,
} from './pov';
import { RaceEffectsPool } from './particles';
import {
  computeAiInput,
  computeStandings,
  createCarState,
  MAX_RPM,
  MAX_SPEED_MS,
  resetCarToTrack,
  resolveCarCollisions,
  spawnGridPositions,
  stepCarPhysics,
  type CarState,
} from './physics';
import { FixedStepAccumulator } from './quality/math/fixedStep';
import { ResourceCache } from './quality/engine/resourceCache';
import { applyCabinLighting } from './quality/graphics/cabinLight';
import {
  computeTexelSnappedShadowCoords,
  DynamicResolutionController,
  type SnappedShadowCoords,
} from './renderOptimizer';
import {
  buildProceduralEnvMap,
  createProceduralTextures,
  type EnvMapHandle,
  type ProceduralTextures,
} from './textures';
import { buildTrackData } from './trackMath';
import { computeHeroCameraPose, computeHeroInitialPose } from './stability/animator/heroFraming';
import {
  AI_ROSTER,
  CAR_COLORS,
  type CameraMode,
  type GamePhase,
  type HudSnapshot,
  type InputState,
  type RaceConfig,
  type TrackData,
} from './types';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RacingEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private resizeObserver: ResizeObserver | null = null;
  private drs: DynamicResolutionController;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private lastDpr = 1;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private circuit: CircuitEnvironment;
  private cockpit: CockpitRig;
  private effects: RaceEffectsPool;
  private audio: RacingAudio;
  private currentEnvMap: EnvMapHandle | null = null;
  private appliedEnvTheme: RaceConfig['theme'] | null = null;

  private onTrackChange?: (track: TrackData) => void;
  public track: TrackData;
  private cars: CarState[] = [];
  private rigs: CarRig[] = [];

  private config: RaceConfig = {
    playerCarId: LUXURY_CARS[0].id,
    playerColorId: 'factory',
    circuitId: 'apex-gp',
    totalLaps: 3,
    theme: 'sunset',
  };

  private phase: GamePhase = 'title';
  private countdownTimer = 0;
  /** Mode sinematik (cerita) — kamera & dunia dikendalikan StoryDirector. */
  private cinematicMode = false;
  private cinematicTickCb: ((dt: number) => void) | null = null;
  private cinematicForceLights = false;
  private savedExposure = 1;
  private savedFog: THREE.Fog | THREE.FogExp2 | null = null;
  /** MATEMATIKA: akumulator substepping fisika (quality/math/fixedStep). */
  private simSteps = new FixedStepAccumulator({ fixedDt: 1 / 50, maxStepsPerFrame: 12 });
  /** ARSITEKTUR: cache env map per (tema, instans sirkuit) — bangun sekali, pakai selamanya. */
  private envCache = new ResourceCache<string, EnvMapHandle>();
  /** Nomor seri instans sirkuit — bagian kunci cache env. */
  private circuitSerial = 0;
  private countdownStep = 0;
  private raceTimeMs = 0;
  private cameraMode: CameraMode = 'cockpit';

  private bannerText: string | null = null;
  private bannerKind: 'info' | 'warning' | 'best' | 'drift' | null = null;
  private bannerTimer = 0;

  private hitstopTimer = 0;
  private orbitAngle = 0.55;
  private timeSec = 0;
  private smokeAccum = 0;
  private skidAccum = 0;
  private hudAccum = 0;
  private playerPrevThrottle = false;
  private backfireAudioCooldown = 0;
  private crowdSurge = 0;

  // ── POV "kursi pembalap" — pipeline terpisah per pendekatan (src/game/pov) ──
  // math + animator + graphics + engine bekerja sama lewat satu PovSystem.
  private camPos = new THREE.Vector3(0, 5, 10);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camFov = 60;
  private pov: PovSystem = createPovSystem();
  private povTelemetry: PovCarTelemetry = {
    x: 0,
    z: 0,
    yaw: 0,
    speedMs: 0,
    maxSpeedMs: MAX_SPEED_MS,
    lateralSpeed: 0,
    steerAngle: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    rpmNorm: 0,
    nitroActive: false,
    drifting: false,
    onKerb: false,
    didShift: false,
    shiftDirection: 0,
    lookBack: false,
    dt: 1 / 60,
    timeSec: 0,
  };
  private playerPrevGear = 1;
  private playerDidShift = false;
  private playerShiftDir: 1 | -1 | 0 = 0;
  private playerTravelDist = 0;

  // Scratch vectors (zero GC in loop)
  private _vDesiredPos = new THREE.Vector3();
  private _vDesiredLook = new THREE.Vector3();
  private _vWorldWheel = new THREE.Vector3();
  private _vRight = new THREE.Vector3();
  private _vFwd = new THREE.Vector3();
  private _mirrorRival0: MirrorRivalBlip = { lateralX: 0, distBehind: 60, active: 0 };
  private _mirrorRival1: MirrorRivalBlip = { lateralX: 0, distBehind: 60, active: 0 };
  private _snappedShadow: SnappedShadowCoords = {
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    lightX: 0,
    lightY: 0,
    lightZ: 0,
  };

  private input: InputState = {
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    nitro: false,
    lookBack: false,
  };
  private touchInput: Partial<InputState> = {};

  private frameId = 0;
  private lastTime = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onTrackChange?: (track: TrackData) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onTrackChange = onTrackChange;
    this.isSoftwareGl = detectSoftwareGl();

    // Adaptive Dynamic Resolution Scaling (EWMA + PID): caps desktop DPR intelligently & scales smoothly under GPU load
    const nativeDpr = window.devicePixelRatio || 1;
    this.drs = new DynamicResolutionController({
      targetFps: 60,
      minScale: 0.65,
      maxScale: this.isSoftwareGl ? 1.0 : Math.min(nativeDpr, 1.35),
      initialScale: this.isSoftwareGl ? 1.0 : Math.min(nativeDpr, 1.15),
      cooldownMs: 900,
    });

    // Direct hardware MSAA WebGLRenderer with fast swap-chain presentation (preserveDrawingBuffer: false)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x0b0d12, 1);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    // PCFSoftShadowMap sudah dihapus pada versi three ini (hanya memicu warning);
    // PCFShadowMap standar + bias yang di-tune di circuitScene sudah memadai.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'race-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.22, 1250);
    this.syncViewportSize(true);

    // Track, PBR procedural textures, circuit architecture, cockpit interior, pooled effects, audio
    this.track = buildTrackData(this.config.circuitId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.circuitSerial++;
    this.circuit = buildCircuitEnvironment(
      this.scene,
      this.track,
      this.textures,
      this.isSoftwareGl,
      maxAniso,
      this.config.circuitId,
    );
    this.cockpit = createCockpitRig(getLuxuryCarById(this.config.playerCarId));
    this.scene.add(this.cockpit.root);
    this.effects = new RaceEffectsPool(this.scene, this.textures.softParticle);
    this.audio = new RacingAudio();

    this.spawnRacers();
    this.applyThemeWithEnv(true);
    this.updateCameraInstantForTitle();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners (including ResizeObserver so iframe/fullscreen transitions never clip the canvas)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.syncViewportSize(false);
      });
      this.resizeObserver.observe(container);
    }
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    document.body.dataset.state = 'title';
    this.pushHudSnapshot();

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private applyThemeWithEnv(forceRebuildEnv = false): void {
    const skyTex = this.circuit.applyTheme(this.config.theme, this.scene);
    // ARSITEKTUR (quality/engine/resourceCache): env map di-cache per
    // (tema, instans sirkuit) — ganti tema tidak membangun ulang cube render
    // target; forceRebuildEnv memaksa bangun ulang entri tersebut.
    const cacheKey = `${this.config.theme}|${this.circuitSerial}`;
    if (forceRebuildEnv && this.envCache.has(cacheKey)) {
      this.envCache.delete(cacheKey, (h) => h.dispose());
    }
    const nextEnv = this.envCache.get(cacheKey, () =>
      buildProceduralEnvMap(this.renderer, this.config.theme, skyTex),
    );
    this.currentEnvMap = nextEnv;
    this.appliedEnvTheme = this.config.theme;
    this.scene.environment = nextEnv.texture;

    this.renderer.toneMappingExposure =
      this.config.theme === 'night' ? 1.12 : this.config.theme === 'sunset' ? 1.08 : 1.06;
    this.cockpit.setTheme(this.config.theme);
    this.circuit.setShowroomMode(this.phase === 'title');
  }

  private renderScene(): void {
    this.syncViewportSize(false);
    this.renderer.render(this.scene, this.camera);
  }

  private resolvePlayerColors(): { hex: string; accentHex: string } {
    const spec = getLuxuryCarById(this.config.playerCarId);
    if (this.config.playerColorId === 'factory') {
      return { hex: spec.defaultColorHex, accentHex: spec.defaultAccentHex };
    }
    const swatch = CAR_COLORS.find((c) => c.id === this.config.playerColorId);
    if (swatch) {
      return { hex: swatch.hex, accentHex: swatch.accentHex };
    }
    return { hex: spec.defaultColorHex, accentHex: spec.defaultAccentHex };
  }

  private spawnRacers(): void {
    for (const r of this.rigs) {
      r.dispose();
      this.scene.remove(r.root);
    }
    this.rigs = [];
    this.cars = [];

    const playerSpec = getLuxuryCarById(this.config.playerCarId);
    this.audio.setCarProfile(playerSpec.engineSound);
    const playerColors = this.resolvePlayerColors();
    this.cockpit.setCarSpec(playerSpec, playerColors.hex, playerColors.accentHex);
    this.cockpit.setTheme(this.config.theme);
    this.pov.reset();
    const grid = spawnGridPositions(this.track, 6);
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // Pick 5 varied luxury rival cars for the grid
    const rivalPoolIds = ['car-053', 'car-017', 'car-005', 'car-002', 'car-037'];
    const alternateColor = CAR_COLORS.find((c) => c.hex.toLowerCase() !== playerColors.hex.toLowerCase()) ?? CAR_COLORS[1];

    const roster = [
      {
        id: 'player',
        name: 'ANDA',
        color: playerColors.hex,
        accent: playerColors.accentHex,
        isPlayer: true,
        skill: 1.0,
        spec: playerSpec,
      },
      ...AI_ROSTER.map((a, idx) => {
        const aiSpec = getLuxuryCarById(rivalPoolIds[idx % rivalPoolIds.length]);
        const sameColor = a.color.toLowerCase() === playerColors.hex.toLowerCase();
        return {
          ...a,
          color: sameColor ? alternateColor.hex : a.color,
          accent: sameColor ? alternateColor.accentHex : a.accent,
          isPlayer: false,
          spec: aiSpec,
        };
      }),
    ];

    roster.forEach((entry, idx) => {
      const slot = grid[idx];
      const car = createCarState({
        id: entry.id,
        name: entry.name,
        color: entry.color,
        accent: entry.accent,
        isPlayer: entry.isPlayer,
        aiSkill: entry.skill,
        topSpeedMult: entry.spec.topSpeedMult,
        accelMult: entry.spec.accelMult,
        handlingMult: entry.spec.handlingMult,
        nitroMult: entry.spec.nitroMult,
        x: slot.x,
        z: slot.z,
        yaw: slot.yaw,
        laneOffset: slot.laneOffset,
        sampleIndex: slot.sampleIndex,
      });
      this.cars.push(car);

      const rig = createSportsCar({
        color: entry.color,
        accent: entry.accent,
        textures: this.textures,
        isPlayer: entry.isPlayer,
        isSoftwareGl: this.isSoftwareGl,
        modelKey: entry.spec.modelKey,
        finish: entry.spec.finish,
        rimFinish: entry.spec.rimFinish,
        maxAnisotropy,
      });
      rig.root.position.set(car.x, 0, car.z);
      rig.root.rotation.y = car.yaw;
      this.scene.add(rig.root);
      this.rigs.push(rig);
    });
  }

  private resetRacersToGrid(): void {
    if (this.rigs.length !== 6 || this.cars.length !== 6) {
      this.spawnRacers();
      return;
    }
    const grid = spawnGridPositions(this.track, 6);
    for (let i = 0; i < this.cars.length; i++) {
      const prev = this.cars[i];
      const slot = grid[i];
      const fresh = createCarState({
        id: prev.id,
        name: prev.name,
        color: prev.color,
        accent: prev.accent,
        isPlayer: prev.isPlayer,
        aiSkill: prev.aiSkill,
        topSpeedMult: prev.topSpeedMult,
        accelMult: prev.accelMult,
        handlingMult: prev.handlingMult,
        nitroMult: prev.nitroMult,
        x: slot.x,
        z: slot.z,
        yaw: slot.yaw,
        laneOffset: slot.laneOffset,
        sampleIndex: slot.sampleIndex,
      });
      this.cars[i] = fresh;
      const rig = this.rigs[i];
      rig.root.visible = true;
      rig.root.position.set(fresh.x, 0, fresh.z);
      rig.root.rotation.y = fresh.yaw;
    }
  }

  private rebuildCircuit(): void {
    this.scene.remove(this.circuit.group);
    this.circuit.dispose();

    this.track = buildTrackData(this.config.circuitId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.circuitSerial++;
    this.circuit = buildCircuitEnvironment(
      this.scene,
      this.track,
      this.textures,
      this.isSoftwareGl,
      maxAniso,
      this.config.circuitId,
    );
    this.effects.clearAll();
    this.spawnRacers();
    this.applyThemeWithEnv(true);
    this.updateCameraInstantForTitle();
    this.onTrackChange?.(this.track);
  }

  // ══════════════ API sinematik (mode cerita — story/engine) ══════════════

  public setCinematicMode(on: boolean): void {
    if (on === this.cinematicMode) return;
    this.cinematicMode = on;
    if (on) {
      this.savedExposure = this.renderer.toneMappingExposure;
      this.savedFog = this.scene.fog;
    } else {
      this.renderer.toneMappingExposure = this.savedExposure;
      this.scene.fog = this.savedFog;
      this.cinematicForceLights = false;
      this.cockpit.root.visible = false;
      if (this.rigs[0]) this.rigs[0].root.visible = true;
    }
  }

  public setCinematicTick(cb: ((dt: number) => void) | null): void {
    this.cinematicTickCb = cb;
  }

  public setCinematicCamera(pose: {
    px: number; py: number; pz: number;
    lx: number; ly: number; lz: number;
    fov: number; roll: number;
  }): void {
    this.camera.up.set(Math.sin(pose.roll), Math.cos(pose.roll), 0);
    this.camera.position.set(pose.px, pose.py, pose.pz);
    this.camera.lookAt(pose.lx, pose.ly, pose.lz);
    this.camFov = pose.fov;
    if (Math.abs(this.camera.fov - pose.fov) > 0.01) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  public setCinematicLights(force: boolean): void {
    this.cinematicForceLights = force;
  }

  public setStoryExposure(v: number): void {
    if (Number.isFinite(v)) this.renderer.toneMappingExposure = v;
  }

  public setStoryFog(density: number, color: number): void {
    const d = Number.isFinite(density) ? density : 0.01;
    const c = Number.isFinite(color) ? color : 0x101418;
    const f = this.scene.fog;
    if (f instanceof THREE.FogExp2) {
      f.density = d;
      f.color.setHex(c);
    } else {
      this.scene.fog = new THREE.FogExp2(c, d);
    }
  }

  public setStoryTheme(theme: 'day' | 'sunset' | 'night'): void {
    this.setConfig({ theme });
  }

  public setCockpitVisible(v: boolean): void {
    this.cockpit.root.visible = v;
    if (this.rigs[0]) this.rigs[0].root.visible = !v;
  }

  public updateCockpitCinematic(x: number, z: number, yaw: number, speedKmh: number): void {
    this.cockpit.update({
      x,
      z,
      yaw,
      steerAngle: 0,
      wheelAngleRad: 0,
      wheelSpin: this.timeSec * speedKmh * 0.02,
      wheelVibrationRad: 0,
      rightPaddlePull: 0,
      leftPaddlePull: 0,
      cabinBuzzY: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      speedKmh,
      travelDist: this.playerTravelDist,
      rpm: 1800 + speedKmh * 60,
      maxRpm: MAX_RPM,
      gear: '2',
      nitro: 0.6,
      nitroActive: false,
      timeSec: this.timeSec,
      rival0: this._mirrorRival0,
      rival1: this._mirrorRival1,
    });
    this._mirrorRival0.active = 0;
    this._mirrorRival1.active = 0;
    this._mirrorRival0.distBehind = 999;
    this._mirrorRival1.distBehind = 999;
  }

  public setCarPoseCinematic(index: number, x: number, z: number, yaw: number, speed: number): void {
    const car = this.cars[index];
    if (!car) return;
    car.x = x;
    car.z = z;
    car.yaw = yaw;
    car.speed = speed;
    car.wheelSpin = (car.wheelSpin + speed * 0.06) % (Math.PI * 2);
  }

  public getHeroPoseCinematic(): { x: number; z: number; yaw: number } {
    const car = this.cars[0];
    return car ? { x: car.x, z: car.z, yaw: car.yaw } : { x: 135, z: 252, yaw: 3.53 };
  }

  public storyCheer(intensity: number): void {
    this.audio.playCrowdCheerSwell(Math.max(0, Math.min(1, intensity)));
    this.crowdSurge = Math.max(0, Math.min(1, intensity));
  }

  public attachStoryProp(obj: THREE.Object3D): void {
    this.scene.add(obj);
  }

  public detachStoryProp(obj: THREE.Object3D): void {
    this.scene.remove(obj);
  }

  public setConfig(partial: Partial<RaceConfig>): void {
    const prevTheme = this.config.theme;
    const prevColor = this.config.playerColorId;
    const prevCar = this.config.playerCarId;
    const prevCircuit = this.config.circuitId;
    this.config = { ...this.config, ...partial };

    if (partial.circuitId && partial.circuitId !== prevCircuit) {
      this.rebuildCircuit();
    } else {
      if (partial.playerCarId && partial.playerCarId !== prevCar) {
        this.spawnRacers();
        if (this.phase === 'title') {
          this.updateCameraInstantForTitle();
        }
      } else if (partial.playerColorId && partial.playerColorId !== prevColor) {
        const colors = this.resolvePlayerColors();
        const spec = getLuxuryCarById(this.config.playerCarId);
        const playerIdx = this.cars.findIndex((c) => c.isPlayer);
        if (playerIdx >= 0) {
          this.cars[playerIdx].color = colors.hex;
          this.cars[playerIdx].accent = colors.accentHex;
          this.rigs[playerIdx].setColor(colors.hex, colors.accentHex);
        }
        this.cockpit.setCarSpec(spec, colors.hex, colors.accentHex);
        this.cockpit.setTheme(this.config.theme);
      }

      if (partial.theme && partial.theme !== prevTheme) {
        this.applyThemeWithEnv(false);
      }
    }
    this.pushHudSnapshot();
  }

  public setTouchInput(partial: Partial<InputState>): void {
    this.audio.unlock();
    this.touchInput = { ...this.touchInput, ...partial };
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.pushHudSnapshot();
    return muted;
  }

  public revPreview(carId?: string): void {
    const spec = getLuxuryCarById(carId ?? this.config.playerCarId);
    this.audio.playRevPreview(spec.engineSound);
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['cockpit', 'chase_close', 'chase_far', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.pov.reset();
    this.pushHudSnapshot();
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.pov.reset();
    this.pushHudSnapshot();
  }

  public startRace(skipCountdown = false): void {
    this.audio.stopRevPreview();
    if (!skipCountdown) {
      this.audio.unlock();
    }
    this.effects.clearAll();
    this.resetRacersToGrid();
    this.applyThemeWithEnv(false);
    this.raceTimeMs = 0;
    this.bannerText = null;
    this.bannerKind = null;
    this.bannerTimer = 0;
    this.hitstopTimer = 0;
    this.crowdSurge = skipCountdown ? 0.9 : 0.45;
    this.pov.reset();
    this.playerPrevGear = 1;
    this.playerDidShift = false;
    this.playerShiftDir = 0;
    this.playerTravelDist = 0;

    if (skipCountdown) {
      this.phase = 'playing';
      this.countdownStep = 0;
      this.circuit.setCountdownLights(6);
      document.body.dataset.state = 'playing';
    } else {
      this.phase = 'countdown';
      this.countdownTimer = 0;
      this.countdownStep = 1;
      this.circuit.setCountdownLights(1);
      this.audio.playCountdownBeep(false);
      document.body.dataset.state = 'playing';
    }

    this.clearInputs();
    this.circuit.setShowroomMode(false);
    this.snapCameraBehindPlayer();
    this.pushHudSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.phase = 'paused';
      document.body.dataset.state = 'paused';
      this.audio.updateLoop({
        active: false, rpm: 0, maxRpm: MAX_RPM, throttle: false,
        drifting: false, driftAngleDeg: 0, nitroActive: false, speedKmh: 0,
      });
      this.clearInputs();
      this.pushHudSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = this.countdownStep > 0 && this.countdownStep <= 5 ? 'countdown' : 'playing';
      document.body.dataset.state = 'playing';
      this.lastTime = performance.now();
      this.pushHudSnapshot();
    }
  }

  public goToTitle(): void {
    this.phase = 'title';
    this.cockpit.root.visible = false;
    this.camera.up.set(0, 1, 0);
    this.countdownStep = 0;
    this.circuit.setCountdownLights(0);
    document.body.dataset.state = 'title';
    this.clearInputs();
    this.effects.clearAll();
    this.resetRacersToGrid();
    this.circuit.setShowroomMode(true);
    this.bannerText = null;
    this.bannerTimer = 0;
    this.audio.updateLoop({
      active: false, rpm: 0, maxRpm: MAX_RPM, throttle: false,
      drifting: false, driftAngleDeg: 0, nitroActive: false, speedKmh: 0,
    });
    this.pushHudSnapshot();
  }

  public resetPlayerOnTrack(): void {
    const player = this.cars[0];
    if (!player) return;
    resetCarToTrack(player, this.track);
    this.snapCameraBehindPlayer();
    this.showBanner('RESET KE LINTASAN', 'info', 1.4);
  }

  public captureSnapshotDataUrl(): string {
    this.renderScene();
    return this.renderer.domElement.toDataURL('image/png');
  }

  private showBanner(text: string, kind: 'info' | 'warning' | 'best' | 'drift', durationSec = 2.1): void {
    this.bannerText = text;
    this.bannerKind = kind;
    this.bannerTimer = durationSec;
  }

  private clearInputs(): void {
    this.input = {
      throttle: false,
      brake: false,
      steerLeft: false,
      steerRight: false,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
    this.touchInput = {};
  }

  private getEffectivePlayerInput(): InputState {
    return {
      throttle: this.input.throttle || !!this.touchInput.throttle,
      brake: this.input.brake || !!this.touchInput.brake,
      steerLeft: this.input.steerLeft || !!this.touchInput.steerLeft,
      steerRight: this.input.steerRight || !!this.touchInput.steerRight,
      handbrake: this.input.handbrake || !!this.touchInput.handbrake,
      nitro: this.input.nitro || !!this.touchInput.nitro,
      lookBack: this.input.lookBack || !!this.touchInput.lookBack,
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }

    this.audio.unlock();

    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startRace(false);
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (code === 'KeyC' && !e.repeat) {
      this.cycleCamera();
      return;
    }
    if (code === 'KeyR' && !e.repeat && (this.phase === 'playing' || this.phase === 'countdown')) {
      this.resetPlayerOnTrack();
      return;
    }

    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.throttle = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.brake = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.steerLeft = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.steerRight = true;
        break;
      case 'Space':
        this.input.handbrake = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.nitro = true;
        break;
      case 'KeyB':
        this.input.lookBack = true;
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.throttle = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.brake = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.steerLeft = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.steerRight = false;
        break;
      case 'Space':
        this.input.handbrake = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.nitro = false;
        break;
      case 'KeyB':
        this.input.lookBack = false;
        break;
    }
  };

  private handleWindowBlur = (): void => {
    this.clearInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private syncViewportSize(force: boolean): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.container.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || this.container.clientHeight || window.innerHeight));
    const dpr = this.isSoftwareGl ? 1 : this.drs.getScale();

    if (!force && w === this.lastViewportW && h === this.lastViewportH && dpr === this.lastDpr) {
      return;
    }

    this.lastViewportW = w;
    this.lastViewportH = h;
    this.lastDpr = dpr;

    this.renderer.setPixelRatio(dpr);
    // updateStyle = false keeps CSS width/height locked to 100% so container/fullscreen changes never clip!
    this.renderer.setSize(w, h, false);
    this.camera.aspect = Math.max(0.1, w / Math.max(1, h));
    this.camera.updateProjectionMatrix();

    // Mutating canvas.width/height immediately clears the WebGL drawing buffer; repaint synchronously so no black flash appears!
    if (!force && this.rigs.length > 0 && !this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleResize = (): void => {
    this.syncViewportSize(false);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    this.appliedEnvTheme = null;
    // GPU resource cache tidak valid setelah context restore — buang semua.
    this.envCache.disposeEach((h) => h.dispose());
    this.currentEnvMap = null;
    this.syncViewportSize(true);
    this.applyThemeWithEnv(true);
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private updateCameraInstantForTitle(): void {
    const player = this.cars[0];
    if (!player) return;
    const pose = computeHeroInitialPose(player.x, player.z);
    this.camPos.set(pose.posX, pose.posY, pose.posZ);
    this.camLook.set(pose.lookX, pose.lookY, pose.lookZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private snapCameraBehindPlayer(): void {
    const player = this.cars[0];
    if (!player) return;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    this.camPos.set(player.x - fx * 6.2, 2.08, player.z - fz * 6.2);
    this.camLook.set(player.x + fx * 8.5, 1.08, player.z + fz * 8.5);
    this.camFov = 62;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    // MATEMATIKA (quality/math/fixedStep): master clock = waktu NYATA (cap 0,25 s
    // untuk tab-switch). Kestabilan fisika dijamin substepping fixed-step di
    // bawah — tanpa clamp ketat, game tidak slow-motion saat fps turun.
    const dt = Math.max(0.001, Math.min(0.25, rawDt));
    this.timeSec += dt;

    if (this.phase === 'title' && !this.cinematicMode) {
      this.orbitAngle += dt * 0.2;
      const player = this.cars[0];
      if (player) {
        // Framing hero dijamin oleh stability/animator/heroFraming: pose selalu
        // berhingga & ter-clamp — satu NaN tidak boleh meracuni matriks kamera.
        const pose = computeHeroCameraPose(player.x, player.z, this.orbitAngle, this.timeSec);
        this.camera.position.set(pose.posX, pose.posY, pose.posZ);
        this.camera.lookAt(pose.lookX, pose.lookY, pose.lookZ);
        this.camera.fov = pose.fov;
        this.camera.updateProjectionMatrix();

        if (Number.isFinite(player.x) && Number.isFinite(player.z)) {
          const sunOffX = this.config.theme === 'day' ? 50 : 95;
          const sunOffY = this.config.theme === 'day' ? 110 : 48;
          const sunOffZ = -90;
          computeTexelSnappedShadowCoords(
            player.x,
            0,
            player.z,
            sunOffX,
            sunOffY,
            sunOffZ,
            this.circuit.shadowHalfExtent,
            this.circuit.shadowMapSize,
            this._snappedShadow,
          );
          this.circuit.sunLight.target.position.set(
            this._snappedShadow.targetX,
            this._snappedShadow.targetY,
            this._snappedShadow.targetZ,
          );
          this.circuit.sunLight.position.set(
            this._snappedShadow.lightX,
            this._snappedShadow.lightY,
            this._snappedShadow.lightZ,
          );
        }
        // Showroom soft fill light follows camera side gently during Title orbit
        this.circuit.showroomFillLight.position.set(pose.posX + 2.5, pose.posY + 4.2, pose.posZ + 2.5);
        this.circuit.showroomFillLight.target.position.set(pose.lookX + 1.35, 0.72, pose.lookZ + 0.5);
        this.circuit.setShowroomMode(true);
      }

      const isNight = this.config.theme === 'night';
      const isSunset = this.config.theme === 'sunset';
      this.cars.forEach((c, i) => {
        this.rigs[i].updateVisuals({
          steerAngle: i === 0 ? Math.sin(this.timeSec * 0.5) * 0.14 : 0,
          wheelSpin: 0,
          bodyRoll: 0,
          bodyPitch: 0,
          braking: false,
          reversing: false,
          nitroActive: false,
          backfireActive: false,
          isNight,
          isSunset,
          timeSec: this.timeSec,
        });
      });
    } else if (this.phase === 'countdown' || this.phase === 'playing' || this.cinematicMode) {
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          this.bannerText = null;
          this.bannerKind = null;
        }
      }

      if (this.phase === 'countdown') {
        this.countdownTimer += dt;
        const newStep = Math.min(6, 1 + Math.floor(this.countdownTimer / 0.85));
        if (newStep !== this.countdownStep) {
          this.countdownStep = newStep;
          // TRIK ANIMATOR (quality/animator/countdownCue): push langkah ke HUD
          // agar overlay angka 3-2-1-GO berdetak tepat pada ketukan lampu.
          this.pushHudSnapshot();
          if (newStep <= 5) {
            this.circuit.setCountdownLights(newStep);
            this.audio.playCountdownBeep(false);
          } else {
            this.circuit.setCountdownLights(6);
            this.audio.playCountdownBeep(true);
            this.audio.playCrowdCheerSwell(0.9);
            this.crowdSurge = 1.0;
            this.phase = 'playing';
            this.showBanner('GO!', 'drift', 0.9);
          }
        }
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const allowMove = this.phase === 'playing';
        // MATEMATIKA (quality/math/fixedStep): substepping — N langkah tetap per
        // frame → fisika real-time & stabil walau fps turun (tanpa slow-motion).
        const stepCount = this.simSteps.advance(dt);
        for (let simStep = 0; simStep < stepCount; simStep++) {
          const stepDt = this.simSteps.fixedDt;
          if (allowMove) this.raceTimeMs += stepDt * 1000;

          const player = this.cars[0];
          const playerInput = this.getEffectivePlayerInput();
          const playerProgress = player?.totalProgress ?? 0;

          for (let i = 0; i < this.cars.length; i++) {
            const car = this.cars[i];
            const inp = car.isPlayer
              ? car.finished
                ? computeAiInput(car, this.cars, this.track, playerProgress, stepDt)
                : playerInput
              : computeAiInput(car, this.cars, this.track, playerProgress, stepDt);

            const res = stepCarPhysics(car, inp, this.track, stepDt, this.raceTimeMs, this.config.totalLaps, allowMove);

            if (car.isPlayer) {
              this.playerTravelDist += Math.abs(car.speed) * stepDt;
              if (this.backfireAudioCooldown > 0) {
                this.backfireAudioCooldown -= stepDt;
              }
            const soundProfile = this.audio.getProfile();
            if (res.didShift && allowMove) {
              this.playerDidShift = true;
              this.playerShiftDir = car.gear >= this.playerPrevGear ? 1 : -1;
              this.audio.playGearShift();
              if (car.speed > 18 && soundProfile.backfireIntensity > 0.25) {
                car.backfireTimer = Math.max(car.backfireTimer, 0.12);
              }
            }
            this.playerPrevGear = car.gear;
            if (
              allowMove &&
              this.playerPrevThrottle &&
              !inp.throttle &&
              car.rpm / MAX_RPM > 0.54 &&
              this.backfireAudioCooldown <= 0 &&
              soundProfile.backfireIntensity > 0.2
            ) {
              this.audio.playBackfirePop(soundProfile.backfireIntensity);
              car.backfireTimer = Math.max(car.backfireTimer, 0.18);
              this.backfireAudioCooldown = 0.75;
            }
            this.playerPrevThrottle = inp.throttle;
            if (car.driftRewardPending) {
              car.driftRewardPending = false;
              this.showBanner('+DRIFT BOOST', 'drift', 1.6);
            }
            if (car.finalLapPending) {
              car.finalLapPending = false;
              this.showBanner('FINAL LAP!', 'warning', 2.4);
              this.audio.playLapFanfare(false);
              this.audio.playCrowdCheerSwell(0.92);
              this.crowdSurge = 1.0;
            } else if (car.newBestLapPending && car.checkpoints.lap > 2) {
              car.newBestLapPending = false;
              this.showBanner('NEW BEST LAP!', 'best', 2.4);
              this.audio.playLapFanfare(false);
              this.audio.playCrowdCheerSwell(0.85);
              this.crowdSurge = 0.95;
            } else if (car.lapCompletePending && !car.finished) {
              car.lapCompletePending = false;
              this.audio.playLapFanfare(false);
              this.audio.playCrowdCheerSwell(0.75);
              this.crowdSurge = 0.85;
            }

            if (car.finished && this.phase === 'playing') {
              this.phase = 'finished';
              document.body.dataset.state = 'gameover';
              this.audio.playLapFanfare(true);
              this.audio.playCrowdCheerSwell(1.0);
              this.crowdSurge = 1.0;
              this.showBanner('FINISH!', 'best', 3.0);
              this.pushHudSnapshot();
            }
          }

          if (res.collision) {
            this.effects.spawnSparks(res.collision.x, res.collision.z, 14);
            if (res.collision.isPlayerInvolved) {
              this.pov.addImpact(res.collision.intensity);
              if (res.collision.intensity > 0.45) {
                this.hitstopTimer = 0.038;
              }
              this.audio.playCollision(res.collision.intensity);
            }
          }
        }

        const carHits = resolveCarCollisions(this.cars, this.track);
        for (const hit of carHits) {
          this.effects.spawnSparks(hit.x, hit.z, 12);
          if (hit.isPlayerInvolved) {
            this.pov.addImpact(hit.intensity * 0.85);
            if (hit.intensity > 0.5) {
              this.hitstopTimer = 0.032;
            }
            this.audio.playCollision(hit.intensity);
          }
        }
        } // akhir langkah simulasi tetap
      }

      // Hook sinematik (mode cerita) — dijalankan sebelum update visual agar
      // pose mobil & kamera dari StoryDirector langsung terpakai frame ini.
      if (this.cinematicMode && this.cinematicTickCb) {
        this.cinematicTickCb(dt);
      }

      const isNight = this.config.theme === 'night' || this.cinematicForceLights;
      const isSunset = this.config.theme === 'sunset';
      this.smokeAccum += dt;
      this.skidAccum += dt;
      const emitSmoke = this.smokeAccum >= 0.042;
      const emitSkid = this.skidAccum >= 0.03;
      if (emitSmoke) this.smokeAccum = 0;
      if (emitSkid) this.skidAccum = 0;

      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const rig = this.rigs[i];
        rig.root.position.set(car.x, 0, car.z);
        rig.root.rotation.y = car.yaw;
        rig.updateVisuals({
          steerAngle: car.steerAngle,
          wheelSpin: car.wheelSpin,
          bodyRoll: car.bodyRoll,
          bodyPitch: car.bodyPitch,
          braking: car.braking,
          reversing: car.reversing,
          nitroActive: car.nitroActive,
          backfireActive: car.backfireTimer > 0,
          isNight,
          isSunset,
          timeSec: this.timeSec,
        });

        if (emitSmoke && (car.drifting || (car.surface === 'grass' && Math.abs(car.speed) > 6))) {
          for (const offset of rig.rearWheelOffsets) {
            this._vWorldWheel.copy(offset).applyMatrix4(rig.root.matrixWorld);
            this.effects.spawnSmoke(this._vWorldWheel.x, this._vWorldWheel.y, this._vWorldWheel.z, car.surface === 'grass');
          }
        }
        if (emitSkid && (car.drifting || (car.braking && Math.abs(car.speed) > 16)) && car.surface !== 'grass') {
          for (const offset of rig.rearWheelOffsets) {
            this._vWorldWheel.copy(offset).applyMatrix4(rig.root.matrixWorld);
            this.effects.spawnSkidMark(this._vWorldWheel.x, this._vWorldWheel.z, car.yaw);
          }
        }
      }

      this.effects.update(dt);
      if (!this.cinematicMode) {
        this.updateChaseCamera(dt);
      }

      this.crowdSurge = Math.max(0, this.crowdSurge - dt * 0.35);

      const player = this.cars[0];
      const startSample = this.track.samples[0];
      const distToStart = player && startSample
        ? Math.hypot(player.x - startSample.x, player.z - startSample.z)
        : 120;
      const grandstandProximity = Math.max(0, 1 - distToStart / 115);
      const speedHype = player ? Math.min(0.28, (Math.abs(player.speed) / MAX_SPEED_MS) * 0.28) : 0;
      const liveCrowdLevel = Math.min(
        1,
        Math.max(
          this.crowdSurge,
          this.phase === 'countdown' ? 0.58 + (this.countdownStep / 6) * 0.34 : 0.28 + grandstandProximity * 0.62 + speedHype * grandstandProximity,
        ),
      );

      if (player) {
        this.audio.updateLoop({
          active: true,
          rpm: player.rpm,
          maxRpm: MAX_RPM,
          throttle: this.getEffectivePlayerInput().throttle,
          drifting: player.drifting,
          driftAngleDeg: player.driftAngleDeg,
          nitroActive: player.nitroActive,
          speedKmh: Math.abs(player.speed) * 3.6,
          crowdLevel: liveCrowdLevel,
        });

        const sunOffX = this.config.theme === 'day' ? 50 : 95;
        const sunOffY = this.config.theme === 'day' ? 110 : 48;
        const sunOffZ = -90;
        computeTexelSnappedShadowCoords(
          player.x,
          0,
          player.z,
          sunOffX,
          sunOffY,
          sunOffZ,
          this.circuit.shadowHalfExtent,
          this.circuit.shadowMapSize,
          this._snappedShadow,
        );
        this.circuit.sunLight.target.position.set(
          this._snappedShadow.targetX,
          this._snappedShadow.targetY,
          this._snappedShadow.targetZ,
        );
        this.circuit.sunLight.position.set(
          this._snappedShadow.lightX,
          this._snappedShadow.lightY,
          this._snappedShadow.lightZ,
        );
      }
    } else if (this.phase === 'finished') {
      this.cockpit.root.visible = false;
      this.camera.up.set(0, 1, 0);
      if (this.rigs[0]) this.rigs[0].root.visible = true;
      this.orbitAngle += dt * 0.35;
      const player = this.cars[0];
      if (player) {
        this.camera.position.set(
          player.x + Math.sin(this.orbitAngle) * 8.2,
          2.35,
          player.z + Math.cos(this.orbitAngle) * 8.2,
        );
        this.camera.lookAt(player.x, 0.9, player.z);
        this.camera.fov = 48;
        this.camera.updateProjectionMatrix();
      }
      this.effects.update(dt);
      this.audio.updateLoop({
        active: false, rpm: 0, maxRpm: MAX_RPM, throttle: false,
        drifting: false, driftAngleDeg: 0, nitroActive: false, speedKmh: 0,
      });
    }

    // Live crowd excitement drives GPU-instanced cheering, Mexican Wave, flags & camera flashes
    const startRef = this.track.samples[0];
    const pCar = this.cars[0];
    const pDist = pCar && startRef ? Math.hypot(pCar.x - startRef.x, pCar.z - startRef.z) : 120;
    const crowdExcitement =
      this.phase === 'title'
        ? 0.62
        : this.phase === 'finished'
          ? 1.0
          : this.phase === 'countdown'
            ? 0.68 + (this.countdownStep / 6) * 0.3
            : Math.min(1, Math.max(0.45, this.crowdSurge, 0.42 + Math.max(0, 1 - pDist / 115) * 0.58));

    // Feed EWMA+PID Dynamic Resolution Scaling on active GPU frames
    if (!this.isSoftwareGl && !document.hidden && this.phase !== 'paused') {
      const drsRes = this.drs.update(rawDt * 1000);
      if (drsRes.changed) {
        this.syncViewportSize(false);
      }
    }

    this.camera.updateMatrixWorld();
    this.circuit.update(dt, this.timeSec, crowdExcitement, this.camera);
    this.renderScene();

    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.pushHudSnapshot();
    }

    this.scheduleNextFrame();
  };

  private updateChaseCamera(dt: number): void {
    const player = this.cars[0];
    if (!player) return;

    const effInput = this.getEffectivePlayerInput();
    const lookBack = effInput.lookBack;

    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    const rx = -fz;
    const rz = fx;
    this._vFwd.set(fx, 0, fz);
    this._vRight.set(rx, 0, rz);

    const speedRatio = Math.max(0, Math.min(1.2, Math.abs(player.speed) / MAX_SPEED_MS));
    // POV pembalap tetap aktif saat menengok ke belakang — yang menoleh adalah
    // kepala (glance spring di CameraDirector), kamera tetap di kursi pembalap.
    const isCockpitActive = this.cameraMode === 'cockpit' && (this.phase === 'countdown' || this.phase === 'playing');

    this.cockpit.root.visible = isCockpitActive;
    if (this.rigs[0]) {
      this.rigs[0].root.visible = !isCockpitActive;
    }

    const cockpitProfile = this.cockpit.getProfile();

    // ── Pipeline POV (src/game/pov): sim (pegas kepala) → anim (setir/shake) → present (pose) ──
    const t = this.povTelemetry;
    t.x = player.x;
    t.z = player.z;
    t.yaw = player.yaw;
    t.speedMs = player.speed;
    t.maxSpeedMs = MAX_SPEED_MS;
    t.lateralSpeed = player.lateralSpeed;
    t.steerAngle = player.steerAngle;
    t.bodyRoll = player.bodyRoll;
    t.bodyPitch = player.bodyPitch;
    t.rpmNorm = Math.max(0, Math.min(1, player.rpm / Math.max(1, MAX_RPM)));
    t.nitroActive = player.nitroActive;
    t.drifting = player.drifting;
    t.onKerb = player.surface === 'kerb';
    t.didShift = this.playerDidShift;
    t.shiftDirection = this.playerShiftDir;
    t.lookBack = lookBack;
    t.dt = dt;
    t.timeSec = this.timeSec;
    const pose = this.pov.update(cockpitProfile, t, isCockpitActive ? 0.18 : 0.5).pose;
    this.playerDidShift = false;
    this.playerShiftDir = 0;

    // Smooth dynamic FOV (cockpit: FOV dinamis HeadRig; chase: speed stretch)
    const targetFov = isCockpitActive
      ? pose.fovDeg
      : lookBack
        ? 64
        : 62 + speedRatio * 13 + (player.nitroActive ? 6 : 0);
    const fovAlpha = 1 - Math.exp(-5.5 * dt);
    this.camFov += (targetFov - this.camFov) * fovAlpha;
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    if (isCockpitActive) {
      // Find up to 2 closest rival cars behind the player for the zero-pass virtual mirror shader
      this._mirrorRival0.active = 0;
      this._mirrorRival0.distBehind = 999;
      this._mirrorRival1.active = 0;
      this._mirrorRival1.distBehind = 999;
      for (let i = 1; i < this.cars.length; i++) {
        const rival = this.cars[i];
        const dx = rival.x - player.x;
        const dz = rival.z - player.z;
        const behind = -(dx * fx + dz * fz);
        if (behind > 2.5 && behind < 75) {
          const lat = dx * rx + dz * rz;
          if (Math.abs(lat) < 22) {
            if (behind < this._mirrorRival0.distBehind) {
              this._mirrorRival1.lateralX = this._mirrorRival0.lateralX;
              this._mirrorRival1.distBehind = this._mirrorRival0.distBehind;
              this._mirrorRival1.active = this._mirrorRival0.active;
              this._mirrorRival0.lateralX = lat;
              this._mirrorRival0.distBehind = behind;
              this._mirrorRival0.active = 1;
            } else if (behind < this._mirrorRival1.distBehind) {
              this._mirrorRival1.lateralX = lat;
              this._mirrorRival1.distBehind = behind;
              this._mirrorRival1.active = 1;
            }
          }
        }
      }

      this.cockpit.update({
        x: player.x,
        z: player.z,
        yaw: player.yaw,
        steerAngle: player.steerAngle,
        wheelAngleRad: pose.wheelVisualAngleRad,
        wheelSpin: player.wheelSpin,
        wheelVibrationRad: pose.wheelVibrationRad,
        rightPaddlePull: pose.rightPaddlePull,
        leftPaddlePull: pose.leftPaddlePull,
        cabinBuzzY: pose.cabinBuzzY,
        bodyRoll: player.bodyRoll,
        bodyPitch: player.bodyPitch,
        speedKmh: Math.abs(player.speed) * 3.6,
        travelDist: this.playerTravelDist,
        rpm: player.rpm,
        maxRpm: MAX_RPM,
        gear: player.gear < 0 ? 'R' : String(player.gear),
        nitro: player.nitro,
        nitroActive: player.nitroActive,
        timeSec: this.timeSec,
        rival0: this._mirrorRival0,
        rival1: this._mirrorRival1,
      });

      // Pose kursi pembalap dari CameraDirector (look-to-apex + glance behind)
      this._vDesiredPos.set(pose.eyeX, pose.eyeY, pose.eyeZ);
      this._vDesiredLook.set(pose.lookX, pose.lookY, pose.lookZ);
      this.camPos.copy(this._vDesiredPos);
      this.camLook.copy(this._vDesiredLook);

      // Vestibular horizon-lock camera roll + roll mikro dari trauma shake
      const roll = pose.rollRad + pose.shakeRoll;
      const rollSin = Math.sin(roll);
      const rollCos = Math.cos(roll);
      this.camera.up.set(rx * rollSin, rollCos, rz * rollSin);
    } else if (this.cameraMode === 'hood' && !lookBack) {
      this.camera.up.set(0, 1, 0);
      this._vDesiredPos.set(player.x + fx * 0.45, cockpitProfile.hoodHeight + 0.36, player.z + fz * 0.45);
      this._vDesiredLook.set(player.x + fx * 20, cockpitProfile.hoodHeight + 0.24, player.z + fz * 20);
      this.camPos.copy(this._vDesiredPos);
      this.camLook.copy(this._vDesiredLook);
    } else {
      this.camera.up.set(0, 1, 0);
      // Lower, closer, aggressive GT/Forza stance showcasing rear diffuser, LED strip, fastback reflection & horizon depth!
      const baseDist = this.cameraMode === 'chase_far' ? 9.2 : 6.1;
      const baseHeight = this.cameraMode === 'chase_far' ? 3.25 : 2.02;
      const dist = lookBack ? -6.6 : baseDist + speedRatio * 1.15 + (player.nitroActive ? 0.95 : 0);
      const driftSwing = lookBack ? 0 : Math.max(-2.0, Math.min(2.0, -player.lateralSpeed * 0.13));

      this._vDesiredPos.set(
        player.x - fx * dist + rx * driftSwing,
        baseHeight,
        player.z - fz * dist + rz * driftSwing,
      );
      this._vDesiredLook.set(
        player.x + fx * (lookBack ? -10 : 8.5),
        1.08,
        player.z + fz * (lookBack ? -10 : 8.5),
      );

      const posLambda = lookBack ? 28 : 8.6;
      const lookLambda = lookBack ? 28 : 12.0;
      const pa = 1 - Math.exp(-posLambda * dt);
      const la = 1 - Math.exp(-lookLambda * dt);
      this.camPos.lerp(this._vDesiredPos, pa);
      this.camLook.lerp(this._vDesiredLook, la);
    }

    // Shake (trauma + kerb/speed ambient) dari pipeline POV — berlaku semua mode kamera
    this.camera.position.set(this.camPos.x + pose.shakeX, this.camPos.y + pose.shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook.x, this.camLook.y + pose.shakeY * 0.4, this.camLook.z);
  }


  private pushHudSnapshot(): void {
    const player = this.cars[0];
    if (!player) return;

    const standings = computeStandings(this.cars);
    const playerStanding = standings.find((s) => s.isPlayer);
    const speedKmh = Math.round(Math.abs(player.speed) * 3.6);
    const speedRatio = Math.max(0, Math.min(1, Math.abs(player.speed) / MAX_SPEED_MS));
    const speedLinesIntensity = player.nitroActive
      ? 1.0
      : speedRatio > 0.8
        ? (speedRatio - 0.8) / 0.2
        : 0;

    this.onHudUpdate({
      phase: this.phase,
      countdownStep: this.countdownStep,
      speedKmh,
      rpm: Math.round(player.rpm),
      maxRpm: MAX_RPM,
      gear: player.gear < 0 ? 'R' : String(player.gear),
      nitro: Math.round(player.nitro),
      nitroActive: player.nitroActive,
      position: playerStanding?.position ?? 1,
      totalRacers: this.cars.length,
      lap: Math.min(this.config.totalLaps, Math.max(1, player.checkpoints.lap)),
      totalLaps: this.config.totalLaps,
      raceTimeMs: this.raceTimeMs,
      bestLapMs: player.bestLapMs,
      lastLapMs: player.lastLapMs,
      wrongWay: player.wrongWay,
      drifting: player.drifting,
      driftScore: player.driftScore,
      driftAngleDeg: player.driftAngleDeg,
      surface: player.surface,
      bannerText: this.bannerText,
      bannerKind: this.bannerKind,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      minimapCars: this.cars.map((c) => ({
        x: c.x,
        z: c.z,
        heading: c.yaw,
        color: c.color,
        isPlayer: c.isPlayer,
      })),
      standings,
      speedLinesIntensity,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    for (const r of this.rigs) {
      r.dispose();
      this.scene.remove(r.root);
    }
    this.rigs = [];

    if (this.currentEnvMap) {
      this.envCache.disposeEach((h) => h.dispose());
      this.currentEnvMap = null;
    }
    this.scene.environment = null;
    this.audio.dispose();
    this.cockpit.dispose();
    this.effects.dispose();
    this.circuit.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
