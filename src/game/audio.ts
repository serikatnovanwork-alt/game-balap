import { getEngineSoundProfile, type EngineSoundProfile } from './engineSounds';

function clampFreq(hz: number, min = 20, max = 18000): number {
  if (!Number.isFinite(hz)) return min;
  return Math.max(min, Math.min(max, hz));
}

function clampGain(val: number, max = 1.5): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(max, val));
}

/**
 * Create a smooth soft-clipping waveshaper curve for authentic exhaust grit & metallic rasp.
 */
function createSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0.01, drive * 26);
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = drive <= 0.02 ? x : Math.tanh(x * k) / norm;
  }
  return curve;
}

/**
 * Real-time procedural Web Audio API sound designer for Apex Horizon.
 * Zero external audio files — synthesizes authentic engine acoustics
 * tailored individually to every one of the 100 luxury cars (Flat-Plane V8,
 * Cross-Plane V8, NA V12, Silky Rolls-Royce V12, Quad-Turbo W16, NA V16,
 * NA V10, Flat-6 Boxer, Twin-Turbo V6, Formula 1 15k RPM, and Electric Hypercars).
 */
export class RacingAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Combustion multi-harmonic synth
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineOsc3: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private osc1Gain: GainNode | null = null;
  private osc2Gain: GainNode | null = null;
  private osc3Gain: GainNode | null = null;
  private subGain: GainNode | null = null;
  private burbleLfo: OscillatorNode | null = null;
  private burbleGain: GainNode | null = null;
  private exhaustShaper: WaveShaperNode | null = null;
  private exhaustFormant: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  // Forced induction (Turbo / Supercharger) + Straight-Cut Gearbox Whine
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private gearboxOsc: OscillatorNode | null = null;
  private gearboxGain: GainNode | null = null;

  // Electric Motor Inverter Layer (Pure EV + Hybrid Torque Fill)
  private evOsc1: OscillatorNode | null = null;
  private evOsc2: OscillatorNode | null = null;
  private evFilter: BiquadFilterNode | null = null;
  private evGain: GainNode | null = null;

  // Tire screech, Nitro & Stadium Crowd Cheering layers
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroSubOsc: OscillatorNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilterLow: BiquadFilterNode | null = null;
  private crowdFilterHigh: BiquadFilterNode | null = null;

  private profile: EngineSoundProfile = getEngineSoundProfile(1);
  private previewUntilMs = 0;
  private previewStartMs = 0;
  private previewTimerId: number | null = null;

  private initialized = false;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public getProfile(): EngineSoundProfile {
    return this.profile;
  }

  public setCarProfile(profile: EngineSoundProfile): void {
    this.profile = profile;
    this.applyProfileNodes();
  }

  private applyProfileNodes(): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const p = this.profile;

    if (this.engineOsc1) this.engineOsc1.type = p.wave1;
    if (this.engineOsc2) this.engineOsc2.type = p.wave2;
    if (this.engineOsc3) this.engineOsc3.type = p.wave3;

    this.osc1Gain?.gain.setTargetAtTime(p.mix1, now, 0.03);
    this.osc2Gain?.gain.setTargetAtTime(p.mix2, now, 0.03);
    this.osc3Gain?.gain.setTargetAtTime(p.mix3, now, 0.03);
    this.subGain?.gain.setTargetAtTime(p.subMix, now, 0.03);

    if (this.exhaustShaper) {
      this.exhaustShaper.curve = createSaturationCurve(p.raspDrive);
    }
    if (this.exhaustFormant) {
      this.exhaustFormant.frequency.setTargetAtTime(p.formantHz, now, 0.04);
      this.exhaustFormant.Q.setTargetAtTime(p.formantQ, now, 0.04);
    }
    if (this.burbleLfo) {
      this.burbleLfo.frequency.setTargetAtTime(p.burbleRateHz, now, 0.04);
    }
    if (this.burbleGain) {
      this.burbleGain.gain.setTargetAtTime(p.burbleDepth * 190, now, 0.04);
    }
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.44;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Shared white noise buffer for tire screech, nitro, turbo BOV & backfire pops
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        out[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = noiseBuf;

      // 1. Multi-Oscillator Combustion Engine Synth -> WaveShaper -> Exhaust Formant -> LP Filter -> Engine Gain
      const engineSum = ctx.createGain();
      engineSum.gain.value = 0.52;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';

      const osc1Gain = ctx.createGain();
      const osc2Gain = ctx.createGain();
      const osc3Gain = ctx.createGain();
      const subGain = ctx.createGain();

      osc1.connect(osc1Gain);
      osc2.connect(osc2Gain);
      osc3.connect(osc3Gain);
      subOsc.connect(subGain);

      osc1Gain.connect(engineSum);
      osc2Gain.connect(engineSum);
      osc3Gain.connect(engineSum);
      subGain.connect(engineSum);

      const shaper = ctx.createWaveShaper();
      shaper.oversample = '2x';

      const formant = ctx.createBiquadFilter();
      formant.type = 'peaking';
      formant.gain.value = 6.5;

      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 380;
      engineFilter.Q.value = 2.4;

      // Cross-plane / muscle uneven burble LFO modulating the LP filter cutoff
      const burbleLfo = ctx.createOscillator();
      burbleLfo.type = 'sine';
      burbleLfo.frequency.value = 12;
      const burbleGain = ctx.createGain();
      burbleGain.gain.value = 0;
      burbleLfo.connect(burbleGain);
      burbleGain.connect(engineFilter.frequency);

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      engineSum.connect(shaper);
      shaper.connect(formant);
      formant.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();
      osc3.start();
      subOsc.start();
      burbleLfo.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineOsc3 = osc3;
      this.engineSubOsc = subOsc;
      this.osc1Gain = osc1Gain;
      this.osc2Gain = osc2Gain;
      this.osc3Gain = osc3Gain;
      this.subGain = subGain;
      this.burbleLfo = burbleLfo;
      this.burbleGain = burbleGain;
      this.exhaustShaper = shaper;
      this.exhaustFormant = formant;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // 2. Forced Induction (Turbo / Supercharger Spool) & Straight-Cut Gearbox Whine
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 900;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0.0;
      turboOsc.connect(turboGain);
      turboGain.connect(master);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      const gearboxOsc = ctx.createOscillator();
      gearboxOsc.type = 'triangle';
      gearboxOsc.frequency.value = 600;
      const gearboxGain = ctx.createGain();
      gearboxGain.gain.value = 0.0;
      gearboxOsc.connect(gearboxGain);
      gearboxGain.connect(master);
      gearboxOsc.start();
      this.gearboxOsc = gearboxOsc;
      this.gearboxGain = gearboxGain;

      // 3. Electric Motor Inverter Harmonics (Pure EV Hypercars & Hybrids)
      const evOsc1 = ctx.createOscillator();
      evOsc1.type = 'sine';
      evOsc1.frequency.value = 180;
      const evOsc2 = ctx.createOscillator();
      evOsc2.type = 'triangle';
      evOsc2.frequency.value = 270;
      const evOsc2Gain = ctx.createGain();
      evOsc2Gain.gain.value = 0.34;

      const evFilter = ctx.createBiquadFilter();
      evFilter.type = 'bandpass';
      evFilter.frequency.value = 900;
      evFilter.Q.value = 1.4;

      const evGain = ctx.createGain();
      evGain.gain.value = 0.0;

      evOsc1.connect(evFilter);
      evOsc2.connect(evOsc2Gain);
      evOsc2Gain.connect(evFilter);
      evFilter.connect(evGain);
      evGain.connect(master);

      evOsc1.start();
      evOsc2.start();
      this.evOsc1 = evOsc1;
      this.evOsc2 = evOsc2;
      this.evFilter = evFilter;
      this.evGain = evGain;

      // 4. Tire Screech (bandpass filtered white noise)
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1680;
      screechFilter.Q.value = 5.5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0.0;

      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      screechSrc.start();

      this.screechFilter = screechFilter;
      this.screechGain = screechGain;

      // 5. Nitro Whoosh (bandpass hiss + bass roar)
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;

      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 950;
      nitroFilter.Q.value = 1.2;

      const nitroSub = ctx.createOscillator();
      nitroSub.type = 'sawtooth';
      nitroSub.frequency.value = 55;

      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0.0;

      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroSub.connect(nitroGain);
      nitroGain.connect(master);

      nitroSrc.start();
      nitroSub.start();

      this.nitroFilter = nitroFilter;
      this.nitroSubOsc = nitroSub;
      this.nitroGain = nitroGain;

      // 6. Stadium Crowd Cheering Ambience (dual vocal-formant filtered noise bed)
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = noiseBuf;
      crowdSrc.loop = true;

      const crowdFilterLow = ctx.createBiquadFilter();
      crowdFilterLow.type = 'bandpass';
      crowdFilterLow.frequency.value = 620;
      crowdFilterLow.Q.value = 1.6;

      const crowdFilterHigh = ctx.createBiquadFilter();
      crowdFilterHigh.type = 'bandpass';
      crowdFilterHigh.frequency.value = 1580;
      crowdFilterHigh.Q.value = 2.1;

      const crowdHighMix = ctx.createGain();
      crowdHighMix.gain.value = 0.52;

      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.0;

      crowdSrc.connect(crowdFilterLow);
      crowdSrc.connect(crowdFilterHigh);
      crowdFilterLow.connect(crowdGain);
      crowdFilterHigh.connect(crowdHighMix);
      crowdHighMix.connect(crowdGain);
      crowdGain.connect(master);
      crowdSrc.start();

      this.crowdFilterLow = crowdFilterLow;
      this.crowdFilterHigh = crowdFilterHigh;
      this.crowdGain = crowdGain;

      this.initialized = true;
      this.applyProfileNodes();
    } catch {
      // Gracefully ignore audio errors on restricted devices
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.44, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Play a 2.1-second live engine rev blip in the Garage or Title Screen so players
   * can immediately hear the authentic sound of any of the 100 luxury cars.
   */
  public playRevPreview(profile: EngineSoundProfile): void {
    this.unlock();
    this.setCarProfile(profile);
    if (!this.initialized || !this.ctx || this.muted) return;

    if (this.previewTimerId !== null) {
      window.clearInterval(this.previewTimerId);
      this.previewTimerId = null;
    }

    const startMs = performance.now();
    this.previewStartMs = startMs;
    this.previewUntilMs = startMs + 2150;
    let triggeredLiftPop = false;

    const tickPreview = () => {
      const elapsed = performance.now() - this.previewStartMs;
      if (elapsed >= 2150) {
        if (this.previewTimerId !== null) {
          window.clearInterval(this.previewTimerId);
          this.previewTimerId = null;
        }
        this.previewUntilMs = 0;
        this.applyPowertrainRpm(0, false, false, 0, false);
        return;
      }

      // Realistic rev envelope:
      // 0..250ms: crisp idle purr
      // 250..1080ms: aggressive throttle rev to 96% redline
      // 1080..1240ms: redline hold / shift crackle
      // 1240..1950ms: off-throttle decel with overrun crackles / BOV
      // 1950..2150ms: smooth fade out
      let rpmNorm = 0.14;
      let throttle = false;
      let masterScale = 1.0;

      if (elapsed < 240) {
        rpmNorm = 0.14 + (elapsed / 240) * 0.06;
        throttle = false;
      } else if (elapsed < 1080) {
        const t = (elapsed - 240) / 840;
        rpmNorm = 0.2 + Math.pow(t, 0.78) * 0.78;
        throttle = true;
      } else if (elapsed < 1220) {
        rpmNorm = 0.96 + Math.sin(elapsed * 0.09) * 0.03;
        throttle = true;
      } else {
        if (!triggeredLiftPop) {
          triggeredLiftPop = true;
          if (this.profile.shiftStyle === 'turbo-bov' && this.profile.turboWhine > 0.25) {
            this.playGearShift();
          } else if (this.profile.backfireIntensity > 0.35) {
            this.playBackfirePop(this.profile.backfireIntensity);
          }
        }
        const t = Math.min(1, (elapsed - 1220) / 760);
        rpmNorm = 0.94 * (1 - t * 0.84);
        throttle = false;
        if (elapsed > 1920) {
          masterScale = Math.max(0, 1 - (elapsed - 1920) / 230);
        }
      }

      this.applyPowertrainRpm(rpmNorm, throttle, false, rpmNorm * 140, true, masterScale);
    };

    tickPreview();
    this.previewTimerId = window.setInterval(tickPreview, 25);
  }

  public stopRevPreview(): void {
    if (this.previewTimerId !== null) {
      window.clearInterval(this.previewTimerId);
      this.previewTimerId = null;
    }
    this.previewUntilMs = 0;
  }

  private applyPowertrainRpm(
    rpmNorm: number,
    throttle: boolean,
    nitroActive: boolean,
    speedKmh: number,
    active: boolean,
    gainScale = 1.0,
  ): void {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineOsc3 || !this.engineSubOsc || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.05);
      this.gearboxGain?.gain.setTargetAtTime(0, now, 0.05);
      this.evGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const p = this.profile;
    const clampedRpm = Number.isFinite(rpmNorm) ? Math.max(0, Math.min(1.08, rpmNorm)) : 0;
    const safeSpeed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
    const safeScale = clampGain(gainScale, 2);

    // Combustion oscillators tuned to exact cylinder count & firing order
    const baseFreq = clampFreq(p.idleFreqHz + clampedRpm * p.peakFreqSpanHz + (nitroActive ? 26 : 0), 22, 4800);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.028);
    this.engineOsc2.frequency.setTargetAtTime(clampFreq(baseFreq * p.harmonic2), now, 0.028);
    this.engineOsc3.frequency.setTargetAtTime(clampFreq(baseFreq * p.harmonic3), now, 0.028);
    this.engineSubOsc.frequency.setTargetAtTime(clampFreq(baseFreq * p.subRatio, 20, 2400), now, 0.032);

    const lpTarget = clampFreq(
      p.lpBaseHz + clampedRpm * p.lpSpanHz + (throttle ? 580 : 0) + (nitroActive ? 750 : 0),
      80,
      9500,
    );
    this.engineFilter.frequency.setTargetAtTime(lpTarget, now, 0.035);

    const combGain = clampGain(
      p.combustionGain * (0.12 + clampedRpm * 0.16 + (throttle ? 0.06 : 0)) * safeScale,
    );
    this.engineGain.gain.setTargetAtTime(combGain, now, 0.035);

    // Burble LFO slows down gently at idle and tightens up at mid RPM
    if (this.burbleLfo && this.burbleGain) {
      this.burbleLfo.frequency.setTargetAtTime(clampFreq(p.burbleRateHz * (0.75 + clampedRpm * 1.1), 1, 120), now, 0.05);
      const burbleAmp = Math.max(0, Math.min(600, p.burbleDepth * (throttle ? 130 : 210) * (1 - clampedRpm * 0.45)));
      this.burbleGain.gain.setTargetAtTime(burbleAmp, now, 0.05);
    }

    // Turbo / Supercharger Spool Whistle
    if (this.turboOsc && this.turboGain) {
      const turboActive = p.turboWhine > 0.01 && clampedRpm > 0.2;
      const spool = turboActive ? Math.pow(Math.max(0, clampedRpm - 0.2) / 0.8, 1.35) : 0;
      const turboFreq = clampFreq(620 + baseFreq * p.turboPitchMult * (0.55 + spool * 0.65), 120, 6200);
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.045);
      this.turboGain.gain.setTargetAtTime(
        clampGain(p.turboWhine * spool * (throttle ? 0.058 : 0.024) * safeScale),
        now,
        0.05,
      );
    }

    // Straight-Cut Racing Transmission Whine (Track GT / F1 / Prototypes / EV gear reducer)
    if (this.gearboxOsc && this.gearboxGain) {
      const speedNorm = Math.min(1, safeSpeed / 260);
      const gbFreq = clampFreq(320 + speedNorm * 1450 + clampedRpm * 520, 120, 6800);
      this.gearboxOsc.frequency.setTargetAtTime(gbFreq, now, 0.04);
      this.gearboxGain.gain.setTargetAtTime(
        clampGain(p.gearboxWhine * (0.012 + speedNorm * 0.045 + clampedRpm * 0.02) * safeScale),
        now,
        0.045,
      );
    }

    // Electric Motor Inverter Layer (Pure EV + Hybrid Torque Fill)
    if (this.evOsc1 && this.evOsc2 && this.evFilter && this.evGain) {
      if (p.evWhine > 0.01) {
        const evFreq = clampFreq(p.evBaseHz + Math.pow(clampedRpm, 0.9) * p.evSpanHz + (nitroActive ? 220 : 0), 60, 7200);
        this.evOsc1.frequency.setTargetAtTime(evFreq, now, 0.03);
        this.evOsc2.frequency.setTargetAtTime(clampFreq(evFreq * 1.504, 90, 11000), now, 0.03);
        this.evFilter.frequency.setTargetAtTime(clampFreq(evFreq * 1.65, 100, 7200), now, 0.04);
        const evLvl = clampGain(
          p.evWhine *
            (p.combustionGain <= 0.01
              ? 0.06 + clampedRpm * 0.19 + (throttle ? 0.05 : 0)
              : 0.025 + clampedRpm * 0.06) *
            safeScale,
        );
        this.evGain.gain.setTargetAtTime(evLvl, now, 0.04);
      } else {
        this.evGain.gain.setTargetAtTime(0, now, 0.05);
      }
    }
  }

  public updateLoop(params: {
    active: boolean;
    rpm: number;
    maxRpm: number;
    throttle: boolean;
    drifting: boolean;
    driftAngleDeg: number;
    nitroActive: boolean;
    speedKmh: number;
    crowdLevel?: number;
  }): void {
    if (!this.initialized || !this.ctx) return;

    // Do not silence an active Garage/Title rev preview while on title screen
    if (!params.active && performance.now() < this.previewUntilMs) {
      return;
    }

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1, params.rpm / Math.max(1, params.maxRpm)));

    this.applyPowertrainRpm(
      rpmNorm,
      params.throttle,
      params.nitroActive,
      params.speedKmh,
      params.active,
    );

    if (!params.active) {
      this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.05);
      this.crowdGain?.gain.setTargetAtTime(0, now, 0.14);
      return;
    }

    // Stadium crowd cheer ambience swells when cars rush past the grandstands
    if (this.crowdGain && this.crowdFilterLow && this.crowdFilterHigh) {
      const lvl = Math.max(0, Math.min(1, params.crowdLevel ?? 0));
      this.crowdGain.gain.setTargetAtTime(lvl * 0.16, now, 0.12);
      this.crowdFilterLow.frequency.setTargetAtTime(540 + lvl * 280, now, 0.15);
      this.crowdFilterHigh.frequency.setTargetAtTime(1420 + lvl * 540, now, 0.15);
    }

    // Tire screech proportional to drift angle
    if (this.screechGain && this.screechFilter) {
      const screechLevel = params.drifting ? Math.min(0.18, (params.driftAngleDeg / 38) * 0.18) : 0;
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.045);
      this.screechFilter.frequency.setTargetAtTime(1400 + Math.min(600, params.speedKmh * 3), now, 0.06);
    }

    // Nitro turbine bass + hiss
    if (this.nitroGain && this.nitroFilter && this.nitroSubOsc) {
      this.nitroGain.gain.setTargetAtTime(params.nitroActive ? 0.16 : 0, now, 0.04);
      this.nitroFilter.frequency.setTargetAtTime(params.nitroActive ? 1400 + rpmNorm * 800 : 600, now, 0.06);
      this.nitroSubOsc.frequency.setTargetAtTime(params.nitroActive ? 68 + rpmNorm * 44 : 45, now, 0.06);
    }
  }

  public playGearShift(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const style = this.profile.shiftStyle;

    if (style === 'ev-smooth') {
      // Subtle electric harmonic pulse
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    if (style === 'silky-auto') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    // Punchy ignition-cut thump for DCT / F1 / Turbo cars
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = style === 'f1-seamless' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(style === 'f1-seamless' ? 320 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(style === 'f1-seamless' ? 140 : 56, now + 0.075);
    g.gain.setValueAtTime(style === 'f1-seamless' ? 0.17 : 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);

    // Turbo Blow-Off Valve flutter ("pshhh-tutu") for Twin-Turbo & Quad-Turbo cars!
    if (style === 'turbo-bov' && this.noiseBuf) {
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.048;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3400 - i * 480, t);
        bp.Q.value = 4.2;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.11 * (1 - i * 0.26), t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(this.masterGain);
        src.start(t);
        src.stop(t + 0.045);
      }
    }
  }

  /**
   * Synthesize authentic exhaust overrun crackles & backfire pops when lifting throttle at high RPM.
   */
  public playBackfirePop(intensity = 0.7): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const clamped = Math.max(0.1, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    const popCount = clamped > 0.7 ? 3 : 2;

    for (let i = 0; i < popCount; i++) {
      const t = now + i * (0.065 + Math.random() * 0.045);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 + Math.random() * 520, t);
      bp.Q.value = 1.6;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24 * clamped * (1 - i * 0.22), t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.048);

      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.055);
    }
  }

  public playCollision(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, intensity));

    // Low impact thud
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.18);
    g.gain.setValueAtTime(0.45 * clamped, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);

    // Metallic crunch burst
    const len = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28 * clamped, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    noise.start(now);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(isGo ? 0.18 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.14));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.16));
  }

  public playLapFanfare(isFinish: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.18, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + (isFinish ? 0.42 : 0.24));
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + (isFinish ? 0.44 : 0.26));
    });
  }

  /**
   * One-shot stadium crowd roar swell for race starts, best laps, final lap, and finish celebrations.
   */
  public playCrowdCheerSwell(intensity = 0.8): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const lvl = Math.max(0.25, Math.min(1, intensity));
    const dur = 1.9 + lvl * 0.7;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const bp1 = this.ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.setValueAtTime(520, now);
    bp1.frequency.exponentialRampToValueAtTime(1080, now + 0.45);
    bp1.frequency.exponentialRampToValueAtTime(640, now + dur);
    bp1.Q.value = 1.4;

    const bp2 = this.ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.setValueAtTime(1350, now);
    bp2.frequency.exponentialRampToValueAtTime(2250, now + 0.5);
    bp2.frequency.exponentialRampToValueAtTime(1450, now + dur);
    bp2.Q.value = 2.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22 * lvl, now + 0.32);
    g.gain.setValueAtTime(0.2 * lvl, now + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp1);
    src.connect(bp2);
    bp1.connect(g);
    bp2.connect(g);
    g.connect(this.masterGain);

    src.start(now);
    src.stop(now + dur + 0.05);
  }

  public dispose(): void {
    this.stopRevPreview();
    if (this.ctx) {
      if (this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
      this.ctx = null;
    }
    this.initialized = false;
  }
}
