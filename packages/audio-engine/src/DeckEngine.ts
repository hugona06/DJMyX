import { MidSideProcessor } from "./MidSideProcessor.js";
import type {
  DeckId,
  DeckSnapshot,
  EqualizerState,
  SeparationMode,
  StemBuffers,
  StemChannelState,
  StemName,
} from "./types.js";

const SYNC_LEAD_TIME_SECONDS = 0.05;

export class DeckEngine {
  public readonly id: DeckId;
  public readonly output: GainNode;

  private readonly context: AudioContext;
  private readonly stemBus: GainNode;
  private readonly midSide: MidSideProcessor;
  private readonly lowFilter: BiquadFilterNode;
  private readonly midFilter: BiquadFilterNode;
  private readonly highFilter: BiquadFilterNode;
  private readonly deckGain: GainNode;

  private buffers: StemBuffers = {};
  private stemGains: Partial<Record<StemName, GainNode>> = {};
  private stemStates: Partial<Record<StemName, StemChannelState>> = {};
  private activeSources: AudioBufferSourceNode[] = [];

  private mode: SeparationMode = "full";
  private isPlaying = false;
  private duration = 0;
  private offsetSeconds = 0;
  private startContextTime = 0;
  private playbackRate = 1;
  private bpm: number | null = null;

  constructor(context: AudioContext, id: DeckId) {
    this.context = context;
    this.id = id;

    this.stemBus = context.createGain();
    this.midSide = new MidSideProcessor(context);

    this.lowFilter = context.createBiquadFilter();
    this.lowFilter.type = "lowshelf";
    this.lowFilter.frequency.value = 320;

    this.midFilter = context.createBiquadFilter();
    this.midFilter.type = "peaking";
    this.midFilter.frequency.value = 1000;
    this.midFilter.Q.value = 0.9;

    this.highFilter = context.createBiquadFilter();
    this.highFilter.type = "highshelf";
    this.highFilter.frequency.value = 3200;

    this.deckGain = context.createGain();
    this.output = this.deckGain;

    this.stemBus.connect(this.midSide.input);
    this.midSide.output.connect(this.lowFilter);
    this.lowFilter.connect(this.midFilter);
    this.midFilter.connect(this.highFilter);
    this.highFilter.connect(this.deckGain);
  }

  public loadBuffers(
    buffers: StemBuffers,
    mode: SeparationMode,
    bpm: number | null = null,
  ): void {
    this.stop();
    this.disconnectStemGains();

    this.buffers = buffers;
    this.mode = mode;
    this.bpm = bpm;
    this.offsetSeconds = 0;
    this.midSide.setEnabled(mode === "mid-side");

    let maxDuration = 0;
    const entries = Object.entries(buffers) as [StemName, AudioBuffer][];

    for (const [name, buffer] of entries) {
      if (!buffer) continue;
      if (buffer.duration > maxDuration) {
        maxDuration = buffer.duration;
      }
      const gainNode = this.context.createGain();
      gainNode.connect(this.stemBus);
      this.stemGains[name] = gainNode;
      this.stemStates[name] = { gain: 1, muted: false, solo: false };
    }

    this.duration = maxDuration;
  }

  public getBuffers(): StemBuffers {
    return { ...this.buffers };
  }

  public play(): void {
    if (this.isPlaying || this.duration === 0) return;

    const entries = Object.entries(this.buffers) as [StemName, AudioBuffer][];
    if (entries.length === 0) return;

    const scheduledStart = this.context.currentTime + SYNC_LEAD_TIME_SECONDS;
    const startOffset = Math.max(
      0,
      Math.min(this.offsetSeconds, this.duration),
    );
    const sources: AudioBufferSourceNode[] = [];

    for (const [name, buffer] of entries) {
      const gainNode = this.stemGains[name];
      if (!buffer || !gainNode) continue;

      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = this.playbackRate;
      source.connect(gainNode);
      source.start(scheduledStart, startOffset);
      sources.push(source);
    }

    const primarySource = sources[0];
    if (primarySource) {
      primarySource.onended = () => {
        if (this.isPlaying && this.getCurrentTime() >= this.duration - 0.05) {
          this.stop();
        }
      };
    }

    this.activeSources = sources;
    this.startContextTime = scheduledStart;
    this.isPlaying = true;
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.offsetSeconds = this.getCurrentTime();
    this.stopSources();
    this.isPlaying = false;
  }

