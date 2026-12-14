import { Download, Cpu, Layers, Link2, X } from "lucide-react";

interface ProModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProModal({ isOpen, onClose }: ProModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
    >
      <div className="modal-card">
        <header className="modal-header">
          <h2 id="pro-modal-title">
            DJ<span className="accent-text">My</span>x Desktop
          </h2>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </header>

        <p className="modal-intro">
          Estás usando <strong>Web Lite</strong> en el navegador. Descarga la
          edición de escritorio gratuita para usar el motor neuronal completo en
          tu equipo:
        </p>

        <ul className="feature-list">
          <li>
            <Layers size={18} />
            <div>
              <strong>
                Separación IA de 4 y 6 canales (Demucs htdemucs_6s):
              </strong>{" "}
              aísla voz, batería, bajo, guitarra, piano y otros instrumentos con
              calidad de estudio.
            </div>
          </li>
          <li>
            <Cpu size={18} />
            <div>
              <strong>Aceleración GPU NVIDIA (CUDA) y modo CPU:</strong>{" "}
            </div>
          </li>
          <li>
            <Link2 size={18} />
            <div>
              <strong>Importación efímera por URL (opcional):</strong> módulo
              local desactivado por defecto para pistas Creative Commons con
              borrado automático al cerrar sesión.
            </div>
          </li>
        </ul>

        <div className="modal-actions">
          <a
            className="spotify-pill"
            href="https://github.com/hugona06/djmyx/releases"
            target="_blank"
            rel="noreferrer"
          >
            <Download size={18} />
            Descargar desde GitHub Releases
          </a>
        </div>
      </div>
    </div>
  );
}
