export function downsampleFloat32To16k(
  samples: Float32Array,
  inputSampleRate: number
): Float32Array {
  if (!inputSampleRate || inputSampleRate === 16000) {
    return samples;
  }
  const ratio = inputSampleRate / 16000;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < samples.length; i++) {
      accum += samples[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function floatTo16BitPcmBase64(float32Array: Float32Array): string {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function encodeFloatChunksTo16kWavAndPcm(
  chunks: Float32Array[],
  inputSampleRate: number
): { wavBase64: string; pcm16kBase64: string } {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  const resampled = downsampleFloat32To16k(merged, inputSampleRate);
  const pcmByteLen = resampled.length * 2;
  const wavBuf = new ArrayBuffer(44 + pcmByteLen);
  const view = new DataView(wavBuf);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmByteLen, true);

  for (let i = 0; i < resampled.length; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const allBytes = new Uint8Array(wavBuf);
  const pcmBytes = new Uint8Array(wavBuf, 44);
  const toB64 = (arr: Uint8Array) => {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < arr.length; i += chunkSize) {
      binary += String.fromCharCode(...arr.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  return {
    wavBase64: toB64(allBytes),
    pcm16kBase64: toB64(pcmBytes),
  };
}

export function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return samples;
}

export class PcmPlaybackQueue {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioContext({ sampleRate: 24000 });
      } catch {
        this.ctx = new AudioContext();
      }
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.connect(this.ctx.destination);
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  warmUp() {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  enqueueBase64Pcm(base64: string, onEndedAll?: () => void) {
    const ctx = this.ensureContext();
    const float32 = base64PcmToFloat32(base64);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    if (this.analyser) {
      source.connect(this.analyser);
    } else {
      source.connect(ctx.destination);
    }

    const startAt = Math.max(ctx.currentTime + 0.01, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + audioBuffer.duration;
    this.activeSources.push(source);

    source.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== source);
      if (this.activeSources.length === 0 && onEndedAll) {
        onEndedAll();
      }
    };
  }

  getAmplitude(): number {
    if (!this.analyser || !this.freqData || this.activeSources.length === 0) {
      return 0;
    }
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    for (let i = 0; i < this.freqData.length; i++) {
      sum += this.freqData[i];
    }
    return Math.min(1, sum / (this.freqData.length * 140));
  }

  interrupt() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    this.activeSources = [];
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
  }

  dispose() {
    this.interrupt();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.analyser = null;
  }
}

export function computeRmsLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 4.5);
}

let sharedTtsCtx: AudioContext | null = null;
let activeTtsSource: AudioBufferSourceNode | null = null;
let sharedTtsAnalyser: AnalyserNode | null = null;
let sharedTtsFreqData: Uint8Array<ArrayBuffer> | null = null;

export type SpokenLanguage = 'bn' | 'hi' | 'en';

export function resolveSpokenLanguage(
  text: string,
  personaId: 'gf' | 'jarvis'
): SpokenLanguage {
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasHindi = /[\u0900-\u097F]/.test(text);

  if (personaId === 'gf') {
    // GF Mode locks preferred speech language primarily to Bangla
    if (hasHindi && !hasBengali && !/[a-zA-Z]/.test(text)) {
      return 'hi';
    }
    return 'bn';
  }

  // JARVIS Mode locks preferred speech language strictly to Hindi
  if (hasBengali && !hasHindi && !/[a-zA-Z]/.test(text)) {
    return 'bn';
  }
  return 'hi';
}

export function playLanguageSwitchPing(language: SpokenLanguage): void {
  try {
    unlockAudioPlayback();
    if (!sharedTtsCtx || sharedTtsCtx.state === 'closed') return;
    if (sharedTtsCtx.state === 'suspended') {
      void sharedTtsCtx.resume().catch(() => {});
    }

    const ctx = sharedTtsCtx;
    const now = ctx.currentTime + 0.01;
    const profile: Record<SpokenLanguage, { freqs: [number, number]; wave: OscillatorType }> = {
      bn: { freqs: [523.25, 659.25], wave: 'sine' }, // Warm C5 -> E5 for Bangla
      hi: { freqs: [587.33, 739.99], wave: 'sine' }, // Bright D5 -> F#5 for Hindi
      en: { freqs: [659.25, 880.0], wave: 'triangle' }, // Crisp E5 -> A5 for English
    };
    const { freqs, wave } = profile[language];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.065;
      const dur = idx === 0 ? 0.085 : 0.12;

      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(wave === 'triangle' ? 0.032 : 0.045, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.015);
    });
  } catch {
    // Ignore audio context errors when autoplay is restricted
  }
}

