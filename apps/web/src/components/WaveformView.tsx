import { useEffect, useRef } from "react";
import WaveSurfer from "wavesurfer.js";
import type { DeckId } from "@djmyx/audio-engine";

interface WaveformViewProps {
  deckId: DeckId;
  accentColor: string;
  buffer: AudioBuffer | null;
  currentTime: number;
  duration: number;
  hotCues: [number | null, number | null, number | null];
  onSeek: (seconds: number) => void;
}

function extractWaveformPeaks(
  buffer: AudioBuffer,
  bucketCount = 720,
): Float32Array {
  const channelData = buffer.getChannelData(0);
  const peaks = new Float32Array(bucketCount);
  const blockSize = Math.max(1, Math.floor(channelData.length / bucketCount));

  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let maxAmplitude = 0;

    for (let j = start; j < end; j++) {
      const sample = Math.abs(channelData[j] ?? 0);
      if (sample > maxAmplitude) {
        maxAmplitude = sample;
      }
    }
    peaks[i] = maxAmplitude;
  }

  return peaks;
}

export function WaveformView({
  deckId,
  accentColor,
  buffer,
  currentTime,
  duration,
  hotCues,
  onSeek,
}: WaveformViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const waveSurferRef = useRef<WaveSurfer | null>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const initialAccentRef = useRef(accentColor);
  initialAccentRef.current = accentColor;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !buffer) {
      return;
    }

    const peaks = extractWaveformPeaks(buffer);

    const ws = WaveSurfer.create({
      container,
      height: 54,
      waveColor: "#3a3a3a",
      progressColor: initialAccentRef.current,
      cursorColor: "#ffffff",
      cursorWidth: 2,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      interact: true,
      normalize: true,
      peaks: [peaks],
      duration: buffer.duration,
    });

    ws.on("interaction", (newTime: number) => {
      onSeekRef.current(newTime);
    });

    waveSurferRef.current = ws;

    return () => {
      ws.destroy();
      waveSurferRef.current = null;
    };
  }, [buffer, deckId]);

  useEffect(() => {
    const ws = waveSurferRef.current;
    if (!ws) return;
    ws.setOptions({ progressColor: accentColor });
  }, [accentColor]);

  useEffect(() => {
    const ws = waveSurferRef.current;
    if (!ws || duration <= 0) return;
    ws.setTime(Math.max(0, Math.min(currentTime, duration)));
  }, [currentTime, duration]);

  return (
    <div className="waveform-shell">
      {!buffer && (
        <div className="waveform-empty">
          <span>
            Carga o arrastra una pista para visualizar la forma de onda
          </span>
        </div>
      )}
      <div
        ref={containerRef}
        className={buffer ? "waveform-canvas active" : "waveform-canvas"}
      />
      {duration > 0 &&
        hotCues.map((cueTime, idx) => {
          if (cueTime === null) return null;
          const leftPercent = Math.max(
            0,
            Math.min(100, (cueTime / duration) * 100),
          );
          return (
            <span
              key={idx}
              className={`cue-flag cue-flag-${idx + 1}`}
              style={{ left: `${leftPercent}%` }}
              title={`Hot Cue ${idx + 1}`}
            >
              {idx + 1}
            </span>
          );
        })}
    </div>
  );
}
