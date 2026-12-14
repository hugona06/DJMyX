import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from "react";
import {
  AlertTriangle,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import type { DeckId, MixerEngine, SeparationMode } from "@djmyx/audio-engine";
import { detectAudioBpm } from "../services/bpmDetector";
import { searchAudiusTracks, type AudiusTrack } from "../services/audiusApi";
import { DetentSlider } from "./DetentSlider";

interface DeckPanelProps {
  deckId: DeckId;
  mixer: MixerEngine;
  otherDeckBpm: number | null;
  onBpmUpdated: (deckId: DeckId, bpm: number | null) => void;
  onSyncRequested: (targetDeckId: DeckId) => void;
  onOpenProModal: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DeckPanel({
  deckId,
  mixer,
  otherDeckBpm,
  onBpmUpdated,
  onSyncRequested,
  onOpenProModal,
}: DeckPanelProps) {
  const deck = mixer.getDeck(deckId);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentBufferRef = useRef<AudioBuffer | null>(null);

  const [trackTitle, setTrackTitle] = useState<string>(
    "Arrastra una pista o selecciona un archivo",
  );
  const [hasTrack, setHasTrack] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [mode, setMode] = useState<SeparationMode>("full");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [baseBpm, setBaseBpm] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState<number>(1);

  const [midGain, setMidGain] = useState<number>(1);
  const [sideGain, setSideGain] = useState<number>(1);
  const [eqLow, setEqLow] = useState<number>(0);
  const [eqMid, setEqMid] = useState<number>(0);
  const [eqHigh, setEqHigh] = useState<number>(0);

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<AudiusTrack[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;

  useEffect(() => {
    let frameId = 0;
    const tick = () => {
      const snap = deck.getSnapshot();
      setCurrentTime(snap.currentTime);
      setIsPlaying(snap.isPlaying);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [deck]);

  const applyBufferToDeck = async (
    buffer: AudioBuffer,
    title: string,
    targetMode: SeparationMode,
  ) => {
    const detectedBpm = await detectAudioBpm(buffer);
    currentBufferRef.current = buffer;

    deck.loadBuffers({ full: buffer }, targetMode, detectedBpm);
    deck.setPlaybackRate(1);
    deck.setVolume(volume);
    deck.setEqualizer("low", eqLow);
    deck.setEqualizer("mid", eqMid);
    deck.setEqualizer("high", eqHigh);
    deck.setMidGain(midGain);
    deck.setSideGain(sideGain);

    setTrackTitle(title);
    setHasTrack(true);
    setDuration(buffer.duration);
    setCurrentTime(0);
    setBaseBpm(detectedBpm);
    setPlaybackRate(1);
    setIsPlaying(false);
    onBpmUpdated(deckId, detectedBpm);
  };

  const handleLocalFile = async (file: File) => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await mixer.resume();
      const buffer = await mixer.decodeAudioFile(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      await applyBufferToDeck(buffer, cleanName, mode);
    } catch {
      setErrorMessage("No se pudo decodificar el archivo de audio.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleLocalFile(file);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleLocalFile(file);
    }
  };

  const handleAudiusSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setErrorMessage(null);
    try {
      const results = await searchAudiusTracks(searchQuery);
      setSearchResults(results);
    } catch {
      setErrorMessage("Error al buscar pistas gratuitas en Audius.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleLoadAudiusTrack = async (track: AudiusTrack) => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await mixer.resume();
      const response = await fetch(track.streamUrl);
      if (!response.ok) {
        throw new Error();
      }
      const blob = await response.blob();
      const buffer = await mixer.decodeAudioFile(blob);
      await applyBufferToDeck(buffer, `${track.artist} — ${track.title}`, mode);
      setSearchOpen(false);
    } catch {
      setErrorMessage("No se pudo descargar el flujo de audio de Audius.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleModeChange = (nextMode: SeparationMode) => {
    if (nextMode === "stems") {
      onOpenProModal();
      return;
    }
    setMode(nextMode);
    const buffer = currentBufferRef.current;
    if (!buffer) return;

    const wasPlaying = deck.getSnapshot().isPlaying;
    const savedPosition = deck.getCurrentTime();
    deck.loadBuffers({ full: buffer }, nextMode, baseBpm);
    deck.setPlaybackRate(playbackRate);
    deck.setVolume(volume);
    deck.setEqualizer("low", eqLow);
    deck.setEqualizer("mid", eqMid);
    deck.setEqualizer("high", eqHigh);
    deck.setMidGain(midGain);
    deck.setSideGain(sideGain);
    deck.seek(savedPosition);
    if (wasPlaying) {
      deck.play();
    }
  };

  const handlePlayPause = async () => {
    await mixer.resume();
    if (isPlaying) {
      deck.pause();
      setIsPlaying(false);
    } else {
      deck.play();
      setIsPlaying(true);
    }
  };

  const handleStopCue = () => {
    deck.stop();
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleProgressClick = (event: MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width),
    );
    const targetTime = ratio * duration;
    deck.seek(targetTime);
    setCurrentTime(targetTime);
  };

  const handleRateChange = (nextRate: number) => {
    setPlaybackRate(nextRate);
    deck.setPlaybackRate(nextRate);
  };

  const handleSyncClick = () => {
    onSyncRequested(deckId);
    setPlaybackRate(deck.getSnapshot().playbackRate);
  };

  const effectiveBpm = baseBpm ? (baseBpm * playbackRate).toFixed(1) : "--.-";
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <section
      className={`deck-panel deck-${deckId.toLowerCase()}`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      <header className="deck-header">
        <div className="deck-identity">
          <span className="deck-channel-tag">CH {deckId}</span>
          <span className="deck-subtitle">
            Plato {deckId === "A" ? "Izquierdo" : "Derecho"}
          </span>
        </div>

        <div className="bpm-display">
          <span className="bpm-number">{effectiveBpm}</span>
          <span className="bpm-unit">BPM</span>
        </div>
      </header>

      <div className="now-playing-card">
        <div
          className={`vinyl-platter ${isPlaying ? "spinning" : "paused"} ${hasTrack ? "loaded" : ""}`}
          aria-hidden="true"
        >
          <div className="vinyl-grooves" />
          <div className="vinyl-label">
            <span>{deckId}</span>
          </div>
        </div>

        <div className="track-meta">
          <span className="track-kicker">
            {hasTrack ? "En cabina" : "Sin audio"}
          </span>
          <p
            className={hasTrack ? "track-title active" : "track-title"}
            title={trackTitle}
          >
            {isLoading ? "Analizando forma de onda y BPM..." : trackTitle}
          </p>
          <div className="loader-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden-input"
              onChange={handleFileInputChange}
            />
            <button
              type="button"
              className="pill-button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
            >
              <Upload size={14} />
              Archivo local
            </button>
            <button
              type="button"
              className={`pill-button ${searchOpen ? "active" : ""}`}
              onClick={() => setSearchOpen((prev) => !prev)}
              disabled={isLoading}
            >
              <Radio size={14} />
              Catálogo Audius
            </button>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="audius-drawer">
          <div className="search-row">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              placeholder="Buscar música libre en Audius..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleAudiusSearch();
              }}
            />
            <button
              type="button"
              className="spotify-pill compact"
              onClick={() => void handleAudiusSearch()}
            >
              Buscar
            </button>
          </div>
          {isSearching && (
            <p className="status-hint">Consultando catálogo gratuito...</p>
          )}
          <ul className="search-results">
            {searchResults.map((track) => (
              <li key={track.id}>
                <button
                  type="button"
                  onClick={() => void handleLoadAudiusTrack(track)}
                >
                  <span className="result-title">{track.title}</span>
                  <span className="result-artist">{track.artist}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {errorMessage && <p className="error-banner">{errorMessage}</p>}

      <div className="scrubber-block">
        <span className="mono-time">{formatTime(currentTime)}</span>
        <div
          className="scrubber-track"
          onClick={handleProgressClick}
          role="slider"
          aria-label={`Progreso Deck ${deckId}`}
          aria-valuenow={Math.round(currentTime)}
        >
          <div
            className="scrubber-fill"
            style={{ width: `${progressPercent}%` }}
          >
            <span className="scrubber-thumb" />
          </div>
        </div>
        <span className="mono-time">{formatTime(duration)}</span>
      </div>

      <div
        className="mode-pill-bar"
        role="group"
        aria-label="Modo de separación"
      >
        <button
          type="button"
          className={mode === "full" ? "mode-pill active" : "mode-pill"}
          onClick={() => handleModeChange("full")}
        >
          Pista Completa
        </button>
        <button
          type="button"
          className={mode === "mid-side" ? "mode-pill active" : "mode-pill"}
          onClick={() => handleModeChange("mid-side")}
        >
          Mid-Side
        </button>
        <button
          type="button"
          className="mode-pill pro-pill"
          onClick={() => handleModeChange("stems")}
          title={
            hasWebGpu
              ? "Disponible en Desktop Pro (6 Stems)"
              : "Requiere Desktop Pro"
          }
        >
          IA 6-Stems
          <span className="pro-tag">PRO</span>
        </button>
      </div>

      {mode === "mid-side" && (
        <div className="midside-card">
          <div className="midside-notice">
            <AlertTriangle size={15} />
            <p>
              El modo Mid-Side puede no ofrecer la mejor experiencia en todas
              las canciones (especialmente audios en mono o sin panoramización
              estéreo). Si no te convence el resultado, prueba el 3ª modo (IA
              2-Steams) o la{" "}
              <button
                type="button"
                className="inline-link"
                onClick={onOpenProModal}
              >
                versión de escritorio
              </button>
              .
            </p>
          </div>

          <div className="preset-row">
            <button
              type="button"
              className="pill-button small"
              onClick={() => {
                setMidGain(1);
                setSideGain(0);
                deck.setMidGain(1);
                deck.setSideGain(0);
              }}
            >
              Solo Centro (Voz/Bajo)
            </button>
            <button
              type="button"
              className="pill-button small"
              onClick={() => {
                setMidGain(0);
                setSideGain(1.2);
                deck.setMidGain(0);
                deck.setSideGain(1.2);
              }}
            >
              Solo Lados (Instrumental)
            </button>
          </div>

          <div className="fader-group">
            <div className="fader-header">
              <span>Mid — Centro</span>
              <div className="fader-meta">
                <span className="mono-val">{Math.round(midGain * 100)}%</span>
                <button
                  type="button"
                  className="reset-dot-btn"
                  title="Restaurar Mid al 100%"
                  disabled={midGain === 1}
                  onClick={() => {
                    setMidGain(1);
                    deck.setMidGain(1);
                  }}
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
            <DetentSlider
              min={0}
              max={1.5}
              step={0.01}
              value={midGain}
              detentValue={1}
              ariaLabel="Mid gain"
              onChange={(val) => {
                setMidGain(val);
                deck.setMidGain(val);
              }}
            />
          </div>

          <div className="fader-group">
            <div className="fader-header">
              <span>Side — Lados</span>
              <div className="fader-meta">
                <span className="mono-val">{Math.round(sideGain * 100)}%</span>
                <button
                  type="button"
                  className="reset-dot-btn"
                  title="Restaurar Side al 100%"
                  disabled={sideGain === 1}
                  onClick={() => {
                    setSideGain(1);
                    deck.setSideGain(1);
                  }}
                >
                  <RotateCcw size={11} />
                </button>
              </div>
            </div>
            <DetentSlider
              min={0}
              max={1.5}
              step={0.01}
              value={sideGain}
              detentValue={1}
              ariaLabel="Side gain"
              onChange={(val) => {
                setSideGain(val);
                deck.setSideGain(val);
              }}
            />
          </div>
        </div>
      )}

      <div className="eq-rack">
        <div className="fader-group with-center-mark">
          <div className="fader-header">
            <span>LOW</span>
            <div className="fader-meta">
              <span className="mono-val">
                {eqLow > 0 ? `+${eqLow}` : eqLow}
              </span>
              <button
                type="button"
                className="reset-dot-btn"
                title="Restaurar Low a 0 dB"
                disabled={eqLow === 0}
                onClick={() => {
                  setEqLow(0);
                  deck.setEqualizer("low", 0);
                }}
              >
                0
              </button>
            </div>
          </div>
          <DetentSlider
            min={-24}
            max={6}
            step={0.5}
            value={eqLow}
            detentValue={0}
            ariaLabel="Equalizer Low"
            onChange={(val) => {
              setEqLow(val);
              deck.setEqualizer("low", val);
            }}
          />
        </div>

        <div className="fader-group with-center-mark">
          <div className="fader-header">
            <span>MID</span>
            <div className="fader-meta">
              <span className="mono-val">
                {eqMid > 0 ? `+${eqMid}` : eqMid}
              </span>
              <button
                type="button"
                className="reset-dot-btn"
                title="Restaurar Mid a 0 dB"
                disabled={eqMid === 0}
                onClick={() => {
                  setEqMid(0);
                  deck.setEqualizer("mid", 0);
                }}
              >
                0
              </button>
            </div>
          </div>
          <DetentSlider
            min={-24}
            max={6}
            step={0.5}
            value={eqMid}
            detentValue={0}
            ariaLabel="Equalizer Mid"
            onChange={(val) => {
              setEqMid(val);
              deck.setEqualizer("mid", val);
            }}
          />
        </div>

        <div className="fader-group with-center-mark">
          <div className="fader-header">
            <span>HIGH</span>
            <div className="fader-meta">
              <span className="mono-val">
                {eqHigh > 0 ? `+${eqHigh}` : eqHigh}
              </span>
              <button
                type="button"
                className="reset-dot-btn"
                title="Restaurar High a 0 dB"
                disabled={eqHigh === 0}
                onClick={() => {
                  setEqHigh(0);
                  deck.setEqualizer("high", 0);
                }}
              >
                0
              </button>
            </div>
          </div>
          <DetentSlider
            min={-24}
            max={6}
            step={0.5}
            value={eqHigh}
            detentValue={0}
            ariaLabel="Equalizer High"
            onChange={(val) => {
              setEqHigh(val);
              deck.setEqualizer("high", val);
            }}
          />
        </div>
      </div>

      <div className="tempo-card">
        <div className="fader-header">
          <span>
            TEMPO{" "}
            <strong className="mono-val">
              {((playbackRate - 1) * 100).toFixed(1)}%
            </strong>
          </span>
          <div className="tempo-actions">
            <button
              type="button"
              className="pill-button small"
              onClick={() => handleRateChange(1)}
              disabled={playbackRate === 1}
            >
              1.0x
            </button>
            <button
              type="button"
              className="pill-button small sync-pill"
              onClick={handleSyncClick}
              disabled={!baseBpm || !otherDeckBpm}
            >
              <RefreshCw size={11} />
              SYNC
            </button>
          </div>
        </div>
        <DetentSlider
          min={0.85}
          max={1.15}
          step={0.002}
          value={playbackRate}
          detentValue={1}
          ariaLabel="Tempo rate"
          onChange={handleRateChange}
        />
      </div>

      <footer className="deck-footer">
        <div className="transport-cluster">
          <button
            type="button"
            className="spotify-circle-play"
            onClick={() => void handlePlayPause()}
            disabled={duration === 0}
            aria-label={isPlaying ? "Pausar" : "Reproducir"}
          >
            {isPlaying ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            className="cue-circle-button"
            onClick={handleStopCue}
            disabled={duration === 0}
            title="Volver al inicio (Cue)"
          >
            <Square size={14} />
            <span>CUE</span>
          </button>
        </div>

        <div className="channel-volume">
          <Volume2 size={16} />
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            aria-label={`Volumen Deck ${deckId}`}
            onChange={(event) => {
              const val = Number(event.target.value);
              setVolume(val);
              deck.setVolume(val);
            }}
          />
          <span className="mono-val">{Math.round(volume * 100)}%</span>
        </div>
      </footer>
    </section>
  );
}
