export function Logo() {
  return (
    <div className="brand-logo" aria-label="DJMyx">
      <svg
        className="brand-icon"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="24"
          cy="24"
          r="21"
          fill="#181818"
          stroke="#1ed760"
          strokeWidth="2.5"
        />
        <circle cx="24" cy="24" r="13" stroke="#333333" strokeWidth="1.5" />
        <circle cx="24" cy="24" r="5" fill="#1ed760" />
      </svg>
      <span className="brand-wordmark">
        <span className="wordmark-base">DJ</span>
        <span className="wordmark-accent">My</span>
        <span className="wordmark-base">x</span>
      </span>
    </div>
  );
}
