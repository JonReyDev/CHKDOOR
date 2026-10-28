import CircularText from "@/components/CircularText";
import { useEffect, useState } from "react";
import {
  ArrowRight, BarChart3, Building2, Clock3,
  Menu, MessageCircle, Users, X,
} from "lucide-react";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";
import { useLandingScroll } from "@/hooks/useLandingScroll";
import WhatsappDemo from "@/components/WhatsappDemo";
import PricingSection from "@/components/PricingSection";

const features = [
  { icon: Clock3, title: "Asistencia en tiempo real", text: "Consulta entradas, salidas y horas trabajadas desde un solo panel." },
  { icon: Users, title: "Tu equipo organizado", text: "Administra colaboradores y mantén la información de cada empresa en orden." },
  { icon: BarChart3, title: "Reportes claros", text: "Revisa registros e incidencias y prepara la información para tu operación." },
  { icon: MessageCircle, title: "Integración con WhatsApp", text: "Configura el canal para que tu equipo registre su jornada con facilidad." },
];

export default function LandingView() {
  const revealRoot = useLandingScroll();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!hasSupabaseClientConfig) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    });
    return () => { active = false; };
  }, []);

  const loginHref = signedIn ? "/" : "/login";
  const loginLabel = signedIn ? "Ir al panel" : "Iniciar sesión";

  return (
    <div ref={revealRoot} className="landing-page min-h-screen overflow-hidden bg-[#fffaf8] text-[#68192F]">
      <header className="sticky top-0 z-30 border-b border-[#68192F]/10 bg-[#EBD1C7]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <a href="#inicio" className="flex items-center gap-3" aria-label="CHKDOOR, inicio">
            <img src="/brand/chkdor-logo.png" alt="CHKDor · Tu jornada comienza aquí" className="h-auto w-40 rounded-lg object-contain sm:w-48" />
          </a>
          <nav className="hidden items-center gap-8 text-sm font-medium text-[#68192F]/65 md:flex">
            <a className="transition hover:text-[#4C9FAD]" href="#beneficios">Beneficios</a>
            <a className="transition hover:text-[#4C9FAD]" href="#como-funciona">Cómo funciona</a>
            <a className="transition hover:text-[#4C9FAD]" href="#precios">Precios</a>
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            {!signedIn && <a href="/login" className="rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:bg-white">Iniciar sesión</a>}
            <a href={loginHref} className="inline-flex items-center gap-2 rounded-xl bg-[#4C9FAD] px-5 py-3 text-sm font-bold text-[#172b30] shadow-lg shadow-[#4C9FAD]/15 transition hover:-translate-y-0.5 hover:bg-[#75bbc4]">
              {signedIn ? loginLabel : "Comenzar"}<ArrowRight size={16} />
            </a>
          </div>
          <button className="grid h-10 w-10 place-items-center rounded-xl border border-[#68192F]/10 md:hidden" aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {menuOpen && <nav className="grid gap-1 border-t border-[#68192F]/10 bg-[#EBD1C7] p-4 md:hidden">
          <a onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm" href="#beneficios">Beneficios</a>
          <a onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm" href="#como-funciona">Cómo funciona</a>
          <a onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm" href="#precios">Precios</a>
          <a className="mt-1 rounded-xl bg-[#4C9FAD] px-4 py-3 text-center text-sm font-bold text-[#172b30]" href={loginHref}>{loginLabel}</a>
        </nav>}
      </header>

      <main>
        <section id="inicio" className="relative overflow-hidden bg-[#68192F] text-white">
          <div data-scroll-glow aria-hidden="true" className="pointer-events-none absolute -right-32 -top-48 h-[600px] w-[600px] rounded-full bg-[#7C75FB]/15 blur-3xl" />
          <div className="relative mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center lg:px-12 lg:py-20">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#EBD1C7] sm:text-sm">Control de asistencia por WhatsApp</p>
              <h1 className="landing-hero-title mt-7 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Tu equipo checa con un mensaje. Tú revisas la jornada sin hojas de cálculo.</h1>
              <div className="mt-7 flex flex-wrap items-center gap-5"><a href={loginHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#CEEF06] px-6 text-sm font-bold text-[#304007] transition hover:bg-[#ddf74e]">{signedIn ? "Ir al panel" : "Comenzar"}<ArrowRight size={18} /></a><a href="#como-funciona" className="text-sm font-semibold text-[#EBD1C7] underline-offset-4 hover:underline">Cómo funciona</a></div>
              <div className="mt-8 flex flex-wrap items-center gap-6"><CircularText /><p className="max-w-xs text-sm leading-7 text-[#EBD1C7]/75">Jornadas · Turnos · Incidencias · Horas extras · Reportes para nómina</p></div>
            </div>
            <div className="w-full">
              <p className="mb-4 text-center text-[10px] font-semibold uppercase tracking-widest text-[#EBD1C7]/70">Prueba la conversación</p>
              <WhatsappDemo />
            </div>
          </div>
        </section>

        <section id="beneficios" className="border-y border-[#68192F]/[.07] bg-white py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Una jornada más sencilla</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Lo que necesitas para llevar el control con confianza.</h2><p className="mt-4 leading-7 text-[#68192F]/60">Herramientas prácticas para que administración y recursos humanos tengan la información a la mano.</p></div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{features.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-2xl border border-[#68192F]/[.08] bg-[#fffaf8]/55 p-6 transition hover:-translate-y-1 hover:border-[#4C9FAD]/25 hover:shadow-lg hover:shadow-[#68192F]/[.05]"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e7f3f4] text-[#4C9FAD]"><Icon size={22} /></span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-[#68192F]/60">{text}</p></article>)}</div>
          </div>
        </section>

        <section className="bg-[#fffaf8] py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">¿Es para tu operación?</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Cuando tu equipo se mueve, el registro va con él.</h2><p className="mt-4 leading-7 text-[#68192F]/65">WhatsApp facilita la asistencia cuando reunir a todos frente a un reloj físico complica el día. Estos son algunos ejemplos.</p></div>
            <div className="mt-10 overflow-hidden rounded-3xl border border-[#68192F]/10 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left"><thead className="bg-[#EBD1C7]/40"><tr><th scope="col" className="px-6 py-5 text-sm font-bold">Tu operación</th><th scope="col" className="px-6 py-5 text-sm font-bold">Cómo ayuda CHKDor</th></tr></thead><tbody className="divide-y divide-[#68192F]/10">{[
              ["Equipos en campo", "Repartidores, cuadrillas y personal de servicio pueden enviar su entrada y salida por WhatsApp sin pasar por una oficina."],
              ["Varias sucursales", "Consulta las empresas desde un mismo panel y filtra sus registros para revisar cada operación por separado."],
              ["Altas frecuentes", "Tu equipo usa una conversación que ya conoce. Registra al colaborador y explícale los mensajes de entrada y salida."],
              ["Teléfonos personales", "El colaborador registra desde WhatsApp, sin instalar una aplicación adicional de CHKDor."],
              ["Una sola entrada para todo el equipo", "Evalúa si un registro en un punto fijo se adapta mejor a tu flujo. WhatsApp resulta útil cuando necesitas registrar desde distintos lugares."],
            ].map(([scenario, benefit]) => <tr key={scenario}><th scope="row" className="w-[30%] px-6 py-6 text-sm font-bold align-top">{scenario}</th><td className="px-6 py-6 text-sm leading-7 text-[#68192F]/65">{benefit}</td></tr>)}</tbody></table></div></div>
          </div>
        </section>

        <section id="como-funciona" className="bg-[#EBD1C7]/35 py-20 sm:py-24">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[.8fr_1.2fr] lg:items-center">
            <div><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Empieza en minutos</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">De la primera entrada al reporte, en tres pasos.</h2><p className="mt-4 max-w-md leading-7 text-[#68192F]/60">Configura tu operación, recibe las checadas y revisa la jornada desde un mismo lugar.</p><a href={loginHref} className="mt-7 inline-flex items-center gap-2 font-semibold text-[#4C9FAD] hover:text-[#286674]">{signedIn ? "Volver al panel" : "Comenzar ahora"}<ArrowRight size={17} /></a></div>
            <div className="grid gap-3 sm:grid-cols-3">{[{ icon: Building2, n: "01", title: "Prepara tu equipo", text: "Da de alta a tus colaboradores y define turnos, días laborales, comida y tolerancia." }, { icon: Users, n: "02", title: "Registra la jornada", text: "Tu equipo envía ENTRADA y SALIDA por WhatsApp. También puedes capturar registros manuales en el panel." }, { icon: Clock3, n: "03", title: "Revisa y reporta", text: "Consulta asistencias, revisa incidencias y aprueba las horas extras antes de preparar tus reportes." }].map(({ icon: Icon, n, title, text }) => <article key={n} className="rounded-2xl border border-[#68192F]/10 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-xs font-bold tracking-widest text-[#4C9FAD]">{n}</span><Icon size={19} className="text-[#4C9FAD]" /></div><h3 className="mt-8 font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-[#68192F]/60">{text}</p></article>)}</div>
          </div>
        </section>

        <section className="bg-white px-5 py-16 sm:px-8">
          <div className="mx-auto grid max-w-7xl gap-8 rounded-3xl border border-[#4C9FAD]/20 bg-[#4C9FAD]/5 p-7 sm:p-10 lg:grid-cols-2">
            <div><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Registro digital de jornada</span><h2 className="mt-4 text-3xl font-bold tracking-tight">La información de tu jornada, organizada.</h2><p className="mt-4 text-sm leading-7 text-[#68192F]/65">Mantén entradas, salidas e incidencias disponibles para el seguimiento de tu equipo y la preparación de reportes internos.</p></div>
            <ul className="grid content-center gap-4 text-sm">{["Entradas y salidas identificadas por colaborador", "Consulta de registros por empresa", "Incidencias con revisión y aprobación", "Horas extras calculadas con jornadas cerradas"].map((item) => <li key={item} className="flex items-start gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#7C75FB]" />{item}</li>)}</ul>
          </div>
        </section>

        <PricingSection href={loginHref} signedIn={signedIn} />

        <section className="bg-[#EBD1C7]/35 px-5 pb-16 sm:px-8 sm:pb-20"><div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 overflow-hidden rounded-[28px] bg-[#68192F] px-7 py-10 text-white sm:px-12 sm:py-12 lg:flex-row lg:items-center"><div className="max-w-xl"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#CEEF06]">CHKDOOR · Control de asistencia</span><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Empieza a tener una jornada más clara.</h2><p className="mt-3 leading-7 text-white/75">Entra a tu espacio de trabajo y lleva el control de tu equipo desde un solo lugar.</p></div><a data-scroll-cta href={loginHref} className="inline-flex min-h-14 shrink-0 items-center gap-2 rounded-xl bg-[#CEEF06] px-6 font-bold text-[#273000] transition hover:bg-[#ddf74e]">{signedIn ? "Ir al panel" : "Iniciar sesión"}<ArrowRight size={18} /></a></div></section>
      </main>
      <footer className="border-t border-[#68192F]/10 bg-white"><div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-xs text-[#68192F]/50 sm:flex-row sm:items-center sm:justify-between sm:px-8"><a href="#inicio" className="flex items-center gap-2 font-bold text-[#68192F]"><img src="/brand/chkdor-logo.png" alt="CHKDor" className="h-auto w-32 rounded-md object-contain" /></a><span>© {new Date().getFullYear()} CHKDOOR · Control de asistencia</span><a className="hover:text-[#4C9FAD]" href="/privacy">Aviso de privacidad</a></div></footer>
    </div>
  );
}
