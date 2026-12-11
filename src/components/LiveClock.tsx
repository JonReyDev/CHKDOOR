import ClockMark from "./ClockMark";
import { useEffect, useState } from "react";

export default function LiveClock({ timeZone = "America/Mexico_City" }: { timeZone?: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <div className="live-clock-widget inline-flex items-center gap-3 rounded-xl border border-teal-100 bg-teal-50 px-4 py-2 text-right">
    <ClockMark mode="live" now={now} timeZone={timeZone}/>
    <div className="flex flex-col">
    <span className="text-xs text-teal-800">Hora actual · {timeZone === "America/Mexico_City" ? "Ciudad de México" : timeZone.replace("America/", "").replace(/_/g, " ")}</span>
    <time dateTime={now.toISOString()} aria-label={`Hora actual en ${timeZone}`} className="live-clock text-xl font-semibold tabular-nums text-gray-900">
      {now.toLocaleTimeString("es-MX", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
    </time></div>
  </div>;
}