  public stop(): void {
    this.stopSources();
    this.isPlaying = false;
    this.offsetSeconds = 0;
  }

  public seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(seconds, this.duration));
    const wasPlaying = this.isPlaying;
    if (wasPlaying) {
      this.stopSources();
      this.isPlaying = false;
    }
    this.offsetSeconds = clamped;
    if (wasPlaying) {
      this.play();
    }
  }

  public nudge(deltaSeconds: number): void {
    if (this.duration <= 0) return;
    this.seek(this.getCurrentTime() + deltaSeconds);
  }

  public getCurrentTime(): number {
    if (!this.isPlaying) {
      return this.offsetSeconds;
    }
    const elapsed = Math.max(
      0,
      this.context.currentTime - this.startContextTime,
    );
    return Math.min(
      this.duration,
      this.offsetSeconds + elapsed * this.playbackRate,
    );
  }

  public setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(1.5, rate));
    if (this.isPlaying) {
      this.offsetSeconds = this.getCurrentTime();
      this.startContextTime = this.context.currentTime;
    }
    this.playbackRate = clamped;
    for (const source of this.activeSources) {
      source.playbackRate.setTargetAtTime(
        clamped,
        this.context.currentTime,
        0.01,
      );
    }
  }

  public setBpm(bpm: number | null): void {
    this.bpm = bpm;
  }

  public setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.deckGain.gain.setTargetAtTime(clamped, this.context.currentTime, 0.01);
  }

  public setEqualizer(band: keyof EqualizerState, gainDb: number): void {
    const clamped = Math.max(-24, Math.min(12, gainDb));
    const now = this.context.currentTime;
    if (band === "low") this.lowFilter.gain.setTargetAtTime(clamped, now, 0.01);
    if (band === "mid") this.midFilter.gain.setTargetAtTime(clamped, now, 0.01);
    if (band === "high")
      this.highFilter.gain.setTargetAtTime(clamped, now, 0.01);
  }

  public setMidGain(value: number): void {
    this.midSide.setMidGain(value);
  }

  public setSideGain(value: number): void {
    this.midSide.setSideGain(value);
  }

  public setStemGain(stem: StemName, value: number): void {
    const state = this.stemStates[stem];
    if (!state) return;
    state.gain = Math.max(0, Math.min(1.5, value));
    this.applyStemMix();
  }

  public toggleStemMute(stem: StemName): void {
    const state = this.stemStates[stem];
    if (!state) return;
    state.muted = !state.muted;
    this.applyStemMix();
  }

  public toggleStemSolo(stem: StemName): void {
    const state = this.stemStates[stem];
    if (!state) return;
    state.solo = !state.solo;
    this.applyStemMix();
  }

  public getSnapshot(): DeckSnapshot {
    return {
      id: this.id,
      mode: this.mode,
      isPlaying: this.isPlaying,
      duration: this.duration,
      currentTime: this.getCurrentTime(),
      bpm: this.bpm,
      playbackRate: this.playbackRate,
      volume: this.deckGain.gain.value,
      midGain: this.midSide.getMidGain(),
      sideGain: this.midSide.getSideGain(),
      eq: {
        low: this.lowFilter.gain.value,
        mid: this.midFilter.gain.value,
        high: this.highFilter.gain.value,
      },
      stems: structuredClone(this.stemStates),
    };
  }

  private applyStemMix(): void {
    const states = Object.entries(this.stemStates) as [
      StemName,
      StemChannelState,
    ][];
    const hasSolo = states.some(([, state]) => state?.solo);
    const now = this.context.currentTime;

    for (const [name, state] of states) {
      const gainNode = this.stemGains[name];
      if (!state || !gainNode) continue;

      const isAudible = hasSolo ? state.solo : !state.muted;
      const targetGain = isAudible ? state.gain : 0;
      gainNode.gain.setTargetAtTime(targetGain, now, 0.01);
    }
  }

  private stopSources(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
        source.disconnect();
      } catch {}
    }
    this.activeSources = [];
  }

  private disconnectStemGains(): void {
    for (const gainNode of Object.values(this.stemGains)) {
      gainNode?.disconnect();
    }
    this.stemGains = {};
    this.stemStates = {};
  }
}