export function unlockAudioPlayback() {
  try {
    if (!sharedTtsCtx || sharedTtsCtx.state === 'closed') {
      sharedTtsCtx = new AudioContext();
      sharedTtsAnalyser = sharedTtsCtx.createAnalyser();
      sharedTtsAnalyser.fftSize = 64;
      sharedTtsAnalyser.connect(sharedTtsCtx.destination);
      sharedTtsFreqData = new Uint8Array(new ArrayBuffer(sharedTtsAnalyser.frequencyBinCount));
    }
    if (sharedTtsCtx.state === 'suspended') {
      void sharedTtsCtx.resume();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  } catch {
    // ignore browser audio init errors
  }
}

export function getSharedTtsAmplitude(): number {
  if (!sharedTtsAnalyser || !sharedTtsFreqData || !activeTtsSource) {
    return 0;
  }
  sharedTtsAnalyser.getByteFrequencyData(sharedTtsFreqData);
  let sum = 0;
  for (let i = 0; i < sharedTtsFreqData.length; i++) {
    sum += sharedTtsFreqData[i];
  }
  return Math.min(1, sum / (sharedTtsFreqData.length * 125));
}

export function sampleSharedTtsSpectrum(outBands: Float32Array): number {
  if (!sharedTtsAnalyser || !sharedTtsFreqData || !activeTtsSource || outBands.length === 0) {
    outBands.fill(0);
    return 0;
  }
  sharedTtsAnalyser.getByteFrequencyData(sharedTtsFreqData);
  const binCount = sharedTtsFreqData.length;
  const bandCount = outBands.length;
  let total = 0;
  for (let i = 0; i < bandCount; i++) {
    // Focus primarily on vocal frequency bins (first ~75% of FFT spectrum)
    const binIdx = Math.min(binCount - 1, Math.floor((i / bandCount) * (binCount * 0.78)));
    const val = Math.min(1, sharedTtsFreqData[binIdx] / 210);
    outBands[i] = val;
    total += val;
  }
  return Math.min(1, total / bandCount);
}

export function createVoiceInputFilterChain(ctx: AudioContext, source: AudioNode): AudioNode {
  try {
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 85;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -28;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    source.connect(highpass);
    highpass.connect(compressor);
    return compressor;
  } catch {
    return source;
  }
}

export function stopSharedTtsPlayback() {
  if (activeTtsSource) {
    try {
      activeTtsSource.stop();
    } catch {
      // ignore
    }
    activeTtsSource = null;
  }
}

function decodeWavPcmFallback(
  ctx: AudioContext,
  bytes: Uint8Array
): AudioBuffer | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.byteLength < 44) return null;
    const sampleRate = view.getUint32(24, true) || 24000;
    const channels = view.getUint16(22, true) || 1;
    let offset = 12;
    let dataOffset = 44;
    let dataSize = bytes.byteLength - 44;
    while (offset + 8 <= bytes.byteLength) {
      const id = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      const size = view.getUint32(offset + 4, true);
      if (id === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(size, bytes.byteLength - dataOffset);
        break;
      }
      offset += 8 + size + (size % 2);
    }
    const sampleCount = Math.floor(dataSize / (2 * channels));
    if (sampleCount <= 0) return null;
    const audioBuffer = ctx.createBuffer(channels, sampleCount, sampleRate);
    for (let ch = 0; ch < channels; ch++) {
      const chData = audioBuffer.getChannelData(ch);
      for (let i = 0; i < sampleCount; i++) {
        const byteIdx = dataOffset + (i * channels + ch) * 2;
        chData[i] = view.getInt16(byteIdx, true) / 0x8000;
      }
    }
    return audioBuffer;
  } catch {
    return null;
  }
}

export async function playWavBase64(
  base64: string,
  onEnded: () => void,
  options?: { speed?: number; pitch?: number }
): Promise<boolean> {
  try {
    unlockAudioPlayback();
    if (!sharedTtsCtx) return false;
    if (sharedTtsCtx.state === 'suspended') {
      await sharedTtsCtx.resume();
    }

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    let decoded: AudioBuffer | null = null;
    try {
      decoded = await sharedTtsCtx.decodeAudioData(bytes.buffer.slice(0));
    } catch {
      decoded = decodeWavPcmFallback(sharedTtsCtx, bytes);
    }
    if (!decoded) return false;

    stopSharedTtsPlayback();

    const source = sharedTtsCtx.createBufferSource();
    source.buffer = decoded;
    const speed = Math.min(1.6, Math.max(0.65, options?.speed ?? 1.0));
    const pitch = Math.min(1.35, Math.max(0.75, options?.pitch ?? 1.0));
    source.playbackRate.value = speed;
    if ('detune' in source) {
      // Compensate pitch shift introduced by playbackRate, then apply requested pitch multiplier
      const netPitchRatio = pitch / speed;
      source.detune.value = Math.round(Math.log2(netPitchRatio) * 1200);
    }
    if (sharedTtsAnalyser) {
      source.connect(sharedTtsAnalyser);
    } else {
      source.connect(sharedTtsCtx.destination);
    }
    activeTtsSource = source;

    source.onended = () => {
      if (activeTtsSource === source) {
        activeTtsSource = null;
      }
      onEnded();
    };
    source.start(0);
    return true;
  } catch {
    return false;
  }
}

