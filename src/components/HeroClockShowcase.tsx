import { useEffect, useState } from 'react';
import ClockMark from '@/components/ClockMark';

export default function HeroClockShowcase() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const time = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(now);

  return <div className="hero-clock-showcase" aria-label={`Reloj analógico y digital. Hora de Ciudad de México: ${time}`}>
    <div className="hero-clock-analog">
      <span className="hero-clock-label">CHKDOR · RELOJ CHECADOR</span>
      <div className="hero-clock-dial">
        <ClockMark mode="live" now={now} timeZone="America/Mexico_City" className="hero-clock-face" />
      </div>
      <span className="hero-clock-city">CIUDAD DE MÉXICO</span>
    </div>
    <div className="hero-clock-digital" aria-live="off">
      <span className="hero-digital-label"><i /> HORA ACTUAL</span>
      <time dateTime={now.toISOString()}>{time}</time>
      <span className="hero-digital-date">{new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', weekday: 'long', day: 'numeric', month: 'long' }).format(now)}</span>
      <span className="hero-digital-brand">CHKDOR <b>●</b></span>
    </div>
  </div>;
}
