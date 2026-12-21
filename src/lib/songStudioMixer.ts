import type { MusicGenre, MusicalBlueprint, SongSection } from '../types/music';

export type SongMixMode = 'full_song' | 'instrumental' | 'vocals_only';
export type BeatBalance = 'soft' | 'balanced' | 'punchy';

export interface StudioMixOptions {
  title: string;
  genre: MusicGenre;
  blueprint: MusicalBlueprint;
  sections: SongSection[];
  mixMode?: SongMixMode;
  beatBalance?: BeatBalance;
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

function parseMusicalKey(rawKey: string): { rootMidi: number; isMinor: boolean } {
  const cleaned = (rawKey || 'A minor').trim();
  const match = cleaned.match(/^([A-Ga-g])([#b♯♭])?\s*(m|min|minor|maj|major)?/i);
  if (!match) return { rootMidi: 57, isMinor: true }; // A3 minor default

  const letter = match[1].toUpperCase();
  const accidental = match[2] ? (match[2] === '♯' ? '#' : match[2] === '♭' ? 'B' : match[2].toUpperCase()) : '';
  const quality = (match[3] || '').toLowerCase();
  const isMinor = quality === 'm' || quality === 'min' || quality === 'minor';
  const semitone = NOTE_SEMITONES[`${letter}${accidental}`] ?? 9;

  // Keep root comfortably in C3..B3 (MIDI 48..59)
  return { rootMidi: 48 + semitone, isMinor };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getScaleSemitones(isMinor: boolean): number[] {
  return isMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
}

function getPentatonicSemitones(isMinor: boolean): number[] {
  return isMinor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
}

interface ChordDef {
  degree: number; // 0..6 in scale
  seventh?: boolean;
}

function getGenreProgression(genre: MusicGenre, isMinor: boolean, isBridge: boolean): ChordDef[] {
  if (isBridge) {
    return isMinor
      ? [{ degree: 3 }, { degree: 5 }, { degree: 2 }, { degree: 4, seventh: true }]
      : [{ degree: 3 }, { degree: 4 }, { degree: 5 }, { degree: 1, seventh: true }];
  }

  switch (genre) {
    case 'Rap':
    case 'Hip-Hop':
      return isMinor
        ? [{ degree: 0 }, { degree: 0 }, { degree: 5 }, { degree: 4 }]
        : [{ degree: 5 }, { degree: 5 }, { degree: 3 }, { degree: 4 }];
    case 'Lo-fi':
      return isMinor
        ? [{ degree: 0, seventh: true }, { degree: 3, seventh: true }, { degree: 5, seventh: true }, { degree: 4, seventh: true }]
        : [{ degree: 1, seventh: true }, { degree: 4, seventh: true }, { degree: 0, seventh: true }, { degree: 5, seventh: true }];
    case 'Pop':
    case 'Electronic':
      return isMinor
        ? [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }]
        : [{ degree: 0 }, { degree: 4 }, { degree: 5 }, { degree: 3 }];
    case 'Rock':
      return isMinor
        ? [{ degree: 0 }, { degree: 6 }, { degree: 5 }, { degree: 6 }]
        : [{ degree: 0 }, { degree: 3 }, { degree: 4 }, { degree: 3 }];
    case 'Acoustic':
    case 'Folk':
      return isMinor
        ? [{ degree: 0 }, { degree: 2 }, { degree: 6 }, { degree: 3 }]
        : [{ degree: 0 }, { degree: 3 }, { degree: 5 }, { degree: 4 }];
    case 'Classical':
    case 'Cinematic':
      return isMinor
        ? [{ degree: 0 }, { degree: 5 }, { degree: 3 }, { degree: 4 }]
        : [{ degree: 0 }, { degree: 5 }, { degree: 3 }, { degree: 4 }];
    default:
      return [{ degree: 0 }, { degree: 5 }, { degree: 2 }, { degree: 6 }];
  }
}

function buildChordNotes(rootMidi: number, scale: number[], chord: ChordDef): number[] {
  const degreeOffset = (deg: number) => {
    const oct = Math.floor(deg / 7);
    const idx = ((deg % 7) + 7) % 7;
    return scale[idx] + oct * 12;
  };

  const base = rootMidi + degreeOffset(chord.degree);
  const third = rootMidi + degreeOffset(chord.degree + 2);
  const fifth = rootMidi + degreeOffset(chord.degree + 4);
  const notes = [base, third, fifth];
  if (chord.seventh) {
    notes.push(rootMidi + degreeOffset(chord.degree + 6));
  }
  return notes;
}

interface GenreProfile {
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  chordOsc: OscillatorType;
  chordFilterHz: number;
  bassOsc: OscillatorType;
  leadOsc: OscillatorType;
  drumGain: number;
  bassGain: number;
  chordGain: number;
  leadGain: number;
  swing: number;
  arpeggiate: boolean;
  reverbWet: number;
}

function getGenreProfile(genre: MusicGenre): GenreProfile {
  switch (genre) {
    case 'Rap':
      return {
        kickSteps: [0, 6, 10],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 6, 8, 10, 11, 12, 14, 15],
        chordOsc: 'triangle',
        chordFilterHz: 1150,
        bassOsc: 'sine',
        leadOsc: 'triangle',
        drumGain: 0.78,
        bassGain: 0.72,
        chordGain: 0.24,
        leadGain: 0.16,
        swing: 0.014,
        arpeggiate: false,
        reverbWet: 0.14,
      };
    case 'Hip-Hop':
      return {
        kickSteps: [0, 7, 10],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
        chordOsc: 'triangle',
        chordFilterHz: 1300,
        bassOsc: 'triangle',
        leadOsc: 'sine',
        drumGain: 0.72,
        bassGain: 0.66,
        chordGain: 0.28,
        leadGain: 0.17,
        swing: 0.022,
        arpeggiate: false,
        reverbWet: 0.16,
      };
    case 'Pop':
      return {
        kickSteps: [0, 4, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 6, 10, 14, 15],
        chordOsc: 'sawtooth',
        chordFilterHz: 1700,
        bassOsc: 'triangle',
        leadOsc: 'triangle',
        drumGain: 0.68,
        bassGain: 0.56,
        chordGain: 0.26,
        leadGain: 0.22,
        swing: 0.004,
        arpeggiate: true,
        reverbWet: 0.2,
      };
    case 'Lo-fi':
      return {
        kickSteps: [0, 10],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
        chordOsc: 'sine',
        chordFilterHz: 950,
        bassOsc: 'sine',
        leadOsc: 'sine',
        drumGain: 0.46,
        bassGain: 0.52,
        chordGain: 0.34,
        leadGain: 0.18,
        swing: 0.028,
        arpeggiate: false,
        reverbWet: 0.24,
      };
    case 'Electronic':
      return {
        kickSteps: [0, 4, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 6, 10, 14],
        chordOsc: 'sawtooth',
        chordFilterHz: 2100,
        bassOsc: 'sawtooth',
        leadOsc: 'triangle',
        drumGain: 0.76,
        bassGain: 0.58,
        chordGain: 0.25,
        leadGain: 0.24,
        swing: 0,
        arpeggiate: true,
        reverbWet: 0.22,
      };
    case 'Rock':
      return {
        kickSteps: [0, 6, 8, 14],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
        chordOsc: 'sawtooth',
        chordFilterHz: 1850,
        bassOsc: 'sawtooth',
        leadOsc: 'sawtooth',
        drumGain: 0.78,
        bassGain: 0.54,
        chordGain: 0.24,
        leadGain: 0.18,
        swing: 0.005,
        arpeggiate: false,
        reverbWet: 0.18,
      };
    case 'Acoustic':
    case 'Folk':
      return {
        kickSteps: [0, 8],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
        chordOsc: 'triangle',
        chordFilterHz: 1550,
        bassOsc: 'sine',
        leadOsc: 'triangle',
        drumGain: 0.42,
        bassGain: 0.48,
        chordGain: 0.32,
        leadGain: 0.22,
        swing: 0.012,
        arpeggiate: true,
        reverbWet: 0.22,
      };
    case 'Classical':
      return {
        kickSteps: [0],
        snareSteps: [],
        hatSteps: [],
        chordOsc: 'triangle',
        chordFilterHz: 1450,
        bassOsc: 'sine',
        leadOsc: 'sine',
        drumGain: 0.22,
        bassGain: 0.44,
        chordGain: 0.36,
        leadGain: 0.26,
        swing: 0.006,
        arpeggiate: true,
        reverbWet: 0.3,
      };
    case 'Cinematic':
      return {
        kickSteps: [0, 10],
        snareSteps: [12],
        hatSteps: [0, 4, 8, 12],
        chordOsc: 'sawtooth',
        chordFilterHz: 1200,
        bassOsc: 'triangle',
        leadOsc: 'triangle',
        drumGain: 0.62,
        bassGain: 0.64,
        chordGain: 0.34,
        leadGain: 0.24,
        swing: 0,
        arpeggiate: true,
        reverbWet: 0.32,
      };
    default:
      return {
        kickSteps: [0, 4, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 6, 10, 14],
        chordOsc: 'triangle',
        chordFilterHz: 1500,
        bassOsc: 'triangle',
        leadOsc: 'triangle',
        drumGain: 0.64,
        bassGain: 0.56,
        chordGain: 0.28,
        leadGain: 0.2,
        swing: 0.008,
        arpeggiate: true,
        reverbWet: 0.2,
      };
  }
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec = 1.0): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createStudioReverbImpulse(ctx: BaseAudioContext, decaySec = 1.6): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * decaySec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.6);
      const white = Math.random() * 2 - 1;
      // Gentle warm low-pass damping on reverb tail
      lp = lp * 0.72 + white * 0.28;
      channelData[i] = lp * env;
    }
  }
  return impulse;
}

