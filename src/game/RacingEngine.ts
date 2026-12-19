import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RacingAudio } from './audio';
import { getLuxuryCarById, LUXURY_CARS } from './carCatalog';
import { createSportsCar, type CarRig } from './carModel';
import { buildCircuitEnvironment, type CircuitEnvironment } from './circuitScene';
import { createCockpitRig, type CockpitRig } from './cockpitView';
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
import { buildProceduralEnvMap, createProceduralTextures, type ProceduralTextures } from './textures';
import { buildTrackData } from './trackMath';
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
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private circuit: CircuitEnvironment;
  private cockpit: CockpitRig;
  private effects: RaceEffectsPool;
  private audio: RacingAudio;
  private currentEnvMap: THREE.Texture | null = null;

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
  private countdownStep = 0;
  private raceTimeMs = 0;
  private cameraMode: CameraMode = 'chase_close';

  private bannerText: string | null = null;
  private bannerKind: 'info' | 'warning' | 'best' | 'drift' | null = null;
  private bannerTimer = 0;

  private shakeTrauma = 0;
  private hitstopTimer = 0;
  private orbitAngle = 0.55;
  private timeSec = 0;
  private smokeAccum = 0;
  private skidAccum = 0;
  private hudAccum = 0;
  private playerPrevThrottle = false;
  private backfireAudioCooldown = 0;
  private crowdSurge = 0;

  // Spring camera state
  private camPos = new THREE.Vector3(0, 5, 10);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camFov = 60;

  // Scratch vectors (zero GC in loop)
  private _vDesiredPos = new THREE.Vector3();
  private _vDesiredLook = new THREE.Vector3();
  private _vWorldWheel = new THREE.Vector3();
  private _vRight = new THREE.Vector3();
  private _vFwd = new THREE.Vector3();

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

    // High-fidelity WebGLRenderer configuration (ACESFilmic + sRGB + PCFSoftShadowMap 2048)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'race-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, Math.max(0.1, w / Math.max(1, h)), 0.1, 1450);

    // Track, PBR procedural textures, circuit architecture, cockpit interior, pooled effects, audio
    this.track = buildTrackData(this.config.circuitId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.circuit = buildCircuitEnvironment(
      this.scene,
      this.track,
      this.textures,
      this.isSoftwareGl,
      maxAniso,
      this.config.circuitId,
    );
    this.cockpit = createCockpitRig();
    this.scene.add(this.cockpit.root);
    this.effects = new RaceEffectsPool(this.scene, this.textures.softParticle);
    this.audio = new RacingAudio();

    // Post-processing Bloom pipeline (selective high-threshold, glare-free!)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.35, 0.92);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.spawnRacers();
    this.applyThemeWithEnv();
    this.updateCameraInstantForTitle();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners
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

  private applyThemeWithEnv(): void {
    const skyTex = this.circuit.applyTheme(this.config.theme, this.scene);
    const nextEnv = buildProceduralEnvMap(this.renderer, this.config.theme, skyTex);
    if (this.currentEnvMap) {
      this.currentEnvMap.dispose();
    }
    this.currentEnvMap = nextEnv;
    this.scene.environment = nextEnv;

    if (this.bloomPass) {
      this.bloomPass.threshold = 0.92;
      this.bloomPass.radius = 0.35;
      this.bloomPass.strength = this.config.theme === 'night' ? 0.42 : 0.28;
    }
    this.renderer.toneMappingExposure =
      this.config.theme === 'night' ? 1.1 : this.config.theme === 'sunset' ? 1.08 : 1.06;
    this.circuit.setShowroomMode(this.phase === 'title');
  }

  private renderScene(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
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
    this.cockpit.setCarStyle(playerColors.hex, playerColors.accentHex, `${playerSpec.brand} ${playerSpec.name}`);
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

  private rebuildCircuit(): void {
    this.scene.remove(this.circuit.group);
    this.circuit.dispose();

    this.track = buildTrackData(this.config.circuitId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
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
    this.applyThemeWithEnv();
    this.updateCameraInstantForTitle();
    this.onTrackChange?.(this.track);
  }

  public setConfig(partial: Partial<RaceConfig>): void {
    const prevTheme = this.config.theme;
    const prevColor = this.config.playerColorId;
    const prevCar = this.config.playerCarId;
    const prevCircuit = this.config.circuitId;
    this.config = { ...this.config, ...partial };

    if (partial.circuitId && partial.circuitId !== prevCircuit) {
      this.rebuildCircuit();
    } else if (partial.playerCarId && partial.playerCarId !== prevCar) {
      this.spawnRacers();
      if (this.phase === 'title') {
        this.updateCameraInstantForTitle();
      }
    } else {
      if (partial.theme && partial.theme !== prevTheme) {
        this.applyThemeWithEnv();
      }
      if (partial.playerColorId && partial.playerColorId !== prevColor) {
        const colors = this.resolvePlayerColors();
        const spec = getLuxuryCarById(this.config.playerCarId);
        const playerIdx = this.cars.findIndex((c) => c.isPlayer);
        if (playerIdx >= 0) {
          this.cars[playerIdx].color = colors.hex;
          this.cars[playerIdx].accent = colors.accentHex;
          this.rigs[playerIdx].setColor(colors.hex, colors.accentHex);
        }
        this.cockpit.setCarStyle(colors.hex, colors.accentHex, `${spec.brand} ${spec.name}`);
      }
    }

    if (partial.theme && partial.theme !== prevTheme && (partial.circuitId === prevCircuit || !partial.circuitId)) {
      this.applyThemeWithEnv();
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
    const order: CameraMode[] = ['chase_close', 'cockpit', 'chase_far', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.pushHudSnapshot();
    return this.cameraMode;
  }

  public startRace(skipCountdown = false): void {
    this.audio.stopRevPreview();
    if (!skipCountdown) {
      this.audio.unlock();
    }
    this.effects.clearAll();
    this.spawnRacers();
    this.applyThemeWithEnv();
    this.raceTimeMs = 0;
    this.bannerText = null;
    this.bannerKind = null;
    this.bannerTimer = 0;
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.crowdSurge = skipCountdown ? 0.9 : 0.45;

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
    this.countdownStep = 0;
    this.circuit.setCountdownLights(0);
    document.body.dataset.state = 'title';
    this.clearInputs();
    this.effects.clearAll();
    this.spawnRacers();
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

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = Math.max(0.1, w / Math.max(1, h));
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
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
    this.camPos.set(player.x + 5.6, 1.95, player.z + 6.4);
    this.camLook.set(player.x - 1.35, 0.85, player.z - 0.8);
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
    // Clamp dt <= 0.05s for consistent physics at 60/120/144Hz
    const dt = Math.max(0.001, Math.min(0.05, rawDt));
    this.timeSec += dt;

    if (this.phase === 'title') {
      this.orbitAngle += dt * 0.2;
      const player = this.cars[0];
      if (player) {
        const radius = 7.4;
        // Shift camera target slightly left so the sculpted GT supercar shines cleanly center-right beside the garage panel
        const focusX = player.x - 1.35;
        const cx = player.x + Math.sin(this.orbitAngle) * radius;
        const cz = player.z + Math.cos(this.orbitAngle) * radius;
        const cy = 1.9 + Math.sin(this.timeSec * 0.35) * 0.22;
        this.camera.position.set(cx, cy, cz);
        this.camera.lookAt(focusX, 0.82, player.z - 0.5);
        this.camera.fov = 45;
        this.camera.updateProjectionMatrix();

        this.circuit.sunLight.target.position.set(player.x, 0, player.z);
        this.circuit.sunLight.position.set(
          player.x + (this.config.theme === 'day' ? 50 : 95),
          this.config.theme === 'day' ? 110 : 48,
          player.z - 90,
        );
        // Showroom soft fill light follows camera side gently during Title orbit
        this.circuit.showroomFillLight.position.set(cx + 2.5, cy + 4.2, cz + 2.5);
        this.circuit.showroomFillLight.target.position.set(player.x, 0.72, player.z);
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
    } else if (this.phase === 'countdown' || this.phase === 'playing') {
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
        if (allowMove) this.raceTimeMs += dt * 1000;

        const player = this.cars[0];
        const playerInput = this.getEffectivePlayerInput();
        const playerProgress = player?.totalProgress ?? 0;

        for (let i = 0; i < this.cars.length; i++) {
          const car = this.cars[i];
          const inp = car.isPlayer
            ? car.finished
              ? computeAiInput(car, this.cars, this.track, playerProgress, dt)
              : playerInput
            : computeAiInput(car, this.cars, this.track, playerProgress, dt);

          const res = stepCarPhysics(car, inp, this.track, dt, this.raceTimeMs, this.config.totalLaps, allowMove);

          if (car.isPlayer) {
            if (this.backfireAudioCooldown > 0) {
              this.backfireAudioCooldown -= dt;
            }
            const soundProfile = this.audio.getProfile();
            if (res.didShift && allowMove) {
              this.audio.playGearShift();
              if (car.speed > 18 && soundProfile.backfireIntensity > 0.25) {
                car.backfireTimer = Math.max(car.backfireTimer, 0.12);
              }
            }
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
              this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35 + res.collision.intensity * 0.55);
              if (res.collision.intensity > 0.45) {
                this.hitstopTimer = 0.038;
              }
              this.audio.playCollision(res.collision.intensity);
            }
          }
        }

        const carHits = resolveCarCollisions(this.cars);
        for (const hit of carHits) {
          this.effects.spawnSparks(hit.x, hit.z, 12);
          if (hit.isPlayerInvolved) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.28 + hit.intensity * 0.48);
            if (hit.intensity > 0.5) {
              this.hitstopTimer = 0.032;
            }
            this.audio.playCollision(hit.intensity);
          }
        }
      }

      const isNight = this.config.theme === 'night';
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
      this.updateChaseCamera(dt);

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

        this.circuit.sunLight.target.position.set(player.x, 0, player.z);
        this.circuit.sunLight.position.set(
          player.x + (this.config.theme === 'day' ? 50 : 95),
          this.config.theme === 'day' ? 110 : 48,
          player.z - 90,
        );
      }
    } else if (this.phase === 'finished') {
      this.cockpit.root.visible = false;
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

    // Live crowd excitement drives cheering energy, Mexican wave speed, flag waving & camera flashes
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

    this.circuit.update(dt, this.timeSec, crowdExcitement);
    this.renderScene();

    this.hudAccum += dt;
    if (this.hudAccum >= 0.07) {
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
    const isCockpitActive = this.cameraMode === 'cockpit' && !lookBack && (this.phase === 'countdown' || this.phase === 'playing');

    this.cockpit.root.visible = isCockpitActive;
    if (this.rigs[0]) {
      this.rigs[0].root.visible = !isCockpitActive;
    }

    // Smooth dynamic FOV (wider immersive cockpit FOV vs chase FOV)
    const baseFov = isCockpitActive ? 74 : 62;
    const targetFov = lookBack ? 64 : baseFov + speedRatio * (isCockpitActive ? 10 : 13) + (player.nitroActive ? 6 : 0);
    const fovAlpha = 1 - Math.exp(-5.5 * dt);
    this.camFov += (targetFov - this.camFov) * fovAlpha;
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    if (isCockpitActive) {
      this.cockpit.update({
        x: player.x,
        z: player.z,
        yaw: player.yaw,
        steerAngle: player.steerAngle,
        bodyRoll: player.bodyRoll,
        bodyPitch: player.bodyPitch,
        speedKmh: Math.abs(player.speed) * 3.6,
        rpm: player.rpm,
        maxRpm: MAX_RPM,
        gear: player.gear < 0 ? 'R' : String(player.gear),
        nitro: player.nitro,
        nitroActive: player.nitroActive,
        timeSec: this.timeSec,
      });

      // Left-hand-drive driver eye position with subtle cornering G-force lean & accel squat
      const driverLateral = -0.34 - Math.max(-0.06, Math.min(0.06, player.bodyRoll * 0.42));
      const driverForward = 0.06 - player.bodyPitch * 0.45;
      const driverHeight = 1.07 + Math.abs(player.bodyPitch) * 0.04;
      const apexLookShift = Math.max(-2.6, Math.min(2.6, -player.steerAngle * 5.2));

      this._vDesiredPos.set(
        player.x + rx * driverLateral + fx * driverForward,
        driverHeight,
        player.z + rz * driverLateral + fz * driverForward,
      );
      this._vDesiredLook.set(
        player.x + fx * 26 + rx * (driverLateral + apexLookShift),
        0.97 + player.bodyPitch * 1.4,
        player.z + fz * 26 + rz * (driverLateral + apexLookShift),
      );
      this.camPos.copy(this._vDesiredPos);
      this.camLook.copy(this._vDesiredLook);
    } else if (this.cameraMode === 'hood' && !lookBack) {
      this._vDesiredPos.set(player.x + fx * 0.45, 1.18, player.z + fz * 0.45);
      this._vDesiredLook.set(player.x + fx * 20, 1.05, player.z + fz * 20);
      this.camPos.copy(this._vDesiredPos);
      this.camLook.copy(this._vDesiredLook);
    } else {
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

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.85);
    const kerbShake = player.surface === 'kerb' && Math.abs(player.speed) > 10 ? (isCockpitActive ? 0.035 : 0.08) : 0;
    const speedShake = speedRatio > 0.85 ? (isCockpitActive ? 0.008 : 0.022) * (speedRatio - 0.85) * 4 : 0;
    const shakeMag = this.shakeTrauma * this.shakeTrauma * (isCockpitActive ? 0.2 : 0.5) + kerbShake + speedShake;

    const sx = shakeMag * (Math.sin(this.timeSec * 67) * 0.65 + (Math.random() - 0.5) * 0.35);
    const sy = shakeMag * (Math.cos(this.timeSec * 83) * 0.65 + (Math.random() - 0.5) * 0.35);

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook.x, this.camLook.y + sy * 0.4, this.camLook.z);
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
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.currentEnvMap) {
      this.currentEnvMap.dispose();
    }
    this.composer?.dispose();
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
