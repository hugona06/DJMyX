import { Palette, RotateCcw, X } from "lucide-react";

export interface ThemeColors {
  brand: string;
  deckA: string;
  deckB: string;
}

interface SettingsModalProps {
  isOpen: boolean;
  colors: ThemeColors;
  onChange: (next: ThemeColors) => void;
  onReset: () => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  { label: "Verde", hex: "#1ed760" },
  { label: "Azul Eléctrico", hex: "#38bdf8" },
  { label: "Cian Neón", hex: "#00f5d4" },
  { label: "Violeta", hex: "#a855f7" },
  { label: "Coral", hex: "#ff6b4a" },
  { label: "Ámbar", hex: "#f59e0b" },
];

export function SettingsModal({
  isOpen,
  colors,
  onChange,
  onReset,
  onClose,
}: SettingsModalProps) {
  if (!isOpen) return null;

  const updateKey = (key: keyof ThemeColors, value: string) => {
    onChange({ ...colors, [key]: value });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-card settings-card"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <div className="modal-title-group">
            <Palette size={20} className="accent-text" />
            <h2 id="settings-modal-title">Ajustes de Apariencia</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar ajustes"
          >
            <X size={20} />
          </button>
        </header>

        <p className="modal-intro">
          Personaliza los colores de cada sección manteniendo la base oscura de
          cabina. Los cambios se aplican en tiempo real.
        </p>

        <div className="color-settings-list">
          <div className="color-setting-row">
            <div className="color-setting-info">
              <span className="color-setting-title">
                Color Central y Logo (My)
              </span>
              <span className="color-setting-desc">
                Logotipo DJMyx, botones principales y consola central
              </span>
            </div>
            <div className="color-picker-controls">
              <div className="swatch-row">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={`brand-${preset.hex}`}
                    type="button"
                    className={`color-swatch ${colors.brand.toLowerCase() === preset.hex ? "selected" : ""}`}
                    style={{ backgroundColor: preset.hex }}
                    title={preset.label}
                    onClick={() => updateKey("brand", preset.hex)}
                  />
                ))}
              </div>
              <label className="native-color-pill">
                <input
                  type="color"
                  value={colors.brand}
                  onChange={(event) => updateKey("brand", event.target.value)}
                  aria-label="Seleccionar color central"
                />
                <span className="mono-val">{colors.brand.toUpperCase()}</span>
              </label>
            </div>
          </div>

          <div className="color-setting-row">
            <div className="color-setting-info">
              <span className="color-setting-title">
                Sección Izquierda (CH A)
              </span>
              <span className="color-setting-desc">
                Plato izquierdo, forma de onda, vinilo y controles del Deck A
              </span>
            </div>
            <div className="color-picker-controls">
              <div className="swatch-row">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={`deckA-${preset.hex}`}
                    type="button"
                    className={`color-swatch ${colors.deckA.toLowerCase() === preset.hex ? "selected" : ""}`}
                    style={{ backgroundColor: preset.hex }}
                    title={preset.label}
                    onClick={() => updateKey("deckA", preset.hex)}
                  />
                ))}
              </div>
              <label className="native-color-pill">
                <input
                  type="color"
                  value={colors.deckA}
                  onChange={(event) => updateKey("deckA", event.target.value)}
                  aria-label="Seleccionar color plato izquierdo"
                />
                <span className="mono-val">{colors.deckA.toUpperCase()}</span>
              </label>
            </div>
          </div>

          <div className="color-setting-row">
            <div className="color-setting-info">
              <span className="color-setting-title">
                Sección Derecha (CH B)
              </span>
              <span className="color-setting-desc">
                Plato derecho, forma de onda, vinilo y controles del Deck B
              </span>
            </div>
            <div className="color-picker-controls">
              <div className="swatch-row">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={`deckB-${preset.hex}`}
                    type="button"
                    className={`color-swatch ${colors.deckB.toLowerCase() === preset.hex ? "selected" : ""}`}
                    style={{ backgroundColor: preset.hex }}
                    title={preset.label}
                    onClick={() => updateKey("deckB", preset.hex)}
                  />
                ))}
              </div>
              <label className="native-color-pill">
                <input
                  type="color"
                  value={colors.deckB}
                  onChange={(event) => updateKey("deckB", event.target.value)}
                  aria-label="Seleccionar color plato derecho"
                />
                <span className="mono-val">{colors.deckB.toUpperCase()}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="modal-actions space-between">
          <button type="button" className="pill-button" onClick={onReset}>
            <RotateCcw size={14} />
            Restaurar colores por defecto
          </button>
          <button type="button" className="spotify-pill" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
