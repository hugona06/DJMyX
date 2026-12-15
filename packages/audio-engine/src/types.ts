export type DeckId = "A" | "B";

export type SeparationMode = "full" | "mid-side" | "ai-2stems" | "stems";

export type StemName =
  | "full"
  | "vocals"
  | "instrumental"
  | "drums"
  | "bass"
  | "guitar"
  | "piano"
  | "other";

export interface EqualizerState {
  low: number;
  mid: number;
  high: number;
}

export interface StemChannelState {
  gain: number;
  muted: boolean;
  solo: boolean;
}

export type StemBuffers = Partial<Record<StemName, AudioBuffer>>;

export interface DeckSnapshot {
  id: DeckId;
  mode: SeparationMode;
  isPlaying: boolean;
  duration: number;
  currentTime: number;
  bpm: number | null;
  playbackRate: number;
  volume: number;
  midGain: number;
  sideGain: number;
  eq: EqualizerState;
  stems: Partial<Record<StemName, StemChannelState>>;
}
