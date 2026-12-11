import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate } from 'animejs';
import { clockAngles, nearestClockAngle } from '@/lib/clock';

type Props = { mode?: 'static' | 'intro' | 'live'; timeZone?: string; now?: Date; className?: string };
type HandAngles = { hour: number; minute: number; second: number };
const REST: HandAngles = { hour: 310, minute: 50, second: 0 };
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Native vector master: fixed monogram and independently pivoted orange hands. */
export default function ClockMark({ mode = 'static', timeZone = 'America/Mexico_City', now, className = '' }: Props) {
  const hour = useRef<SVGGElement>(null);
  const minute = useRef<SVGGElement>(null);
  const second = useRef<SVGGElement>(null);
  const current = useRef({ ...REST });
  const previousZone = useRef('');
  const [tick, setTick] = useState(() => new Date());
  const hasFixedTime = now !== undefined;
  const date = now ?? tick;
  const timestamp = date.getTime();
  const paint = () => {
    hour.current?.setAttribute('transform', `rotate(${current.current.hour} 250 250)`);
    minute.current?.setAttribute('transform', `rotate(${current.current.minute} 250 250)`);
    second.current?.setAttribute('transform', `rotate(${current.current.second} 250 250)`);
  };

  useEffect(() => {
    if (mode !== 'live' || hasFixedTime) return;
    const update = () => setTick(new Date());
    update();
    const timer = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [mode, hasFixedTime]);

  useBrowserLayoutEffect(() => {
    if (mode !== 'live') {
      if (mode === 'static') { current.current = { ...REST }; paint(); }
      return;
    }
    const target = { ...clockAngles(new Date(timestamp), timeZone), second: new Date(timestamp).getSeconds() * 6 };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (previousZone.current !== timeZone || reduced.matches) {
      previousZone.current = timeZone;
      current.current = target;
      paint();
      return;
    }
    const movement = animate(current.current, {
      hour: nearestClockAngle(current.current.hour, target.hour),
      minute: nearestClockAngle(current.current.minute, target.minute),
      second: nearestClockAngle(current.current.second, target.second),
      duration: 220, ease: 'out(2)', onUpdate: paint,
    });
    const settle = () => {
      movement.cancel();
      current.current = target;
      paint();
    };
    const onPreference = () => { if (reduced.matches) settle(); };
    reduced.addEventListener('change', onPreference);
    return () => { movement.cancel(); reduced.removeEventListener('change', onPreference); };
  }, [mode, timestamp, timeZone]);

  useEffect(() => {
    if (mode !== 'intro') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let movement: ReturnType<typeof animate> | undefined;
    let started = false;
    const settle = () => { movement?.cancel(); current.current = { ...REST }; paint(); };
    const start = () => {
      if (document.documentElement.dataset.startupPending) return;
      if (reduced.matches) { settle(); return; }
      if (started) return;
      started = true;
      current.current = { hour: REST.hour - 360, minute: REST.minute - 720, second: REST.second };
      paint();
      movement = animate(current.current, { hour: REST.hour, minute: REST.minute, duration: 1650, delay: 250, ease: 'out(4)', onUpdate: paint, onComplete: settle });
    };
    const onPreference = () => { if (reduced.matches) settle(); };
    start();
    window.addEventListener('chkdor:ready', start);
    reduced.addEventListener('change', onPreference);
    return () => { movement?.cancel(); window.removeEventListener('chkdor:ready', start); reduced.removeEventListener('change', onPreference); };
  }, [mode]);

  return <svg className={`clock-mark ${className}`} viewBox="0 0 500 500" fill="none" aria-hidden="true" focusable="false" data-clock-mode={mode}>
    <circle cx="250" cy="250" r="231" stroke="#1c5482" strokeWidth="10"/>
    <circle cx="250" cy="250" r="211" stroke="#1c5482" strokeWidth="9"/>
    {Array.from({ length: 12 }, (_, index) => <path key={index} d="M250 66 V93" transform={`rotate(${index * 30} 250 250)`} stroke={index % 3 === 0 ? '#1c5482' : '#45a6cf'} strokeWidth="10"/>)}
    <path d="M239 105 A147 147 0 1 0 260 105" stroke="#45a6cf" strokeWidth="13"/>
    <path d="M250 105 V396 M178 165 V346 M178 250 H250 M250 250 L346 355" stroke="#1c5482" strokeWidth="13"/>
    <g ref={hour} data-hand="hour" transform={`rotate(${REST.hour} 250 250)`}><path d="M243 259 V158 H238 L250 135 L262 158 H257 V259 Z" fill="#c50049" stroke="#F5F7F6" strokeWidth="2.5" strokeLinejoin="round"/></g>
    <g ref={minute} data-hand="minute" transform={`rotate(${REST.minute} 250 250)`}><path d="M243 260 V115 H238 L250 90 L262 115 H257 V260 Z" fill="#c50049" stroke="#F5F7F6" strokeWidth="2.5" strokeLinejoin="round"/></g>
    <g ref={second} data-hand="second" transform={`rotate(${REST.second} 250 250)`}><path d="M248 270 L246 115 Q250 104 254 115 L252 270 Z" fill="#f6e917" stroke="#1c5482" strokeWidth="2" strokeLinejoin="round"/><circle cx="250" cy="112" r="7" fill="#f6e917" stroke="#1c5482" strokeWidth="2"/></g>
    <circle cx="250" cy="250" r="17" fill="#f6e917"/>
  </svg>;
}
