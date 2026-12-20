import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { animate, createScope, createTimeline, stagger } from 'animejs';
import BrandLogo from './BrandLogo';
import './startup.css';

// Preload de bienvenida: se muestra una vez por sesión de pestaña. La clave
// subió a v2 con la landing corta (19 dic 2026) para que quien ya traía la
// sesión marcada como vista vuelva a verlo una vez con el diseño nuevo;
// recargar en la misma pestaña no lo repite.
const SESSION_KEY = 'chkdor-startup-v2';
function shouldShow() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { return sessionStorage.getItem(SESSION_KEY) !== 'seen'; } catch { return true; }
}
function Commuter({ x, color, variant }: { x: number; color: string; variant: number }) {
  return <g transform={`translate(${x} 0)`}><g className="commuter">
    <g className="commuter-body">
      <path d="M-5 184 L-16 217" stroke="#f0b891" strokeWidth="9" strokeLinecap="round" />
      <path d="M7 184 L21 203 L29 192" stroke="#f0b891" strokeWidth="9" strokeLinecap="round" />
      <rect x="-10" y="162" width="26" height="48" rx="10" fill={color}/>
      {variant === 1 && <path d="M-8 166 L-20 174 L-20 202 L-11 205" fill="#f6e917"/>}
      <rect x="25" y="181" width="9" height="16" rx="2" fill="#090a0c"/>
      <rect x="27" y="184" width="5" height="9" rx="1" fill="#deedf1"/>
      <circle cx="3" cy="145" r="13" fill="#f0b891"/>
      <path d={variant === 2 ? 'M-10 149 Q-18 126 5 129 Q23 134 14 151 L11 139 L-6 139 Z' : 'M-10 143 Q-14 125 8 130 Q19 134 16 142 L3 137 Z'} fill="#1c5482"/>
      {variant === 0 && <path d="M-10 143 Q-22 134 -17 158" fill="none" stroke="#1c5482" strokeWidth="7" strokeLinecap="round"/>}
    </g>
    <g className="walk-leg walk-leg-front"><path d="M-3 208 L-8 232 L-2 254" fill="none" stroke="#deedf1" strokeWidth="10" strokeLinecap="round"/><path d="M-3 255 H8" stroke="#1c5482" strokeWidth="7" strokeLinecap="round"/></g>
    <g className="walk-leg walk-leg-back"><path d="M9 208 L16 231 L10 254" fill="none" stroke="#8bb9c7" strokeWidth="10" strokeLinecap="round"/><path d="M10 255 H21" stroke="#1c5482" strokeWidth="7" strokeLinecap="round"/></g>
  </g></g>;
}

