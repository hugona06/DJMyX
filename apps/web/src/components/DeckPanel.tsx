import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
} from "react";
import {
  AlertTriangle,
  KeyRound,
  Mic,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import type {
  DeckId,
  MixerEngine,
  SeparationMode,
  StemName,
} from "@djmyx/audio-engine";
import { detectAudioBpm } from "../services/bpmDetector";
import { searchAudiusTracks } from "../services/audiusApi";
import {
  getSavedJamendoClientId,
  saveJamendoClientId,
  searchJamendoTracks,
} from "../services/jamendoApi";
import { separateTwoStemsInBrowser } from "../services/aiStemsSeparator";
import { DetentSlider } from "./DetentSlider";
import { WaveformView } from "./WaveformView";

interface DeckPanelProps {
  deckId: DeckId;
  accentColor: string;
  mixer: MixerEngine;
  otherDeckBpm: number | null;
  onBpmUpdated: (deckId: DeckId, bpm: number | null) => void;
  onSyncRequested: (targetDeckId: DeckId) => void;
  onOpenProModal: () => void;
}

type CatalogProvider = "audius" | "jamendo";

interface UnifiedCatalogTrack {
  id: string;
  title: string;
  artist: string;
  streamUrl: string;
  badge: string;
}

interface StemUiState {
  gain: number;
  muted: boolean;
  solo: boolean;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DeckPanel({
  deckId,
  accentColor,
  mixer,
  otherDeckBpm,
  onBpmUpdated,
  onSyncRequested,
  onOpenProModal,
}: DeckPanelProps) {
  const deck = mixer.getDeck(deckId);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentBuffer, setCurrentBuffer] = useState<AudioBuffer | null>(null);
  const [trackTitle, setTrackTitle] = useState<string>(
    "Arrastra una pista o selecciona un archivo",
  );
  const [hasTrack, setHasTrack] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [mode, setMode] = useState<SeparationMode>("full");
  const [isSeparatingStems, setIsSeparatingStems] = useState<boolean>(false);
  const [separationProgress, setSeparationProgress] = useState<number>(0);
  const [vocalsState, setVocalsState] = useState<StemUiState>({
    gain: 1,
    muted: false,
    solo: false,
  });
  const [instState, setInstState] = useState<StemUiState>({
    gain: 1,
    muted: false,
    solo: false,
  });

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [baseBpm, setBaseBpm] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState<number>(1);
  const [hotCues, setHotCues] = useState<
    [number | null, number | null, number | null]
  >([null, null, null]);

  const [midGain, setMidGain] = useState<number>(1);
  const [sideGain, setSideGain] = useState<number>(1);
  const [eqLow, setEqLow] = useState<number>(0);
  const [eqMid, setEqMid] = useState<number>(0);
  const [eqHigh, setEqHigh] = useState<number>(0);

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [catalogProvider, setCatalogProvider] =
    useState<CatalogProvider>("audius");
  const [jamendoClientId, setJamendoClientId] = useState<string>(() =>
    getSavedJamendoClientId(),
  );
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<UnifiedCatalogTrack[]>([]);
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

  const syncDeckParameters = (rate: number) => {
    deck.setPlaybackRate(rate);
    deck.setVolume(volume);
    deck.setEqualizer("low", eqLow);
    deck.setEqualizer("mid", eqMid);
    deck.setEqualizer("high", eqHigh);
    deck.setMidGain(midGain);
    deck.setSideGain(sideGain);
  };

  const applyBufferToDeck = async (buffer: AudioBuffer, title: string) => {
    const detectedBpm = await detectAudioBpm(buffer);
    setCurrentBuffer(buffer);
    setHotCues([null, null, null]);
    setMode("full");
    setVocalsState({ gain: 1, muted: false, solo: false });
    setInstState({ gain: 1, muted: false, solo: false });
    setSeparationProgress(0);

    deck.loadBuffers({ full: buffer }, "full", detectedBpm);
    syncDeckParameters(1);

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
      await applyBufferToDeck(buffer, cleanName);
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

  const handleCatalogSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setErrorMessage(null);
    try {
      if (catalogProvider === "audius") {
        const tracks = await searchAudiusTracks(searchQuery);
        setSearchResults(
          tracks.map((track) => ({
            id: track.id,
            title: track.title,
            artist: track.artist,
            streamUrl: track.streamUrl,
            badge: "Audius",
          })),
        );
      } else {
        if (!jamendoClientId.trim()) {
          setErrorMessage(
            "Introduce tu Client ID gratuito de Jamendo para buscar en su catálogo CC.",
          );
          setIsSearching(false);
          return;
        }
        saveJamendoClientId(jamendoClientId);
        const tracks = await searchJamendoTracks(searchQuery, jamendoClientId);
        setSearchResults(
          tracks.map((track) => ({
            id: track.id,
            title: track.title,
            artist: track.artist,
            streamUrl: track.streamUrl,
            badge: track.license,
          })),
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Error al buscar pistas en el catálogo seleccionado.",
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleLoadCatalogTrack = async (track: UnifiedCatalogTrack) => {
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
      await applyBufferToDeck(buffer, `${track.artist} — ${track.title}`);
      setSearchOpen(false);
    } catch {
      setErrorMessage("No se pudo descargar el flujo de audio seleccionado.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleModeChange = async (nextMode: SeparationMode) => {
    if (nextMode === "stems") {
      onOpenProModal();
      return;
    }

    if (nextMode === "ai-2stems") {
      if (!currentBuffer) {
        setErrorMessage(
          "Carga primero una pista para separar Voz e Instrumental.",
        );
        return;
      }
      if (isSeparatingStems) return;

      setErrorMessage(null);
      setMode("ai-2stems");
      setIsSeparatingStems(true);
      setSeparationProgress(0);

      try {
        const separated = await separateTwoStemsInBrowser(
          mixer.getContext(),
          currentBuffer,
          (percent) => setSeparationProgress(percent),
        );

        const wasPlaying = deck.getSnapshot().isPlaying;
        const savedPosition = deck.getCurrentTime();

        deck.loadBuffers(
          { vocals: separated.vocals, instrumental: separated.instrumental },
          "ai-2stems",
          baseBpm,
        );
        syncDeckParameters(playbackRate);
        setVocalsState({ gain: 1, muted: false, solo: false });
        setInstState({ gain: 1, muted: false, solo: false });

        deck.seek(savedPosition);
        if (wasPlaying) {
          deck.play();
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "No se pudieron separar los 2 stems en este navegador.",
        );
        setMode("full");
      } finally {
        setIsSeparatingStems(false);
      }
      return;
    }

    setMode(nextMode);
    if (!currentBuffer) return;

    const wasPlaying = deck.getSnapshot().isPlaying;
    const savedPosition = deck.getCurrentTime();
    deck.loadBuffers({ full: currentBuffer }, nextMode, baseBpm);
    syncDeckParameters(playbackRate);
    deck.seek(savedPosition);
    if (wasPlaying) {
      deck.play();
    }
  };

  const handleStemGainChange = (stem: StemName, val: number) => {
    deck.setStemGain(stem, val);
    if (stem === "vocals") {
      setVocalsState((prev) => ({ ...prev, gain: val }));
    } else if (stem === "instrumental") {
      setInstState((prev) => ({ ...prev, gain: val }));
    }
  };

  const handleStemMuteToggle = (stem: StemName) => {
    deck.toggleStemMute(stem);
    const snap = deck.getSnapshot().stems[stem];
    if (!snap) return;
    if (stem === "vocals") {
      setVocalsState({ gain: snap.gain, muted: snap.muted, solo: snap.solo });
    } else if (stem === "instrumental") {
      setInstState({ gain: snap.gain, muted: snap.muted, solo: snap.solo });
    }
  };

  const handleStemSoloToggle = (stem: StemName) => {
    deck.toggleStemSolo(stem);
    const snap = deck.getSnapshot();
    const v = snap.stems.vocals;
    const i = snap.stems.instrumental;
    if (v) setVocalsState({ gain: v.gain, muted: v.muted, solo: v.solo });
    if (i) setInstState({ gain: i.gain, muted: i.muted, solo: i.solo });
  };

  const handleTwoStemPreset = (preset: "acapella" | "karaoke" | "both") => {
    const vGain = preset === "karaoke" ? 0 : 1;
    const iGain = preset === "acapella" ? 0 : 1;
    deck.setStemGain("vocals", vGain);
    deck.setStemGain("instrumental", iGain);
    setVocalsState((prev) => ({ ...prev, gain: vGain }));
    setInstState((prev) => ({ ...prev, gain: iGain }));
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

  const handleWaveformSeek = (targetTime: number) => {
    if (duration <= 0) return;
    deck.seek(targetTime);
    setCurrentTime(targetTime);
  };

  const handleHotCueTrigger = async (index: 0 | 1 | 2) => {
    if (duration <= 0) return;
    const existingCue = hotCues[index];
    if (existingCue === null) {
      const capturedTime = deck.getCurrentTime();
      setHotCues((prev) => {
        const next: [number | null, number | null, number | null] = [...prev];
        next[index] = capturedTime;
        return next;
      });
      return;
    }

    await mixer.resume();
    deck.seek(existingCue);
    setCurrentTime(existingCue);
    if (!deck.getSnapshot().isPlaying) {
      deck.play();
      setIsPlaying(true);
    }
  };

  const handleClearHotCue = (index: 0 | 1 | 2) => {
    setHotCues((prev) => {
      const next: [number | null, number | null, number | null] = [...prev];
      next[index] = null;
      return next;
    });
  };

  const handlePhaseNudge = (deltaSeconds: number) => {
    if (duration <= 0) return;
    deck.nudge(deltaSeconds);
    setCurrentTime(deck.getCurrentTime());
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

  return (
    <section
      className={`deck-panel deck-${deckId.toLowerCase()}`}
      style={{ "--deck-accent": accentColor } as CSSProperties}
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
              Catálogo Gratis
            </button>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="audius-drawer">
          <div className="provider-tabs">
            <button
              type="button"
              className={
                catalogProvider === "audius"
                  ? "provider-tab active"
                  : "provider-tab"
              }
              onClick={() => {
                setCatalogProvider("audius");
                setSearchResults([]);
                setErrorMessage(null);
              }}
            >
              Audius (Sin clave)
            </button>
            <button
              type="button"
              className={
                catalogProvider === "jamendo"
                  ? "provider-tab active"
                  : "provider-tab"
              }
              onClick={() => {
                setCatalogProvider("jamendo");
                setSearchResults([]);
                setErrorMessage(null);
              }}
            >
              Jamendo (Creative Commons)
            </button>
          </div>

          {catalogProvider === "jamendo" && (
            <div className="jamendo-key-row">
              <KeyRound size={14} />
              <input
                type="text"
                placeholder="Client ID gratuito de devportal.jamendo.com"
                value={jamendoClientId}
                onChange={(event) => setJamendoClientId(event.target.value)}
              />
            </div>
          )}

          <div className="search-row">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              placeholder={
                catalogProvider === "audius"
                  ? "Buscar pistas libres en Audius..."
                  : "Buscar música Creative Commons en Jamendo..."
              }
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleCatalogSearch();
              }}
            />
            <button
              type="button"
              className="deck-accent-pill compact"
              onClick={() => void handleCatalogSearch()}
            >
              Buscar
            </button>
          </div>

          {isSearching && (
            <p className="status-hint">Consultando catálogo...</p>
          )}
          <ul className="search-results">
            {searchResults.map((track) => (
              <li key={`${catalogProvider}-${track.id}`}>
                <button
                  type="button"
                  onClick={() => void handleLoadCatalogTrack(track)}
                >
                  <div className="result-top">
                    <span className="result-title">{track.title}</span>
                    <span className="result-badge">{track.badge}</span>
                  </div>
                  <span className="result-artist">{track.artist}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {errorMessage && <p className="error-banner">{errorMessage}</p>}

      <div className="waveform-section">
        <WaveformView
          deckId={deckId}
          accentColor={accentColor}
          buffer={currentBuffer}
          currentTime={currentTime}
          duration={duration}
          hotCues={hotCues}
          onSeek={handleWaveformSeek}
        />
        <div className="waveform-time-bar">
          <span className="mono-time">{formatTime(currentTime)}</span>
          <span className="mono-time">
            -{formatTime(Math.max(0, duration - currentTime))}
          </span>
        </div>
      </div>

      <div className="hotcues-grid" role="group" aria-label="Puntos Hot Cue">
        {([0, 1, 2] as const).map((idx) => {
          const cueVal = hotCues[idx];
          const isSet = cueVal !== null;
          return (
            <div
              key={idx}
              className={`hotcue-slot ${isSet ? `set slot-${idx + 1}` : ""}`}
            >
              <button
                type="button"
                className="hotcue-trigger"
                disabled={duration === 0}
                onClick={() => void handleHotCueTrigger(idx)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (isSet) handleClearHotCue(idx);
                }}
                title={
                  isSet
                    ? "Saltar al Hot Cue (clic derecho para borrar)"
                    : "Guardar punto Hot Cue aquí"
                }
              >
                <span className="hotcue-label">CUE {idx + 1}</span>
                <span className="mono-val">
                  {isSet ? formatTime(cueVal) : "VACÍO"}
                </span>
              </button>
              {isSet && (
                <button
                  type="button"
                  className="hotcue-clear"
                  onClick={() => handleClearHotCue(idx)}
                  aria-label={`Borrar Hot Cue ${idx + 1}`}
                  title="Borrar Hot Cue"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div
        className="mode-pill-bar four-cols"
        role="group"
        aria-label="Modo de separación"
      >
        <button
          type="button"
          className={mode === "full" ? "mode-pill active" : "mode-pill"}
          onClick={() => void handleModeChange("full")}
        >
          Completa
        </button>
        <button
          type="button"
          className={mode === "mid-side" ? "mode-pill active" : "mode-pill"}
          onClick={() => void handleModeChange("mid-side")}
        >
          Mid-Side
        </button>
        <button
          type="button"
          className={mode === "ai-2stems" ? "mode-pill active" : "mode-pill"}
          onClick={() => void handleModeChange("ai-2stems")}
          disabled={isSeparatingStems}
        >
          IA 2-Stems
        </button>
        <button
          type="button"
          className="mode-pill pro-pill"
          onClick={() => void handleModeChange("stems")}
          title={
            hasWebGpu
              ? "Disponible en Desktop Pro (6 Stems)"
              : "Requiere Desktop Pro"
          }
        >
          6-Stems
          <span className="pro-tag">Desktop</span>
        </button>
      </div>

      {mode === "mid-side" && (
        <div className="midside-card">
          <div className="midside-notice">
            <AlertTriangle size={15} />
            <p>
              El modo Mid-Side puede no ofrecer la mejor experiencia en todas
              las canciones (especialmente audios en mono o sin panoramización
              estéreo). Si no te convence el resultado, prueba{" "}
              <button
                type="button"
                className="inline-link"
                onClick={() => void handleModeChange("ai-2stems")}
              >
                IA 2-Stems
              </button>{" "}
              o la{" "}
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
              Solo Lados (Guitarras)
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

      {mode === "ai-2stems" && (
        <div className="midside-card">
          {isSeparatingStems ? (
            <div className="stem-progress-box">
              <div className="stem-progress-header">
                <span className="icon-label">
                  <Sparkles size={14} className="deck-accent-icon" />
                  Separando Voz e Instrumental en segundo plano...
                </span>
                <span className="mono-val">{separationProgress}%</span>
              </div>
              <div className="stem-progress-track">
                <div
                  className="stem-progress-fill"
                  style={{ width: `${separationProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="preset-row">
                <button
                  type="button"
                  className="pill-button small"
                  onClick={() => handleTwoStemPreset("acapella")}
                >
                  Solo Voz (Acapella)
                </button>
                <button
                  type="button"
                  className="pill-button small"
                  onClick={() => handleTwoStemPreset("karaoke")}
                >
                  Solo Base (Karaoke)
                </button>
                <button
                  type="button"
                  className="pill-button small"
                  onClick={() => handleTwoStemPreset("both")}
                >
                  Mezcla 100%
                </button>
              </div>

              <div className="fader-group">
                <div className="fader-header">
                  <span className="icon-label">
                    <Mic size={13} className="deck-accent-icon" />
                    Voz (Vocals)
                  </span>
                  <div className="fader-meta">
                    <span className="mono-val">
                      {Math.round(vocalsState.gain * 100)}%
                    </span>
                    <button
                      type="button"
                      className={`stem-flag-btn ${vocalsState.muted ? "muted" : ""}`}
                      onClick={() => handleStemMuteToggle("vocals")}
                      title="Silenciar Voz"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      className={`stem-flag-btn ${vocalsState.solo ? "solo" : ""}`}
                      onClick={() => handleStemSoloToggle("vocals")}
                      title="Solo Voz"
                    >
                      S
                    </button>
                    <button
                      type="button"
                      className="reset-dot-btn"
                      title="Restaurar Voz al 100%"
                      disabled={vocalsState.gain === 1}
                      onClick={() => handleStemGainChange("vocals", 1)}
                    >
                      <RotateCcw size={11} />
                    </button>
                  </div>
                </div>
                <DetentSlider
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={vocalsState.gain}
                  detentValue={1}
                  ariaLabel="Vocals stem gain"
                  onChange={(val) => handleStemGainChange("vocals", val)}
                />
              </div>

              <div className="fader-group">
                <div className="fader-header">
                  <span className="icon-label">
                    <Music size={13} className="deck-accent-icon" />
                    Instrumental (Base)
                  </span>
                  <div className="fader-meta">
                    <span className="mono-val">
                      {Math.round(instState.gain * 100)}%
                    </span>
                    <button
                      type="button"
                      className={`stem-flag-btn ${instState.muted ? "muted" : ""}`}
                      onClick={() => handleStemMuteToggle("instrumental")}
                      title="Silenciar Instrumental"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      className={`stem-flag-btn ${instState.solo ? "solo" : ""}`}
                      onClick={() => handleStemSoloToggle("instrumental")}
                      title="Solo Instrumental"
                    >
                      S
                    </button>
                    <button
                      type="button"
                      className="reset-dot-btn"
                      title="Restaurar Instrumental al 100%"
                      disabled={instState.gain === 1}
                      onClick={() => handleStemGainChange("instrumental", 1)}
                    >
                      <RotateCcw size={11} />
                    </button>
                  </div>
                </div>
                <DetentSlider
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={instState.gain}
                  detentValue={1}
                  ariaLabel="Instrumental stem gain"
                  onChange={(val) => handleStemGainChange("instrumental", val)}
                />
              </div>
            </>
          )}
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
              disabled={duration === 0}
              onClick={() => handlePhaseNudge(-0.025)}
              title="Atrasar fase 25 milisegundos"
            >
              -25ms
            </button>
            <button
              type="button"
              className="pill-button small"
              disabled={duration === 0}
              onClick={() => handlePhaseNudge(0.025)}
              title="Adelantar fase 25 milisegundos"
            >
              +25ms
            </button>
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
            className="deck-circle-play"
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
