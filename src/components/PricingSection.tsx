import { ArrowRight, Check, Sparkles, Users } from "lucide-react";
import { useState } from "react";
import { monthlyPrice, PLANS } from "@/lib/plans";

type PricingSectionProps = {
  href: string;
  signedIn: boolean;
};

export default function PricingSection({ href, signedIn }: PricingSectionProps) {
  const plan = PLANS[0];
  const [employeeCount, setEmployeeCount] = useState(10);

  return (
    <section id="precios" className="cd-pricing scroll-mt-20">
      <div className="cd-wrap">
        <header className="cd-pricing-head">
          <p className="cd-eyebrow"><span /> Precios claros</p>
          <h2>Prueba CHKDor gratis por 7 días.</h2>
          <p>Sin tarjeta ni cargos durante la prueba. Al terminar, decides si continúas.</p>
        </header>
        <article className="cd-pricing-card is-featured">
          <div className="cd-pricing-card-main">
            <div className="cd-pricing-card-head">
              <div>
                <span className="cd-pricing-kicker">Un plan para crecer</span>
                <h3>{plan.name}</h3>
              </div>
              <span className="cd-pricing-popular"><Sparkles aria-hidden="true" /> Todo incluido</span>
            </div>
            <p className="cd-pricing-description">Todas las herramientas de CHKDor para llevar el control de tu equipo.</p>
            <p className="cd-pricing-price"><span>$</span>249</p>
            <p className="cd-pricing-note">MXN al mes · IVA incluido</p>
            <div className="cd-pricing-included"><Users aria-hidden="true" /><strong>Hasta 10 colaboradores incluidos</strong></div>
            <div className="cd-pricing-calculator">
              <label htmlFor="pricing-employee-count">¿Cuántas personas tiene tu equipo?</label>
              <input id="pricing-employee-count" type="number" inputMode="numeric" min={1} max={100000} value={employeeCount} onChange={(event) => setEmployeeCount(Math.min(100000, Math.max(1, Number(event.target.value) || 1)))} />
              <div className="cd-pricing-total" aria-live="polite"><span>Total mensual estimado</span><strong>${monthlyPrice(employeeCount).toLocaleString("es-MX")} <small>MXN</small></strong></div>
              <p>IVA incluido · {employeeCount <= 10 ? "Hasta 10 colaboradores" : `${employeeCount - 10} colaborador${employeeCount - 10 === 1 ? " adicional" : "es adicionales"} a $29 cada uno`}</p>
            </div>
            <a href={signedIn ? href : `/login?registro=1&plan=empresa&colaboradores=${employeeCount}`} className="cd-pricing-button" aria-label={signedIn ? "Ir al panel de CHKDor" : "Comenzar prueba gratis de 7 días"}>
              {signedIn ? "Ir al panel" : "Probar 7 días gratis"}<ArrowRight aria-hidden="true" />
            </a>
            <p className="cd-pricing-footnote">Al terminar, solo se cobra si autorizas continuar en Mercado Pago.</p>
          </div>
          <div className="cd-pricing-benefits">
            <p>Incluido en tu plan</p>
            <ul className="cd-pricing-items">
              {plan.items.slice(0, 4).map((item) => (
                <li key={item}><span><Check aria-hidden="true" /></span>{item}</li>
              ))}
            </ul>
            <div className="cd-pricing-extra">
              <span className="cd-pricing-extra-mark">+</span>
              <div><strong>¿Tu equipo crece?</strong><p>Desde la persona 11, agrega colaboradores por <b>$29 MXN al mes</b> cada uno, IVA incluido.</p></div>
            </div>
          </div>
        </article>
        <p className="cd-pricing-clarity">La prueba empieza al registrar tu empresa. No pedimos tarjeta ni iniciamos una suscripción antes de que elijas continuar.</p>
      </div>
    </section>
  );
}
