export class MidSideProcessor {
  public readonly input: GainNode;
  public readonly output: GainNode;

  private readonly context: BaseAudioContext;
  private readonly midGainNode: GainNode;
  private readonly sideGainNode: GainNode;

  private enabled = false;
  private midGainValue = 1;
  private sideGainValue = 1;

  constructor(context: BaseAudioContext) {
    this.context = context;
    this.input = context.createGain();
    this.output = context.createGain();

    const splitter = context.createChannelSplitter(2);
    const merger = context.createChannelMerger(2);

    const leftToMid = context.createGain();
    leftToMid.gain.value = 0.5;
    const rightToMid = context.createGain();
    rightToMid.gain.value = 0.5;

    const leftToSide = context.createGain();
    leftToSide.gain.value = 0.5;
    const rightToSide = context.createGain();
    rightToSide.gain.value = -0.5;

    const midSum = context.createGain();
    const sideSum = context.createGain();

    this.midGainNode = context.createGain();
    this.sideGainNode = context.createGain();

    const invertSideForRight = context.createGain();
    invertSideForRight.gain.value = -1;

    this.input.connect(splitter);

    splitter.connect(leftToMid, 0);
    splitter.connect(rightToMid, 1);
    leftToMid.connect(midSum);
    rightToMid.connect(midSum);

    splitter.connect(leftToSide, 0);
    splitter.connect(rightToSide, 1);
    leftToSide.connect(sideSum);
    rightToSide.connect(sideSum);

    midSum.connect(this.midGainNode);
    sideSum.connect(this.sideGainNode);

    this.midGainNode.connect(merger, 0, 0);
    this.midGainNode.connect(merger, 0, 1);

    this.sideGainNode.connect(merger, 0, 0);
    this.sideGainNode.connect(invertSideForRight);
    invertSideForRight.connect(merger, 0, 1);

    merger.connect(this.output);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyGains();
  }

  public setMidGain(value: number): void {
    this.midGainValue = Math.max(0, Math.min(2, value));
    this.applyGains();
  }

  public setSideGain(value: number): void {
    this.sideGainValue = Math.max(0, Math.min(2, value));
    this.applyGains();
  }

  public getMidGain(): number {
    return this.midGainValue;
  }

  public getSideGain(): number {
    return this.sideGainValue;
  }

  private applyGains(): void {
    const targetMid = this.enabled ? this.midGainValue : 1;
    const targetSide = this.enabled ? this.sideGainValue : 1;
    const now = this.context.currentTime;

    if (now === 0) {
      this.midGainNode.gain.value = targetMid;
      this.sideGainNode.gain.value = targetSide;
      return;
    }

    this.midGainNode.gain.setTargetAtTime(targetMid, now, 0.01);
    this.sideGainNode.gain.setTargetAtTime(targetSide, now, 0.01);
  }
}
