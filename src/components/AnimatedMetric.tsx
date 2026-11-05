import { useEffect, useRef } from 'react';
import { animate } from 'animejs';

/** The accessible value is always the real total, never a transient animation frame. */
export default function AnimatedMetric({ value }: { value: number | string }) {
  const text = useRef<HTMLSpanElement>(null);
  const previous = useRef(0);
  useEffect(() => {
    if (typeof value !== 'number' || !text.current) return;
    const node = text.current;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => { node.textContent = String(value); previous.current = value; };
    if (preference.matches || !Number.isFinite(value)) { settle(); return; }
    const counter = { value: previous.current };
    const animation = animate(counter, { value, duration: 650, ease: 'out(3)', onUpdate: () => { node.textContent = String(Math.round(counter.value)); }, onComplete: settle });
    const update = () => { if (preference.matches) { animation.cancel(); settle(); } };
    preference.addEventListener('change', update);
    return () => { animation.cancel(); settle(); preference.removeEventListener('change', update); };
  }, [value]);
  return <span className="metric-value"><span className="sr-only">{value}</span><span aria-hidden="true" ref={text}>{value}</span></span>;
}
