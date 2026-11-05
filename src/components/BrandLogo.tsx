import ClockMark from "./ClockMark";
type BrandLogoProps = { className?: string; inverse?: boolean; timeZone?: string; live?: boolean };

/** Shared wordmark: preserves the supplied clock emblem across product screens. */
export default function BrandLogo({ className = '', inverse = false, timeZone, live = false }: BrandLogoProps) {
  return <span className={`product-brand ${inverse ? 'product-brand-inverse' : ''} ${className}`}>
    <span className="brand-symbol"><ClockMark mode={live ? "live" : "static"} timeZone={timeZone}/></span>
    <span>CHKDOR</span>
  </span>;
}
