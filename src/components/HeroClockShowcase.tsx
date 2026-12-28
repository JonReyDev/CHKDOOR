import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import ClockMark from '@/components/ClockMark';

const floatingEntries = [
  { name: 'María García', time: '8:45 AM', position: '-top-4 -left-8' },
];

/**
 * Tarjeta azul del hero: reloj análogo vivo (hora de Ciudad de México)
 * como pieza principal, con la hora digital chica y el resumen de la
 * jornada de ejemplo (última checada, presentes, salidas pendientes).
 */
export default function HeroClockShowcase() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const time = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(now);

  return <div className="hero-clock-showcase" role="img" aria-label={`Reloj análogo en vivo. Hora de Ciudad de México: ${time}. Ejemplo de jornada: entrada registrada por ${floatingEntries[0].name} a las ${floatingEntries[0].time}; última checada de María González, Ventas, entrada confirmada; 18 de 20 presentes hoy; registro exportable en CSV y PDF.`}>
    {floatingEntries.map((entry) => <div key={`${entry.name}-${entry.time}`} className={`hero-floating-entry ${entry.position}`} aria-hidden="true">
      <span className="hero-floating-entry-check"><Check size={13} /></span>
      <span className="hero-floating-entry-copy"><strong>{entry.name}</strong><small>Entrada registrada</small></span>
      <time>{entry.time}</time>
    </div>)}
    <div className="hero-clock-head" aria-hidden="true">
      <span className="hero-clock-zone">CDMX · TIEMPO REAL</span>
      <span className="hero-clock-live"><i /> CANAL ACTIVO</span>
    </div>
    <div className="hero-clock-main" aria-hidden="true">
      <div className="hero-clock-dial">
        <ClockMark mode="live" now={now} timeZone="America/Mexico_City" className="hero-clock-face" />
      </div>
      <div className="hero-clock-side">
        <span className="hero-clock-op-label">Hora de operación</span>
        <time className="hero-clock-digital" dateTime={now.toISOString()}>{time}</time>
        <span className="hero-clock-shift">Turno matutino · Tolerancia 10 min</span>
        <div className="hero-clock-last">
          <span className="hero-clock-last-head"><span>Última checada</span><b>08:02</b></span>
          <strong>María González · Ventas</strong>
          <span className="hero-clock-last-foot"><span>ENTRADA</span><span className="hero-clock-ok"><Check size={13} /> Confirmada</span></span>
        </div>
      </div>
    </div>
    <div className="hero-clock-stats" aria-hidden="true">
      <span><strong className="hero-clock-stat-lemon">18/20</strong><small>Presentes hoy</small></span>
      <span><strong>0</strong><small>Salidas pendientes</small></span>
      <span><strong>CSV · PDF</strong><small>Registro exportable</small></span>
    </div>
  </div>;
}
