import { ArrowRight } from "lucide-react";

type PricingSectionProps = {
  href: string;
  signedIn: boolean;
};

export default function PricingSection({ href, signedIn }: PricingSectionProps) {
  return (
    <section id="precios" className="cd-pricing cd-pricing-two scroll-mt-20">
      <div className="cd-wrap">
        <header className="cd-pricing-head">
          <p className="cd-eyebrow">PRECIO CLARO, SIN SORPRESAS</p>
          <h2>Empieza gratis 7 días. <span>Continúa solo si te sirve.</span></h2>
        </header>
        <div className="cd-pricing-cards">
          <article className="cd-plan-card">
            <p className="cd-plan-kicker">PRUEBA INICIAL</p>
            <h3>7 días gratis</h3>
            <p>Crea tu empresa, da de alta a tu equipo y prueba el registro por WhatsApp y el panel web sin registrar tarjeta.</p>
            <a href={href} className="cd-plan-button cd-plan-button-outline">
              {signedIn ? "Ir al panel" : "Solicitar acceso de prueba"}
            </a>
          </article>
          <article className="cd-plan-card is-featured">
            <div className="cd-plan-top">
              <p className="cd-plan-kicker">PLAN EQUIPO</p>
              <span className="cd-plan-badge">IVA incluido</span>
            </div>
            <h3><span>$</span>289 MXN / mes</h3>
            <p>Incluye hasta 10 colaboradores activos. Desde el colaborador 11 se agregan $29 MXN al mes por persona.</p>
            <a href={href} className="cd-plan-button">
              {signedIn ? "Ir al panel" : "Comenzar con mi equipo"}<ArrowRight aria-hidden="true" size={17} />
            </a>
          </article>
        </div>
      </div>
    </section>
  );
}