export default function StartupExperience({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(shouldShow);
  const [stage, setStage] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const finish = useCallback(() => {
    try { sessionStorage.setItem(SESSION_KEY, 'seen'); } catch { /* Storage can be unavailable. */ }
    setVisible(false);
    delete document.documentElement.dataset.startupPending;
    window.dispatchEvent(new Event('chkdor:ready'));
  }, []);

  useLayoutEffect(() => {
    if (!visible) { content.current?.removeAttribute("inert"); return; }
    const contentNode = content.current;
    contentNode?.setAttribute("inert", "");
    document.documentElement.dataset.startupPending = 'true';
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onPreference = () => { if (media.matches) finish(); };
    media.addEventListener('change', onPreference);
    // The independent timeout guarantees access even if animation rendering stalls.
    const fallback = window.setTimeout(finish, 3600);
    const scope = createScope({ root });
    scope.add(() => {
      animate('.walk-leg-front', { rotate: [-24, 24], alternate: true, duration: 260, loop: true, ease: 'inOutSine' });
      animate('.walk-leg-back', { rotate: [24, -24], alternate: true, duration: 260, loop: true, ease: 'inOutSine' });
      animate('.commuter-body', { y: [0, -3], alternate: true, duration: 260, loop: true, ease: 'inOutSine' });
      createTimeline({ onComplete: finish })
        .add('.startup-card', { opacity: [0, 1], y: [12, 0], duration: 300, ease: 'out(3)' }, 0)
        .add('.commuter', { x: [0, 265], duration: 1150, delay: stagger(100), ease: 'inOut(2)' }, 100)
        .call(() => setStage(1), 1250)
        .add('.check-in-glow', { opacity: [0, 1], scale: [0.8, 1], duration: 280 }, 1300)
        .add('.scene-check', { strokeDashoffset: [45, 0], duration: 350, ease: 'out(3)' }, 1380)
        .call(() => setStage(2), 1850)
        .add('.commuter', { x: [265, 405], duration: 700, delay: stagger(70), ease: 'inOut(2)' }, 1850)
        .add('.startup-overlay', { opacity: [1, 0], duration: 260, ease: 'inOut(2)' }, 2750);
    });
    return () => {
      contentNode?.removeAttribute("inert");
      window.clearTimeout(fallback);
      media.removeEventListener('change', onPreference);
      document.body.style.overflow = previousOverflow;
      delete document.documentElement.dataset.startupPending;
      scope.revert();
    };
  }, [visible, finish]);

  return <>
    <div ref={content} aria-hidden={visible || undefined}>{children}</div>
    {visible && <div ref={root} className="startup-root"><div className="startup-overlay" role="region" aria-label="Bienvenida a CHKDor">
      <div className="startup-top"><BrandLogo inverse/><button onClick={finish} className="startup-skip">Omitir animación <span aria-hidden="true">↗</span></button></div>
      <div className="startup-card"><p className="startup-eyebrow">ASÍ COMIENZA UNA JORNADA</p><p className="startup-title">Cada persona.<br/><em>Un nuevo comienzo.</em></p>
      <svg className="startup-scene" viewBox="0 0 800 300" aria-hidden="true">
        <circle cx="677" cy="53" r="28" fill="#f6e917"/><path d="M15 258 H785" stroke="#45a6cf" strokeWidth="2"/><path d="M15 274 H785" stroke="#45a6cf" opacity=".2"/>
        <g fill="#45a6cf" opacity=".65"><rect x="35" y="78" width="62" height="173" rx="5"/><rect x="115" y="105" width="85" height="146" rx="5"/><rect x="225" y="58" width="66" height="193" rx="5"/></g>
        <path d="M52 100 H80 M52 122 H80 M52 144 H80 M132 127 H181 M132 149 H181 M242 80 H273 M242 102 H273" stroke="#8bb9c7" opacity=".55" strokeWidth="6"/>
        <g><rect x="604" y="85" width="147" height="170" rx="8" fill="#deedf1"/><path d="M614 85 L675 55 L741 85" fill="#1c5482"/><rect x="652" y="190" width="48" height="65" rx="3" fill="#1c5482"/><path d="M676 195 V255" stroke="#f6e917" strokeWidth="2"/><g fill="#45a6cf"><rect x="625" y="106" width="30" height="27" rx="2"/><rect x="680" y="106" width="30" height="27" rx="2"/><rect x="625" y="148" width="30" height="27" rx="2"/><rect x="680" y="148" width="30" height="27" rx="2"/></g><text x="678" y="41" textAnchor="middle" fill="#deedf1" fontSize="10" letterSpacing="3">TU TRABAJO</text></g>
        <g><rect x="511" y="178" width="9" height="77" rx="3" fill="#8bb9c7"/><rect x="486" y="116" width="58" height="78" rx="12" fill="#090a0c" stroke="#45a6cf"/><rect x="494" y="125" width="42" height="40" rx="6" fill="#1c5482"/><circle cx="515" cy="145" r="11" fill="none" stroke="#deedf1" strokeWidth="2"/><path d="M515 138 V145 L520 148" stroke="#f6e917" strokeWidth="2"/><circle className="check-in-glow" cx="515" cy="176" r="7" fill="#f6e917" opacity="0"/></g>
        <Commuter x={60} color="#c50049" variant={0}/><Commuter x={129} color="#f6e917" variant={1}/><Commuter x={198} color="#45a6cf" variant={2}/>
        <g className="check-in-glow" opacity="0"><rect x="396" y="75" width="173" height="29" rx="14" fill="#f6e917"/><path className="scene-check" d="M408 89 L413 94 L422 83" fill="none" stroke="#090a0c" strokeWidth="2" strokeDasharray="45" strokeDashoffset="45"/><text x="431" y="94" fill="#090a0c" fontSize="10" fontWeight="600">Entrada · ejemplo visual</text></g>
      </svg>
      <div className="startup-stages" aria-hidden="true">{['Camino al trabajo', 'Checar entrada', 'Comenzar el día'].map((label, i) => <span key={label} className={stage >= i ? 'is-active' : ''}><b>0{i + 1}</b>{label}</span>)}</div>
      <p className="startup-status" role="status">Preparando tu espacio de trabajo…</p></div>
      <div className="startup-bottom"><span>PRECISIÓN · ORGANIZACIÓN · CERCANÍA</span><span>CHKDor</span></div>
    </div></div>}
  </>;
}
