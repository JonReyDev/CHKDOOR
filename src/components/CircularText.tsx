import { useId, useState } from "react";
import { ArrowDown, Pause, Play } from "lucide-react";

export default function CircularText() {
  const pathId = `circular-text-${useId().replace(/:/g, "")}`;
  const [paused, setPaused] = useState(false);

  return <div className="circular-badge" data-paused={paused}>
    <a href="#como-funciona" className="circular-badge-link" aria-label="Descubre cómo funciona CHKDor">
      <svg viewBox="0 0 160 160" aria-hidden="true" className="circular-badge-ring">
        <defs><path id={pathId} d="M 80,12 a 68,68 0 1,1 0,136 a 68,68 0 1,1 0,-136" /></defs>
        <text fill="currentColor" fontSize="11" fontWeight="700" letterSpacing="2">
          <textPath href={`#${pathId}`} textLength="427" lengthAdjust="spacing">CHKDOR · CADA MINUTO CUENTA · CHKDOR · CADA MINUTO CUENTA · </textPath>
        </text>
      </svg>
      <span className="circular-badge-center"><ArrowDown size={26} aria-hidden="true" /></span>
    </a>
    <button type="button" className="circular-badge-toggle" aria-pressed={paused} aria-label={paused ? "Reanudar giro del texto circular" : "Pausar giro del texto circular"} onClick={() => setPaused((current) => !current)}>
      {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}<span>{paused ? "Reanudar" : "Pausar"}</span>
    </button>
  </div>;
}
