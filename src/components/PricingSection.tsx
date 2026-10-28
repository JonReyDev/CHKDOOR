import { Check } from "lucide-react";

const PLANS = [
  {
    name: "Básico",
    price: "$29",
    note: "MXN por colaborador / mes",
    items: ["Checada por WhatsApp", "Bitácora de asistencia", "Hasta 25 colaboradores"],
    featured: false,
  },
  {
    name: "Empresa",
    price: "$45",
    note: "MXN por colaborador / mes",
    items: [
      "Todo lo de Básico",
      "Horas extra LFT y reporte ISR",
      "Buzón de solicitudes",
      "Exportación CSV, Excel y PDF",
    ],
    featured: true,
  },
  {
    name: "Corporativo",
    price: "A medida",
    note: "Más de 250 colaboradores",
    items: ["Múltiples sedes", "Soporte prioritario", "Integración con tu nómina"],
    featured: false,
  },
];

type PricingSectionProps = {
  href: string;
  signedIn: boolean;
};

export default function PricingSection({ href, signedIn }: PricingSectionProps) {
  return (
    <section id="precios" className="scroll-mt-20 bg-[#fffaf8] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Precios</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Paga solo por quien checa</h2>
        </div>
        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
          {PLANS.map((plan) => (
            <article
              key={plan.name}
              className={`flex flex-col rounded-2xl border bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-8 ${
                plan.featured
                  ? "border-[#4C9FAD] ring-2 ring-[#4C9FAD]/20"
                  : "border-[#68192F]/10"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold">{plan.name}</h3>
                {plan.featured && (
                  <span className="rounded-full bg-[#4C9FAD]/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#286674]">
                    Más elegido
                  </span>
                )}
              </div>
              <p className="pt-6 text-4xl font-extrabold tracking-tight">{plan.price}</p>
              <p className="pt-1 text-sm text-[#68192F]/60">{plan.note}</p>
              <ul className="flex-1 space-y-3 pt-6">
                {plan.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#4C9FAD]" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href={href}
                className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#68192F] px-4 text-sm font-bold text-white transition hover:bg-[#521326]"
                aria-label={`${signedIn ? "Ir al panel" : "Comenzar"} con el plan ${plan.name}`}
              >
                {signedIn ? "Ir al panel" : "Comenzar"}
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
