import { DeckEngine } from "./DeckEngine.js";
import type { DeckId } from "./types.js";

export class MixerEngine {
  public readonly context: AudioContext;
  public readonly deckA: DeckEngine;
  public readonly deckB: DeckEngine;
  public readonly masterGain: GainNode;

  private readonly crossfaderA: GainNode;
  private readonly crossfaderB: GainNode;
  private crossfaderPosition = 0.5;

  constructor(context?: AudioContext) {
    this.context = context ?? new AudioContext();

    this.deckA = new DeckEngine(this.context, "A");
    this.deckB = new DeckEngine(this.context, "B");

    this.crossfaderA = this.context.createGain();
    this.crossfaderB = this.context.createGain();
    this.masterGain = this.context.createGain();

    this.deckA.output.connect(this.crossfaderA);
    this.deckB.output.connect(this.crossfaderB);

    this.crossfaderA.connect(this.masterGain);
    this.crossfaderB.connect(this.masterGain);
    this.masterGain.connect(this.context.destination);

    this.setCrossfader(0.5);
  }

  public async resume(): Promise<void> {
    if (this.context.state === "suspended") {
      await this.context.resume();
    }
  }

  public getDeck(id: DeckId): DeckEngine {
    return id === "A" ? this.deckA : this.deckB;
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

  public setCrossfader(position: number): void {
    const clamped = Math.max(0, Math.min(1, position));
    this.crossfaderPosition = clamped;

    const gainA = Math.cos(clamped * 0.5 * Math.PI);
    const gainB = Math.sin(clamped * 0.5 * Math.PI);
    const now = this.context.currentTime;

    this.crossfaderA.gain.setTargetAtTime(gainA, now, 0.01);
    this.crossfaderB.gain.setTargetAtTime(gainB, now, 0.01);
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

  public syncDeckBpm(sourceId: DeckId, targetId: DeckId): number | null {
    const sourceBpm = this.getDeck(sourceId).getSnapshot().bpm;
    const targetDeck = this.getDeck(targetId);
    const targetBpm = targetDeck.getSnapshot().bpm;

    if (!sourceBpm || !targetBpm || targetBpm <= 0) {
      return null;
    }

    const ratio = sourceBpm / targetBpm;
    targetDeck.setPlaybackRate(ratio);
    return ratio;
  }

  public async decodeAudioFile(file: File | Blob): Promise<AudioBuffer> {
    const arrayBuffer = await file.arrayBuffer();
    return this.context.decodeAudioData(arrayBuffer);
  }
}
