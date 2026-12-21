export type SoundscapeId = 'rain' | 'white' | 'cafe';

export interface AmbientAudioState {
  activeSound: SoundscapeId | null;
  playing: boolean;
  volume: number; // 0 to 1
  muted: boolean;
}

type Listener = (state: AmbientAudioState) => void;

const VOLUME_STORAGE_KEY = 'scarvex_ambient_volume_v1';

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0 && num <= 1) return num;
    }
  } catch {
    // ignore storage errors
  }
  return 0.55;
}

/**
 * Shared singleton Web Audio API procedural soundscape synthesizer.
 * Zero external files — works offline with smooth gain ramps and natural acoustic shaping.
 */
class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private activeIntervals: number[] = [];

  private state: AmbientAudioState = {
    activeSound: null,
    playing: false,
    volume: readStoredVolume(),
    muted: false,
  };

  private listeners = new Set<Listener>();

  getState(): AmbientAudioState {
    return { ...this.state };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    type: 'white' | 'pink' | 'brown',
    durationSec = 4,
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      if (type === 'white') {
        for (let i = 0; i < length; i++) {
          output[i] = Math.random() * 2 - 1;
        }
      } else if (type === 'pink') {
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
          b6 = white * 0.115926;
        }
      } else {
        // Brown noise
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          output[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = output[i];
          output[i] *= 2.6;
        }
      }
    }
    return buffer;
  }

  private teardownGraph(): void {
    for (const id of this.activeIntervals) {
      window.clearInterval(id);
    }
    this.activeIntervals = [];

    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // already stopped/disconnected
      }
    }
    this.activeNodes = [];
  }

  private buildSoundscapeGraph(sound: SoundscapeId): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    this.teardownGraph();

    if (sound === 'white') {
      // Soft study white/pink blend shaped for long focus without ear fatigue
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'white', 4);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 110;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3800;

      const trim = ctx.createGain();
      trim.gain.value = 0.22;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(trim);
      trim.connect(this.masterGain);
      src.start();

      this.activeNodes.push(src, hp, lp, trim);
    } else if (sound === 'rain') {
      // Layered steady rainfall with natural slow atmospheric swell + soft high patter
      const rainBed = ctx.createBufferSource();
      rainBed.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
      rainBed.loop = true;

      const rainHp = ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.value = 220;

      const rainLp = ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 1650;

      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.72;

      // Gentle slow rain intensity LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.13;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.14;
      lfo.connect(lfoDepth);
      lfoDepth.connect(bedGain.gain);

      rainBed.connect(rainHp);
      rainHp.connect(rainLp);
      rainLp.connect(bedGain);
      bedGain.connect(this.masterGain);

      // Subtle high-frequency raindrop shimmer
      const patter = ctx.createBufferSource();
      patter.buffer = this.createNoiseBuffer(ctx, 'white', 3);
      patter.loop = true;

      const patterBp = ctx.createBiquadFilter();
      patterBp.type = 'bandpass';
      patterBp.frequency.value = 4400;
      patterBp.Q.value = 1.4;

      const patterGain = ctx.createGain();
      patterGain.gain.value = 0.055;

      patter.connect(patterBp);
      patterBp.connect(patterGain);
      patterGain.connect(this.masterGain);

      rainBed.start();
      lfo.start();
      patter.start();

      this.activeNodes.push(
        rainBed,
        rainHp,
        rainLp,
        bedGain,
        lfo,
        lfoDepth,
        patter,
        patterBp,
        patterGain,
      );
    } else if (sound === 'cafe') {
      // Warm cozy coffee shop room rumble + soft modulated ambient chatter murmur + occasional soft cup clinks
      const room = ctx.createBufferSource();
      room.buffer = this.createNoiseBuffer(ctx, 'brown', 5);
      room.loop = true;

      const roomLp = ctx.createBiquadFilter();
      roomLp.type = 'lowpass';
      roomLp.frequency.value = 360;

      const roomGain = ctx.createGain();
      roomGain.gain.value = 0.55;

      room.connect(roomLp);
      roomLp.connect(roomGain);
      roomGain.connect(this.masterGain);

      // Mid-band conversational murmur layer 1
      const murmur1 = ctx.createBufferSource();
      murmur1.buffer = this.createNoiseBuffer(ctx, 'pink', 6);
      murmur1.loop = true;

      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.value = 640;
      bp1.Q.value = 2.1;

      const mGain1 = ctx.createGain();
      mGain1.gain.value = 0.34;

      const lfo1 = ctx.createOscillator();
      lfo1.frequency.value = 0.27;
      const lfo1Depth = ctx.createGain();
      lfo1Depth.gain.value = 0.14;
      lfo1.connect(lfo1Depth);
      lfo1Depth.connect(mGain1.gain);

      murmur1.connect(bp1);
      bp1.connect(mGain1);
      mGain1.connect(this.masterGain);

      // Mid-band conversational murmur layer 2
      const murmur2 = ctx.createBufferSource();
      murmur2.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
      murmur2.loop = true;

      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 1180;
      bp2.Q.value = 2.6;

      const mGain2 = ctx.createGain();
      mGain2.gain.value = 0.2;

      const lfo2 = ctx.createOscillator();
      lfo2.frequency.value = 0.19;
      const lfo2Depth = ctx.createGain();
      lfo2Depth.gain.value = 0.09;
      lfo2.connect(lfo2Depth);
      lfo2Depth.connect(mGain2.gain);

      murmur2.connect(bp2);
      bp2.connect(mGain2);
      mGain2.connect(this.masterGain);

      room.start();
      murmur1.start();
      murmur2.start();
      lfo1.start();
      lfo2.start();

      // Subtle organic ceramic cup / background cafe ambience chimes
      const clinkInterval = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || !this.state.playing || this.state.activeSound !== 'cafe') {
          return;
        }
        if (Math.random() > 0.45) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1900 + Math.random() * 900, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.012, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start(now);
          osc.stop(now + 0.16);
        } catch {
          // ignore
        }
      }, 2400);

      this.activeIntervals.push(clinkInterval);
      this.activeNodes.push(
        room,
        roomLp,
        roomGain,
        murmur1,
        bp1,
        mGain1,
        lfo1,
        lfo1Depth,
        murmur2,
        bp2,
        mGain2,
        lfo2,
        lfo2Depth,
      );
    }

    this.applyVolumeGain();
  }

  private applyVolumeGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.state.playing && !this.state.muted ? Math.max(0.0001, this.state.volume * 0.75) : 0.0001;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  play(sound: SoundscapeId): void {
    const switching = this.state.activeSound !== sound || this.activeNodes.length === 0;
    this.state.activeSound = sound;
    this.state.playing = true;
    this.state.muted = false;
    if (switching) {
      this.buildSoundscapeGraph(sound);
    } else {
      this.ensureContext();
      this.applyVolumeGain();
    }
    this.emit();
  }

  toggleSound(sound: SoundscapeId): void {
    if (this.state.activeSound === sound && this.state.playing) {
      this.pause();
    } else {
      this.play(sound);
    }
  }

  togglePlayPause(): void {
    if (this.state.playing) {
      this.pause();
    } else {
      this.play(this.state.activeSound ?? 'rain');
    }
  }

  pause(): void {
    this.state.playing = false;
    this.applyVolumeGain();
    this.emit();
  }

  stop(): void {
    this.state.playing = false;
    this.state.activeSound = null;
    this.applyVolumeGain();
    window.setTimeout(() => {
      if (!this.state.playing) {
        this.teardownGraph();
      }
    }, 260);
    this.emit();
  }

  setVolume(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.state.volume = clamped;
    if (clamped > 0 && this.state.muted) {
      this.state.muted = false;
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
    this.applyVolumeGain();
    this.emit();
  }

  toggleMute(): void {
    this.state.muted = !this.state.muted;
    this.applyVolumeGain();
    this.emit();
  }
}

export const ambientAudio = new AmbientSoundscapeEngine();