function scheduleKick(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  velocity: number,
  isDeep808: boolean,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isDeep808 ? 132 : 148, time);
  osc.frequency.exponentialRampToValueAtTime(isDeep808 ? 42 : 48, time + (isDeep808 ? 0.14 : 0.09));

  const dur = isDeep808 ? 0.34 : 0.2;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity, time + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

function scheduleSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  velocity: number,
  isSoft: boolean,
) {
  // Filtered noise snap
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(isSoft ? 1650 : 2300, time);
  filter.Q.setValueAtTime(0.9, time);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, time);
  nGain.gain.linearRampToValueAtTime(velocity * 0.65, time + 0.004);
  nGain.gain.exponentialRampToValueAtTime(0.0001, time + (isSoft ? 0.12 : 0.17));

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.2);

  // Tonal punch body
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(195, time);
  body.frequency.exponentialRampToValueAtTime(115, time + 0.06);
  const bGain = ctx.createGain();
  bGain.gain.setValueAtTime(0.0001, time);
  bGain.gain.linearRampToValueAtTime(velocity * 0.42, time + 0.003);
  bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

  body.connect(bGain);
  bGain.connect(dest);
  body.start(time);
  body.stop(time + 0.1);
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  velocity: number,
  open = false,
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(open ? 6200 : 8200, time);

  const gain = ctx.createGain();
  const dur = open ? 0.22 : 0.045;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity * 0.34, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + dur + 0.02);
}

