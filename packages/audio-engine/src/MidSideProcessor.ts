export class MidSideProcessor {
  public readonly input: GainNode;
  public readonly output: GainNode;

  private readonly context: AudioContext;
  private readonly bypassGain: GainNode;
  private readonly activeGain: GainNode;
  private readonly midGainNode: GainNode;
  private readonly sideGainNode: GainNode;
  private enabled = false;

  constructor(context: AudioContext) {
    this.context = context;
    this.input = context.createGain();
    this.output = context.createGain();

    this.bypassGain = context.createGain();
    this.activeGain = context.createGain();
    this.activeGain.gain.value = 0;

    const splitter = context.createChannelSplitter(2);
    const merger = context.createChannelMerger(2);

    const midSum = context.createGain();
    midSum.gain.value = 0.5;

    const sideSum = context.createGain();
    sideSum.gain.value = 0.5;

    const invertRight = context.createGain();
    invertRight.gain.value = -1;

    const invertSideOutput = context.createGain();
    invertSideOutput.gain.value = -1;

    this.midGainNode = context.createGain();
    this.sideGainNode = context.createGain();

    this.input.connect(this.bypassGain);
    this.bypassGain.connect(this.output);

    this.input.connect(splitter);

    splitter.connect(midSum, 0);
    splitter.connect(midSum, 1);

    splitter.connect(sideSum, 0);
    splitter.connect(invertRight, 1);
    invertRight.connect(sideSum);

    midSum.connect(this.midGainNode);
    sideSum.connect(this.sideGainNode);

    this.midGainNode.connect(merger, 0, 0);
    this.midGainNode.connect(merger, 0, 1);

    this.sideGainNode.connect(merger, 0, 0);
    this.sideGainNode.connect(invertSideOutput);
    invertSideOutput.connect(merger, 0, 1);

    merger.connect(this.activeGain);
    this.activeGain.connect(this.output);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    const now = this.context.currentTime;
    this.bypassGain.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.01);
    this.activeGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.01);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setMidGain(value: number): void {
    const clamped = Math.max(0, Math.min(1.5, value));
    this.midGainNode.gain.setTargetAtTime(
      clamped,
      this.context.currentTime,
      0.01,
    );
  }

  public getMidGain(): number {
    return this.midGainNode.gain.value;
  }

  public setSideGain(value: number): void {
    const clamped = Math.max(0, Math.min(1.5, value));
    this.sideGainNode.gain.setTargetAtTime(
      clamped,
      this.context.currentTime,
      0.01,
    );
  }

  public getSideGain(): number {
    return this.sideGainNode.gain.value;
  }
}
