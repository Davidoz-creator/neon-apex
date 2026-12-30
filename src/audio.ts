// Procedural sound: no audio files, everything is synthesised with the Web Audio API.

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private muted = false;

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.25;
    this.master.connect(ctx.destination);

    // Engine: a sawtooth plus a square sub-octave through a low-pass filter.
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 2.5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 48;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 24;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();
    this.engineOsc = osc;
    this.engineSub = sub;
    this.engineGain = gain;
    this.engineFilter = filter;

    // Tyre squeal: looped band-passed noise whose gain follows the slip angle.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1650;
    band.Q.value = 1.35;
    const driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    noise.connect(band);
    band.connect(driftGain);
    driftGain.connect(this.master);
    noise.start();
    this.driftGain = driftGain;
  }

  /** Call every frame with 0..1 slip intensity; 0 fades the tyre squeal out. */
  setDrift(intensity: number): void {
    if (!this.driftGain || !this.ctx) return;
    const amount = Math.max(0, Math.min(1, intensity));
    this.driftGain.gain.setTargetAtTime(amount * 0.24, this.ctx.currentTime, 0.04);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.25, this.ctx.currentTime, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Call every frame with the current speed; smoothly bends pitch and volume. */
  setEngine(kmh: number, boosting: boolean, running: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineSub || !this.engineGain || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    const ratio = Math.min(1, kmh / 300);
    const freq = 46 + ratio * 150 + (boosting ? 28 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(380 + ratio * 1400 + (boosting ? 500 : 0), t, 0.08);
    this.engineGain.gain.setTargetAtTime(running ? 0.16 + ratio * 0.2 : 0.04, t, 0.12);
  }

  nearMiss(): void {
    this.blip(880, 1320, 0.16, "triangle", 0.22);
  }

  driftBank(): void {
    this.blip(520, 1180, 0.28, "triangle", 0.24);
  }

  hit(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.35), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.18));
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start();
  }

  start(): void {
    this.blip(320, 640, 0.18, "sawtooth", 0.18);
  }

  gameOver(): void {
    this.blip(220, 70, 0.6, "sawtooth", 0.22);
  }

  private blip(from: number, to: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }
}
