import { useEffect, useMemo, useState } from "react";
import {
  Download,
  FileAudio,
  Github,
  Pause,
  Play,
  Settings,
  Square,
  Volume2,
} from "lucide-react";
import { MixerEngine, type DeckId } from "@djmyx/audio-engine";
import { Logo } from "./components/Logo";
import { DeckPanel } from "./components/DeckPanel";
import { ProModal } from "./components/ProModal";
import { DetentSlider } from "./components/DetentSlider";
import { SettingsModal, type ThemeColors } from "./components/SettingsModal";

const DEFAULT_THEME_COLORS: ThemeColors = {
  brand: "#1ed760",
  deckA: "#1ed760",
  deckB: "#38bdf8",
};

const THEME_STORAGE_KEY = "djmyx_theme_colors";

function loadSavedColors(): ThemeColors {
  if (typeof window === "undefined") return DEFAULT_THEME_COLORS;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_COLORS;
    const parsed = JSON.parse(raw) as Partial<ThemeColors>;
    return {
      brand:
        typeof parsed.brand === "string"
          ? parsed.brand
          : DEFAULT_THEME_COLORS.brand,
      deckA:
        typeof parsed.deckA === "string"
          ? parsed.deckA
          : DEFAULT_THEME_COLORS.deckA,
      deckB:
        typeof parsed.deckB === "string"
          ? parsed.deckB
          : DEFAULT_THEME_COLORS.deckB,
    };
  } catch {
    return DEFAULT_THEME_COLORS;
  }
}

export function App() {
  const mixer = useMemo(() => new MixerEngine(), []);
  const [bpmMap, setBpmMap] = useState<Record<DeckId, number | null>>({
    A: null,
    B: null,
  });
  const [crossfader, setCrossfader] = useState<number>(0.5);
  const [masterVolume, setMasterVolume] = useState<number>(1);
  const [isProModalOpen, setIsProModalOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [themeColors, setThemeColors] = useState<ThemeColors>(() =>
    loadSavedColors(),
  );

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--color-brand", themeColors.brand);
    root.style.setProperty("--color-deck-a", themeColors.deckA);
    root.style.setProperty("--color-deck-b", themeColors.deckB);
    try {
      window.localStorage.setItem(
        THEME_STORAGE_KEY,
        JSON.stringify(themeColors),
      );
    } catch {}
  }, [themeColors]);

  const handleBpmUpdated = (deckId: DeckId, bpm: number | null) => {
    setBpmMap((prev) => ({ ...prev, [deckId]: bpm }));
  };

  const handleSyncRequested = (targetDeckId: DeckId) => {
    const sourceDeckId: DeckId = targetDeckId === "A" ? "B" : "A";
    mixer.syncDeckBpm(sourceDeckId, targetDeckId);
  };

  const handleExportWav = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      const wavBlob = await mixer.exportMixToWav();
      const url = URL.createObjectURL(wavBlob);
      const link = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `djmyx-mix-${stamp}.wav`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "No se pudo exportar la mezcla.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <Logo accentColor={themeColors.brand} />
          <span className="edition-pill">WEB LITE</span>
        </div>

        <div className="topbar-right">
          <a
            className="pill-button"
            href="https://github.com/hugona06/djmyx"
            target="_blank"
            rel="noreferrer"
          >
            <Github size={16} />
            GitHub
          </a>
          <button
            type="button"
            className="pill-button"
            onClick={() => setIsSettingsOpen(true)}
            title="Ajustes de color"
            aria-label="Ajustes de color"
          >
            <Settings size={16} />
            Ajustes
          </button>
          <button
            type="button"
            className="spotify-pill"
            onClick={() => setIsProModalOpen(true)}
          >
            <Download size={16} />
            Desktop Pro
          </button>
        </div>
      </header>

      <main className="booth-grid">
        <DeckPanel
          deckId="A"
          accentColor={themeColors.deckA}
          mixer={mixer}
          otherDeckBpm={bpmMap.B}
          onBpmUpdated={handleBpmUpdated}
          onSyncRequested={handleSyncRequested}
          onOpenProModal={() => setIsProModalOpen(true)}
        />

        <aside className="master-console" aria-label="Consola central">
          <div className="console-badge">MASTER</div>

          <div className="sync-deck-card">
            <span className="card-label">Disparo Simultáneo</span>
            <button
              type="button"
              className="spotify-pill full-width"
              onClick={() => void mixer.playAll()}
            >
              <Play size={16} fill="currentColor" />
              Iniciar A + B
            </button>
            <div className="dual-mini-grid">
              <button
                type="button"
                className="pill-button small"
                onClick={() => mixer.pauseAll()}
              >
                <Pause size={13} />
                Pausar
              </button>
              <button
                type="button"
                className="pill-button small"
                onClick={() => mixer.stopAll()}
              >
                <Square size={12} />
                Detener
              </button>
            </div>
          </div>

          <div className="master-gain-card">
            <div className="fader-header">
              <span className="icon-label">
                <Volume2 size={14} />
                Salida
              </span>
              <span className="mono-val">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={masterVolume}
              aria-label="Volumen maestro"
              onChange={(event) => {
                const val = Number(event.target.value);
                setMasterVolume(val);
                mixer.setMasterVolume(val);
              }}
            />
          </div>

          <div className="crossfader-card">
            <div className="crossfader-header">
              <span className="deck-tag-a">A</span>
              <button
                type="button"
                className="pill-button small"
                onClick={() => {
                  setCrossfader(0.5);
                  mixer.setCrossfader(0.5);
                }}
              >
                Centro
              </button>
              <span className="deck-tag-b">B</span>
            </div>
            <DetentSlider
              min={0}
              max={1}
              step={0.01}
              value={crossfader}
              detentValue={0.5}
              ariaLabel="Crossfader"
              onChange={(val) => {
                setCrossfader(val);
                mixer.setCrossfader(val);
              }}
            />
          </div>

          <div className="export-card">
            <span className="card-label">Renderizado Local</span>
            <button
              type="button"
              className="pill-button small full-width"
              onClick={() => void handleExportWav()}
              disabled={isExporting}
            >
              <FileAudio size={14} />
              {isExporting ? "Renderizando WAV..." : "Exportar Mezcla (.WAV)"}
            </button>
            {exportError && <p className="master-error-note">{exportError}</p>}
          </div>
        </aside>

        <DeckPanel
          deckId="B"
          accentColor={themeColors.deckB}
          mixer={mixer}
          otherDeckBpm={bpmMap.A}
          onBpmUpdated={handleBpmUpdated}
          onSyncRequested={handleSyncRequested}
          onOpenProModal={() => setIsProModalOpen(true)}
        />
      </main>

      <footer className="legal-footer">
        <p>
          <strong>DJMyx</strong> es software libre con fines educativos y
          creativos. Utiliza esta herramienta únicamente con grabaciones propias
          o pistas bajo licencias abiertas como{" "}
          <strong>Creative Commons</strong>. Todo el audio en Web Lite se
          procesa localmente en la memoria de tu navegador sin subirse a
          servidores externos.
        </p>
      </footer>

      <ProModal
        isOpen={isProModalOpen}
        onClose={() => setIsProModalOpen(false)}
      />
      <SettingsModal
        isOpen={isSettingsOpen}
        colors={themeColors}
        onChange={setThemeColors}
        onReset={() => setThemeColors(DEFAULT_THEME_COLORS)}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}
