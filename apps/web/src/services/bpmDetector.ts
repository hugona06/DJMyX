import { analyze } from "web-audio-beat-detector";

export async function detectAudioBpm(
  buffer: AudioBuffer,
): Promise<number | null> {
  try {
    const tempo = await analyze(buffer);
    if (!Number.isFinite(tempo) || tempo <= 0) {
      return null;
    }
    return Math.round(tempo * 10) / 10;
  } catch {
    return null;
  }
}
