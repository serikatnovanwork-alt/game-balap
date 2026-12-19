/**
 * Real-time procedural Web Audio API sound designer for Apex Horizon.
 * Zero external audio files — all sounds synthesized dynamically.
 */
export class RacingAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroSubOsc: OscillatorNode | null = null;

  private initialized = false;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 1. Engine Synth: Sawtooth + Triangle -> Lowpass Filter -> Engine Gain
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      engineFilter.Q.value = 3.0;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 62;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 124;

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.45;

      osc1.connect(engineFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Shared white noise buffer for tire screech & nitro turbine hiss
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        out[i] = Math.random() * 2 - 1;
      }

      // 2. Tire Screech (bandpass filtered white noise)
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

      // 3. Nitro Whoosh (highpass hiss + bass roar)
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

      this.initialized = true;
    } catch {
      // Gracefully ignore audio errors on restricted devices
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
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
  }): void {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, params.rpm / params.maxRpm));
    const baseFreq = 52 + rpmNorm * 195 + (params.nitroActive ? 28 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.035);
    this.engineFilter.frequency.setTargetAtTime(260 + rpmNorm * 1650 + (params.throttle ? 450 : 0), now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.11 + rpmNorm * 0.14 + (params.throttle ? 0.05 : 0), now, 0.04);

    // Tire screech proportional to drift angle
    if (this.screechGain && this.screechFilter) {
      const screechLevel = params.drifting ? Math.min(0.18, (params.driftAngleDeg / 38) * 0.18) : 0;
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.045);
      this.screechFilter.frequency.setTargetAtTime(1400 + Math.min(600, params.speedKmh * 3), now, 0.06);
    }

    // Nitro turbine bass + hiss
    if (this.nitroGain && this.nitroFilter && this.nitroSubOsc) {
      this.nitroGain.gain.setTargetAtTime(params.nitroActive ? 0.17 : 0, now, 0.04);
      this.nitroFilter.frequency.setTargetAtTime(params.nitroActive ? 1400 + rpmNorm * 800 : 600, now, 0.06);
      this.nitroSubOsc.frequency.setTargetAtTime(params.nitroActive ? 68 + rpmNorm * 44 : 45, now, 0.06);
    }
  }

  public playGearShift(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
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

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
