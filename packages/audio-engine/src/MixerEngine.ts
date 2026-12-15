import { DeckEngine } from "./DeckEngine.js";
import { MidSideProcessor } from "./MidSideProcessor.js";
import { audioBufferToWavBlob } from "./wavEncoder.js";
import type { DeckId, StemChannelState, StemName } from "./types.js";

const MAX_OFFLINE_RENDER_SECONDS = 600;

export class MixerEngine {
  private readonly context: AudioContext;
  private readonly deckA: DeckEngine;
  private readonly deckB: DeckEngine;
  private readonly crossfaderGainA: GainNode;
  private readonly crossfaderGainB: GainNode;
  private readonly masterGain: GainNode;

  private crossfaderPosition = 0.5;

  constructor(context?: AudioContext) {
    this.context = context ?? new AudioContext();
    this.deckA = new DeckEngine(this.context, "A");
    this.deckB = new DeckEngine(this.context, "B");

    this.crossfaderGainA = this.context.createGain();
    this.crossfaderGainB = this.context.createGain();
    this.masterGain = this.context.createGain();

    this.deckA.output.connect(this.crossfaderGainA);
    this.deckB.output.connect(this.crossfaderGainB);
    this.crossfaderGainA.connect(this.masterGain);
    this.crossfaderGainB.connect(this.masterGain);
    this.masterGain.connect(this.context.destination);

    this.setCrossfader(0.5);
  }

  public getContext(): AudioContext {
    return this.context;
  }

  public getDeck(id: DeckId): DeckEngine {
    return id === "A" ? this.deckA : this.deckB;
  }

  public async resume(): Promise<void> {
    if (this.context.state === "suspended") {
      await this.context.resume();
    }
  }

  public async decodeAudioFile(file: Blob): Promise<AudioBuffer> {
    const arrayBuffer = await file.arrayBuffer();
    return await this.context.decodeAudioData(arrayBuffer);
  }

  public setCrossfader(position: number): void {
    const clamped = Math.max(0, Math.min(1, position));
    this.crossfaderPosition = clamped;
    const gainA = Math.cos(clamped * 0.5 * Math.PI);
    const gainB = Math.sin(clamped * 0.5 * Math.PI);
    const now = this.context.currentTime;
    this.crossfaderGainA.gain.setTargetAtTime(gainA, now, 0.01);
    this.crossfaderGainB.gain.setTargetAtTime(gainB, now, 0.01);
  }

  public getCrossfader(): number {
    return this.crossfaderPosition;
  }

  public setMasterVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.masterGain.gain.setTargetAtTime(
      clamped,
      this.context.currentTime,
      0.01,
    );
  }

  public syncDeckBpm(sourceDeckId: DeckId, targetDeckId: DeckId): boolean {
    const source = this.getDeck(sourceDeckId).getSnapshot();
    const target = this.getDeck(targetDeckId).getSnapshot();
    if (!source.bpm || !target.bpm) return false;

    const effectiveSourceBpm = source.bpm * source.playbackRate;
    const requiredTargetRate = effectiveSourceBpm / target.bpm;
    this.getDeck(targetDeckId).setPlaybackRate(requiredTargetRate);
    return true;
  }

  public async playAll(): Promise<void> {
    await this.resume();
    this.deckA.play();
    this.deckB.play();
  }

  public pauseAll(): void {
    this.deckA.pause();
    this.deckB.pause();
  }

  public stopAll(): void {
    this.deckA.stop();
    this.deckB.stop();
  }

  public async exportMixToWav(): Promise<Blob> {
    const snapA = this.deckA.getSnapshot();
    const snapB = this.deckB.getSnapshot();

    const remainingA =
      snapA.duration > 0
        ? Math.max(0, (snapA.duration - snapA.currentTime) / snapA.playbackRate)
        : 0;
    const remainingB =
      snapB.duration > 0
        ? Math.max(0, (snapB.duration - snapB.currentTime) / snapB.playbackRate)
        : 0;

    const renderSeconds = Math.min(
      MAX_OFFLINE_RENDER_SECONDS,
      Math.max(remainingA, remainingB),
    );
    if (renderSeconds <= 0.05) {
      throw new Error(
        "Carga al menos una pista con tiempo restante para exportar la mezcla.",
      );
    }

    const sampleRate = this.context.sampleRate;
    const frameCount = Math.ceil(renderSeconds * sampleRate);
    const offline = new OfflineAudioContext(2, frameCount, sampleRate);

    const offlineMaster = offline.createGain();
    offlineMaster.gain.value = this.masterGain.gain.value;
    offlineMaster.connect(offline.destination);

    const crossGainA = Math.cos(this.crossfaderPosition * 0.5 * Math.PI);
    const crossGainB = Math.sin(this.crossfaderPosition * 0.5 * Math.PI);

    this.scheduleOfflineDeck(offline, this.deckA, crossGainA, offlineMaster);
    this.scheduleOfflineDeck(offline, this.deckB, crossGainB, offlineMaster);

    const renderedBuffer = await offline.startRendering();
    return audioBufferToWavBlob(renderedBuffer);
  }

  private scheduleOfflineDeck(
    offline: OfflineAudioContext,
    deck: DeckEngine,
    crossfaderWeight: number,
    destination: AudioNode,
  ): void {
    const snap = deck.getSnapshot();
    const buffers = deck.getBuffers();
    const entries = Object.entries(buffers) as [StemName, AudioBuffer][];
    if (snap.duration <= 0 || entries.length === 0) return;

    const stemBus = offline.createGain();
    const midSide = new MidSideProcessor(offline);
    midSide.setEnabled(snap.mode === "mid-side");
    midSide.setMidGain(snap.midGain);
    midSide.setSideGain(snap.sideGain);

    const lowFilter = offline.createBiquadFilter();
    lowFilter.type = "lowshelf";
    lowFilter.frequency.value = 320;
    lowFilter.gain.value = snap.eq.low;

    const midFilter = offline.createBiquadFilter();
    midFilter.type = "peaking";
    midFilter.frequency.value = 1000;
    midFilter.gain.value = snap.eq.mid;

    const highFilter = offline.createBiquadFilter();
    highFilter.type = "highshelf";
    highFilter.frequency.value = 3200;
    highFilter.gain.value = snap.eq.high;

    const channelGain = offline.createGain();
    channelGain.gain.value = snap.volume * crossfaderWeight;

    stemBus.connect(midSide.input);
    midSide.output.connect(lowFilter);
    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    highFilter.connect(channelGain);
    channelGain.connect(destination);

    const stemEntries = Object.entries(snap.stems) as [
      StemName,
      StemChannelState,
    ][];
    const hasSolo = stemEntries.some(([, state]) => state?.solo);

    for (const [name, buffer] of entries) {
      if (!buffer) continue;
      const state = snap.stems[name] ?? { gain: 1, muted: false, solo: false };
      const isAudible = hasSolo ? state.solo : !state.muted;

      const stemGain = offline.createGain();
      stemGain.gain.value = isAudible ? state.gain : 0;
      stemGain.connect(stemBus);

      const source = offline.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = snap.playbackRate;
      source.connect(stemGain);
      source.start(0, Math.max(0, snap.currentTime));
    }
  }
}