function scheduleCrash(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  velocity: number,
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'highpass';
  bp.frequency.setValueAtTime(4200, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity * 0.26, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.15);

  noise.connect(bp);
  bp.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + 1.2);
}

function scheduleBassNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  durSec: number,
  velocity: number,
  oscType: OscillatorType,
) {
  const osc = ctx.createOscillator();
  osc.type = oscType;
  osc.frequency.setValueAtTime(midiToFreq(midi), time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(oscType === 'sawtooth' ? 420 : 320, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity, time + 0.015);
  gain.gain.setValueAtTime(velocity * 0.85, Math.max(time + 0.02, time + durSec * 0.75));
  gain.gain.exponentialRampToValueAtTime(0.0001, time + durSec);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + durSec + 0.03);
}

function scheduleChordPad(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midiNotes: number[],
  time: number,
  durSec: number,
  velocity: number,
  oscType: OscillatorType,
  filterHz: number,
  isPluck: boolean,
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isPluck ? filterHz * 1.35 : filterHz, time);
  if (isPluck) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, filterHz * 0.55), time + Math.min(0.45, durSec));
  }

  const gain = ctx.createGain();
  const atk = isPluck ? 0.012 : 0.08;
  const rel = isPluck ? Math.min(0.5, durSec) : durSec;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity / Math.sqrt(midiNotes.length), time + atk);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + rel);

  filter.connect(gain);
  gain.connect(dest);

  for (let i = 0; i < midiNotes.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.setValueAtTime(midiToFreq(midiNotes[i]), time);
    osc.detune.setValueAtTime((i - 1) * 4.5, time);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + rel + 0.04);
  }
}

function scheduleLeadNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  durSec: number,
  velocity: number,
  oscType: OscillatorType,
) {
  const osc = ctx.createOscillator();
  osc.type = oscType;
  osc.frequency.setValueAtTime(midiToFreq(midi), time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2800, time);
  filter.frequency.exponentialRampToValueAtTime(980, time + Math.max(0.08, durSec));

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(velocity, time + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + durSec);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + durSec + 0.04);
}

function detectSectionTypeAtTime(
  timeInVocal: number,
  vocalDur: number,
  sections: SongSection[],
): 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' {
  if (timeInVocal < 0) return 'intro';
  if (timeInVocal > vocalDur) return 'outro';
  if (!sections.length) {
    const pct = vocalDur > 0 ? timeInVocal / vocalDur : 0;
    if (pct < 0.12) return 'intro';
    if (pct > 0.88) return 'outro';
    if ((pct >= 0.3 && pct <= 0.5) || (pct >= 0.7 && pct <= 0.88)) return 'chorus';
    return 'verse';
  }
  const lastEnd = sections[sections.length - 1]?.endSec || vocalDur || 1;
  const scale = vocalDur > 0 && lastEnd > 0 ? vocalDur / lastEnd : 1;
  const found = sections.find(
    (s) => timeInVocal >= s.startSec * scale && timeInVocal <= s.endSec * scale,
  );
  const label = (found?.label || '').toLowerCase();
  if (label.includes('chorus')) return 'chorus';
  if (label.includes('bridge')) return 'bridge';
  if (label.includes('intro')) return 'intro';
  if (label.includes('outro')) return 'outro';
  return 'verse';
}

function encodeStereoWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numSamples = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;

  // Peak normalize gently to -0.8 dBFS so tracks sound crisp & never clip
  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(ch0[i]);
    const b = Math.abs(ch1[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const normGain = peak > 0.001 ? Math.min(1.6, 0.91 / peak) : 1;

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.max(-1, Math.min(1, ch0[i] * normGain));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const sR = Math.max(-1, Math.min(1, ch1[i] * normGain));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Produces a real stereo musical track (drums, bass, chords, catchy hook melody,
 * studio vocal EQ/doubler/plate-reverb & dynamic vocal clarity ducking) from
 * a Gemini neural vocal WAV + the song's MusicalBlueprint.
 */
export async function produceFullStudioSong(
  rawVocalBlob: Blob,
  options: StudioMixOptions,
): Promise<{ blob: Blob; durationSec: number }> {
  const mixMode: SongMixMode = options.mixMode ?? 'full_song';
  const beatBalance: BeatBalance = options.beatBalance ?? 'balanced';

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (!AudioCtx || !OfflineCtx) {
    return { blob: rawVocalBlob, durationSec: 0 };
  }

  // Decode incoming neural vocal WAV
  const decodeCtx = new AudioCtx();
  let vocalBuffer: AudioBuffer;
  try {
    const arr = await rawVocalBlob.arrayBuffer();
    vocalBuffer = await decodeCtx.decodeAudioData(arr.slice(0));
  } finally {
    decodeCtx.close().catch(() => {});
  }

  const bpm = Math.min(165, Math.max(66, Math.round(options.blueprint.bpm || 108)));
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const stepSec = beatSec / 4;

  const introSec = mixMode === 'vocals_only' ? 0.15 : Math.min(3.6, Math.max(1.8, barSec));
  const outroSec = mixMode === 'vocals_only' ? 0.6 : Math.min(4.2, Math.max(2.2, barSec));
  const totalSec = introSec + vocalBuffer.duration + outroSec;

  const sampleRate = 44100;
  const offline = new OfflineCtx(2, Math.ceil(totalSec * sampleRate), sampleRate);

  // Master mastering bus (compressor + stereo safety gain)
  const masterGain = offline.createGain();
  masterGain.gain.setValueAtTime(0.95, 0);

  const masterComp = offline.createDynamicsCompressor();
  masterComp.threshold.setValueAtTime(-12, 0);
  masterComp.knee.setValueAtTime(14, 0);
  masterComp.ratio.setValueAtTime(3.2, 0);
  masterComp.attack.setValueAtTime(0.006, 0);
  masterComp.release.setValueAtTime(0.18, 0);

  masterGain.connect(masterComp);
  masterComp.connect(offline.destination);

  const profile = getGenreProfile(options.genre);
  const reverbImpulse = createStudioReverbImpulse(offline, 1.55);
  const reverbNode = offline.createConvolver();
  reverbNode.buffer = reverbImpulse;
  const reverbBusGain = offline.createGain();
  reverbBusGain.gain.setValueAtTime(profile.reverbWet, 0);
  reverbNode.connect(reverbBusGain);
  reverbBusGain.connect(masterGain);

  // ── 1. Studio Vocal Chain (EQ + Stereo Doubler + Plate Reverb) ──
  if (mixMode !== 'instrumental') {
    const vocalSrc = offline.createBufferSource();
    vocalSrc.buffer = vocalBuffer;

    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(85, 0);

    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3100, 0);
    presence.Q.setValueAtTime(1.1, 0);
    presence.gain.setValueAtTime(2.6, 0);

    const airShelf = offline.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.setValueAtTime(8500, 0);
    airShelf.gain.setValueAtTime(1.6, 0);

    const vocalComp = offline.createDynamicsCompressor();
    vocalComp.threshold.setValueAtTime(-18, 0);
    vocalComp.ratio.setValueAtTime(3.5, 0);
    vocalComp.attack.setValueAtTime(0.005, 0);
    vocalComp.release.setValueAtTime(0.12, 0);

    const vocalLevel = mixMode === 'vocals_only' ? 1.0 : 1.08;
    const vocalGain = offline.createGain();
    vocalGain.gain.setValueAtTime(vocalLevel, 0);

    vocalSrc.connect(hp);
    hp.connect(presence);
    presence.connect(airShelf);
    airShelf.connect(vocalComp);
    vocalComp.connect(vocalGain);

    // Dry center vocal
    vocalGain.connect(masterGain);

    // Subtle stereo chorus / vocal doubler for musical richness
    const delayL = offline.createDelay(0.05);
    const delayR = offline.createDelay(0.05);
    delayL.delayTime.setValueAtTime(0.015, 0);
    delayR.delayTime.setValueAtTime(0.023, 0);

    const panL = offline.createStereoPanner();
    const panR = offline.createStereoPanner();
    panL.pan.setValueAtTime(-0.68, 0);
    panR.pan.setValueAtTime(0.68, 0);

    const doubleGain = offline.createGain();
    doubleGain.gain.setValueAtTime(0.24, 0);

    vocalGain.connect(delayL);
    delayL.connect(panL);
    panL.connect(doubleGain);

    vocalGain.connect(delayR);
    delayR.connect(panR);
    panR.connect(doubleGain);
    doubleGain.connect(masterGain);

    // Send vocal to studio plate reverb
    const vocalVerbSend = offline.createGain();
    vocalVerbSend.gain.setValueAtTime(0.75, 0);
    vocalGain.connect(vocalVerbSend);
    vocalVerbSend.connect(reverbNode);

    vocalSrc.start(introSec);
  }

  // ── 2. Full Genre-Authentic Musical Arrangement ──
  if (mixMode !== 'vocals_only') {
    const beatScale =
      mixMode === 'instrumental'
        ? 1.05
        : beatBalance === 'soft'
          ? 0.42
          : beatBalance === 'punchy'
            ? 0.78
            : 0.6;

    const musicBus = offline.createGain();
    musicBus.gain.setValueAtTime(beatScale, 0);

    // Gentle auto-ducking of backing music during vocal peaks so lyrics stay ultra-clear
    if (mixMode === 'full_song') {
      const vData = vocalBuffer.getChannelData(0);
      const winSize = Math.floor(vocalBuffer.sampleRate * 0.08);
      for (let pos = 0; pos < vData.length; pos += winSize) {
        let sumSq = 0;
        const end = Math.min(vData.length, pos + winSize);
        for (let j = pos; j < end; j++) sumSq += vData[j] * vData[j];
        const rms = Math.sqrt(sumSq / Math.max(1, end - pos));
        const t = introSec + pos / vocalBuffer.sampleRate;
        const duckFactor = rms > 0.045 ? 0.72 : 1.0;
        musicBus.gain.setTargetAtTime(beatScale * duckFactor, t, 0.045);
      }
      // Smooth musical fade-out at the very end of the outro
      const fadeStart = Math.max(introSec + vocalBuffer.duration + 0.3, totalSec - 1.6);
      musicBus.gain.setTargetAtTime(beatScale, introSec + vocalBuffer.duration, 0.08);
      musicBus.gain.setValueAtTime(beatScale, fadeStart);
      musicBus.gain.linearRampToValueAtTime(0.0001, totalSec - 0.04);
    } else {
      const fadeStart = Math.max(0.5, totalSec - 1.8);
      musicBus.gain.setValueAtTime(beatScale, fadeStart);
      musicBus.gain.linearRampToValueAtTime(0.0001, totalSec - 0.04);
    }

    musicBus.connect(masterGain);

    // Stereo chord/melody bus (with subtle reverb send for studio glue)
    const tonalBus = offline.createGain();
    tonalBus.gain.setValueAtTime(1.0, 0);
    tonalBus.connect(musicBus);
    tonalBus.connect(reverbNode);

    const drumBus = offline.createGain();
    drumBus.gain.setValueAtTime(profile.drumGain, 0);
    drumBus.connect(musicBus);

    const noiseBuf = createNoiseBuffer(offline, 1.3);
    const { rootMidi, isMinor } = parseMusicalKey(options.blueprint.musicalKey);
    const scale = getScaleSemitones(isMinor);
    const pentatonic = getPentatonicSemitones(isMinor);
    const seed = hashSeed(`${options.title}_${options.genre}_${options.blueprint.musicalKey}`);

    // Build a deterministic 8-step catchy chorus melody motif from the song title & scale
    const motifOffsets: number[] = [];
    for (let i = 0; i < 8; i++) {
      const pick = (seed + i * 7 + (i % 3) * 2) % pentatonic.length;
      motifOffsets.push(pentatonic[pick]);
    }
    // End the phrase memorably on root or fifth
    motifOffsets[7] = pentatonic[0];

    const totalBars = Math.ceil(totalSec / barSec);
    let prevSection: string = '';

    for (let bar = 0; bar < totalBars; bar++) {
      const barStart = bar * barSec;
      if (barStart >= totalSec - 0.1) break;

      const sectionType = detectSectionTypeAtTime(
        barStart - introSec,
        vocalBuffer.duration,
        options.sections,
      );
      const isChorus = sectionType === 'chorus';
      const isBridge = sectionType === 'bridge';
      const isIntro = sectionType === 'intro';
      const isOutro = sectionType === 'outro';

      const prog = getGenreProgression(options.genre, isMinor, isBridge);
      const chord = prog[bar % prog.length];
      const chordNotes = buildChordNotes(rootMidi + 12, scale, chord); // Octave 4 chords
      const bassMidi = rootMidi - 12 + (chordNotes[0] - (rootMidi + 12)); // Deep octave 2 bass

      // Crash cymbal on Chorus entry
      if (isChorus && prevSection !== 'chorus' && profile.drumGain > 0.3) {
        scheduleCrash(offline, drumBus, noiseBuf, barStart, 0.72);
      }
      prevSection = sectionType;

      // ── Chords & Harmonic Pad ──
      const chordEnergy = isChorus ? 1.22 : isIntro || isBridge ? 0.96 : isOutro ? 0.78 : 0.85;
      if (profile.arpeggiate) {
        // Flowing rhythmic arpeggio + warm pad
        scheduleChordPad(
          offline,
          tonalBus,
          chordNotes,
          barStart,
          Math.min(barSec, totalSec - barStart),
          profile.chordGain * 0.55 * chordEnergy,
          'triangle',
          profile.chordFilterHz * 0.8,
          false,
        );
        const arpSteps = isChorus ? 8 : 4;
        const arpInterval = barSec / arpSteps;
        for (let a = 0; a < arpSteps; a++) {
          const noteTime = barStart + a * arpInterval;
          if (noteTime >= totalSec - 0.15) break;
          const noteMidi = chordNotes[a % chordNotes.length] + (a >= chordNotes.length ? 12 : 0);
          scheduleLeadNote(
            offline,
            tonalBus,
            noteMidi,
            noteTime,
            arpInterval * 0.85,
            profile.chordGain * 0.52 * chordEnergy,
            profile.chordOsc === 'sawtooth' ? 'triangle' : profile.chordOsc,
          );
        }
      } else {
        // Rhythmic chord stabs / warm sustained chords
        const chordHits = isChorus ? [0, 8] : [0];
        for (const step of chordHits) {
          const hitTime = barStart + step * stepSec;
          if (hitTime >= totalSec - 0.15) break;
          scheduleChordPad(
            offline,
            tonalBus,
            chordNotes,
            hitTime,
            Math.min(barSec / chordHits.length, totalSec - hitTime),
            profile.chordGain * chordEnergy,
            profile.chordOsc,
            isChorus ? profile.chordFilterHz * 1.15 : profile.chordFilterHz,
            options.genre === 'Rock' || options.genre === 'Pop',
          );
        }
      }

      // ── Bassline (Warm groove locked to chord root & fifth) ──
      if (!isOutro) {
        const bassSteps = isChorus ? [0, 6, 8, 14] : isIntro || isBridge ? [0, 8] : [0, 10];
        for (let bIdx = 0; bIdx < bassSteps.length; bIdx++) {
          const step = bassSteps[bIdx];
          const t = barStart + step * stepSec;
          if (t >= totalSec - 0.12) break;
          const note = bIdx === bassSteps.length - 1 && bassSteps.length > 2 ? bassMidi + 7 : bassMidi;
          const dur = Math.min(beatSec * 1.4, totalSec - t);
          scheduleBassNote(
            offline,
            musicBus,
            note,
            t,
            dur,
            profile.bassGain * (isChorus ? 1.1 : 0.92),
            profile.bassOsc,
          );
        }
      }

      // ── Catchy Lead Melody Hook (shines on Intro, Chorus, Bridge & Karaoke) ──
      const playHook = isIntro || isChorus || isBridge || mixMode === 'instrumental';
      if (playHook && !isOutro) {
        const hookGain =
          mixMode === 'instrumental'
            ? profile.leadGain * 1.25
            : isIntro
              ? profile.leadGain * 1.05
              : isChorus
                ? profile.leadGain * 0.95
                : profile.leadGain * 0.65;

        for (let m = 0; m < 8; m++) {
          // Leave subtle musical breathing room on some eighth-notes
          if ((seed + bar + m) % 5 === 0 && m !== 0) continue;
          const t = barStart + m * (beatSec / 2);
          if (t >= totalSec - 0.15) break;
          const noteMidi = rootMidi + 24 + motifOffsets[(m + bar) % motifOffsets.length];
          scheduleLeadNote(
            offline,
            tonalBus,
            noteMidi,
            t,
            beatSec * 0.48,
            hookGain,
            profile.leadOsc,
          );
        }
      }

      // ── Genre Drums (16-step groove; sparse in Intro/Bridge/Outro, full in Verse/Chorus) ──
      const drumsActive = !isOutro && (profile.drumGain > 0.25 || isChorus);
      if (drumsActive) {
        const isDeep808 = options.genre === 'Rap' || options.genre === 'Hip-Hop';
        const isSoftDrum =
          options.genre === 'Lo-fi' || options.genre === 'Acoustic' || options.genre === 'Folk';

        for (let step = 0; step < 16; step++) {
          const swingOffset = step % 2 === 1 ? profile.swing : 0;
          const t = barStart + step * stepSec + swingOffset;
          if (t >= totalSec - 0.08) break;

          // Keep Intro & Bridge grooving lightly without overpowering
          if (isIntro && step > 0 && step % 4 !== 0) continue;

          if (profile.kickSteps.includes(step)) {
            scheduleKick(offline, drumBus, t, isChorus ? 0.96 : 0.82, isDeep808);
          }
          if (!isIntro && !isBridge && profile.snareSteps.includes(step)) {
            scheduleSnare(offline, drumBus, noiseBuf, t, isChorus ? 0.86 : 0.72, isSoftDrum);
          }
          if (profile.hatSteps.includes(step)) {
            const accent = step % 4 === 2 ? 0.72 : 0.45;
            const open = isChorus && step === 14;
            scheduleHat(offline, drumBus, noiseBuf, t, accent, open);
          }
        }
      }
    }
  }

  const rendered = await offline.startRendering();
  const wavBlob = encodeStereoWavBlob(rendered);
  return { blob: wavBlob, durationSec: rendered.duration };
}
