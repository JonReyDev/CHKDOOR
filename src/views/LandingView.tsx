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
  { icon: Clock3, title: "Asistencia en tiempo real", text: "Mira entradas, salidas y retardos al instante sin esperar a la revisión manual del cierre del día." },
  { icon: Users, title: "Tu equipo organizado", text: "Administra colaboradores por empresa, áreas y turnos sin perder control de quién falta o quién llegó tarde." },
  { icon: BarChart3, title: "Reportes listos para operar", text: "Genera información clara para nómina, supervisión y toma de decisiones sin hojas de cálculo ni errores." },
  { icon: MessageCircle, title: "WhatsApp como canal natural", text: "Tu equipo registra su jornada desde el mismo canal que usa todos los días, con menos fricción y más adopción." },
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
              <h1 className="landing-hero-title mt-7 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Controla la asistencia de tu equipo desde WhatsApp y deja atrás Excel, llamadas y errores manuales.</h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-[#EBD1C7]/80 sm:text-lg">CHKDOOR registra entradas, salidas, retardos e incidencias en tiempo real para que administración y recursos humanos tomen decisiones con información confiable.</p>
              <div className="mt-7 flex flex-wrap items-center gap-5"><a href={loginHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#CEEF06] px-6 text-sm font-bold text-[#304007] transition hover:bg-[#ddf74e]">{signedIn ? "Ir al panel" : "Solicitar demo"}<ArrowRight size={18} /></a><a href="#como-funciona" className="text-sm font-semibold text-[#EBD1C7] underline-offset-4 hover:underline">Ver cómo funciona</a></div>
              <div className="mt-8 flex flex-wrap items-center gap-6"><CircularText /><p className="max-w-xs text-sm leading-7 text-[#EBD1C7]/75">Asistencia · Retardos · Incidencias · Horas extras · Reportes para nómina</p></div>
            </div>
            <div className="w-full space-y-4">
              <div className="rounded-[28px] border border-[#EBD1C7]/20 bg-[#fffaf8]/5 p-3 shadow-[0_20px_60px_rgba(28,10,18,0.25)] backdrop-blur-sm">
                <p className="mb-3 text-center text-[10px] font-semibold uppercase tracking-widest text-[#EBD1C7]/70">Prueba la conversación</p>
                <WhatsappDemo />
              </div>

              <div className="rounded-[28px] border border-[#EBD1C7]/15 bg-[#fffaf8] p-4 text-[#68192F] shadow-[0_18px_40px_rgba(104,25,47,0.12)]">
                <div className="mb-4 flex items-center justify-between border-b border-[#68192F]/10 pb-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#4C9FAD]">Panel</p>
                    <h3 className="mt-1 text-lg font-bold">Resumen de jornada</h3>
                  </div>
                  <span className="rounded-full bg-[#EBD1C7] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#68192F]">Hoy</span>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { label: "Asistencias", value: "142", tone: "bg-[#EAF4F5] text-[#286674]" },
                    { label: "Incidencias", value: "8", tone: "bg-[#FDEBEA] text-[#8D3A4F]" },
                    { label: "Horas extra", value: "26h", tone: "bg-[#F0EFFF] text-[#4C4CB0]" },
                  ].map((item) => (
                    <div key={item.label} className={`rounded-2xl p-3 ${item.tone}`}>
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em]">{item.label}</p>
                      <p className="mt-2 text-2xl font-bold">{item.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 space-y-2">
                  {[
                    ["María López", "Entrada 08:10 • Salida 18:05"],
                    ["Carlos Ruiz", "Entrada 09:00 • Salida 18:00"],
                    ["Ana García", "Retardo 12 min • Revisado"],
                  ].map(([name, meta]) => (
                    <div key={name} className="flex items-center justify-between rounded-2xl border border-[#68192F]/[.08] bg-[#fffaf8] px-3 py-2.5">
                      <div>
                        <p className="text-sm font-semibold">{name}</p>
                        <p className="text-[11px] text-[#68192F]/60">{meta}</p>
                      </div>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#4C9FAD]" aria-hidden="true" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="beneficios" className="border-y border-[#68192F]/[.07] bg-white py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Menos trabajo manual</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Todo lo que necesitas para que la asistencia deje de ser un dolor de cabeza.</h2><p className="mt-4 leading-7 text-[#68192F]/60">CHKDOOR ayuda a empresas a controlar jornadas, incidencias y reportes con menos errores, menos llamadas y más claridad operativa.</p></div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{features.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-2xl border border-[#68192F]/[.08] bg-[#fffaf8]/55 p-6 transition hover:-translate-y-1 hover:border-[#4C9FAD]/25 hover:shadow-lg hover:shadow-[#68192F]/[.05]"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e7f3f4] text-[#4C9FAD]"><Icon size={22} /></span><h3 className="mt-5 text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-[#68192F]/60">{text}</p></article>)}</div>
          </div>
        </section>

        <section className="bg-[#fffaf8] px-5 py-16 sm:px-8">
          <div className="mx-auto grid max-w-7xl gap-8 rounded-[32px] border border-[#68192F]/10 bg-white p-7 shadow-[0_18px_50px_rgba(104,25,47,0.06)] lg:grid-cols-[1.2fr_0.8fr] lg:p-10">
            <div>
              <span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Por qué elegir CHKDOOR</span>
              <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">La solución para empresas que quieren control sin complicaciones.</h2>
              <p className="mt-4 max-w-xl text-base leading-8 text-[#68192F]/65">No más revisiones manuales, más tarde cada día o errores de captura. Con CHKDOOR, tu operación funciona con un sistema claro, automatizado y fácil de adoptar.</p>
              <div className="mt-7 grid gap-4 sm:grid-cols-3">
                {["+94.2% asistencia", "- errores de captura", "Reportes en minutos"].map((item) => (
                  <div key={item} className="rounded-2xl border border-[#68192F]/10 bg-[#fffaf8] px-4 py-3 text-sm font-semibold text-[#68192F]">{item}</div>
                ))}
              </div>
            </div>

            <div className="rounded-[28px] border border-[#4C9FAD]/20 bg-[#EAF4F5] p-6">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#286674]">Testimonio</p>
              <blockquote className="mt-4 text-xl font-bold leading-8 text-[#68192F]">“Antes revisábamos asistencia en Excel y perdíamos tiempo cada semana. Ahora todo está visible y en tiempo real.”</blockquote>
              <div className="mt-6 border-t border-[#68192F]/10 pt-4">
                <p className="font-semibold text-[#68192F]">María Fernández</p>
                <p className="text-sm text-[#68192F]/60">Administración · Grupo Operación</p>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#fffaf8] py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">¿Te sirve?</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Cuando tu equipo se mueve, el control de asistencia también debe moverse.</h2><p className="mt-4 leading-7 text-[#68192F]/65">Si tienes personal operativo, sucursales o equipos en campo, CHKDOOR te ayuda a evitar retardos, errores de captura y horas extras no revisadas.</p></div>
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
            <div><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Empieza en minutos</span><h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">De la primera checada al reporte final, todo en tres pasos.</h2><p className="mt-4 max-w-md leading-7 text-[#68192F]/60">Configura tu operación, recibe las marcaciones por WhatsApp y revisa la jornada desde un solo panel sin levantar hojas de cálculo.</p><a href={loginHref} className="mt-7 inline-flex items-center gap-2 font-semibold text-[#4C9FAD] hover:text-[#286674]">{signedIn ? "Volver al panel" : "Quiero ver la demo"}<ArrowRight size={17} /></a></div>
            <div className="grid gap-3 sm:grid-cols-3">{[{ icon: Building2, n: "01", title: "Prepara tu equipo", text: "Da de alta a tus colaboradores y define turnos, días laborales, comida y tolerancia." }, { icon: Users, n: "02", title: "Registra la jornada", text: "Tu equipo envía ENTRADA y SALIDA por WhatsApp. También puedes capturar registros manuales en el panel." }, { icon: Clock3, n: "03", title: "Revisa y reporta", text: "Consulta asistencias, revisa incidencias y aprueba las horas extras antes de preparar tus reportes." }].map(({ icon: Icon, n, title, text }) => <article key={n} className="rounded-2xl border border-[#68192F]/10 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-xs font-bold tracking-widest text-[#4C9FAD]">{n}</span><Icon size={19} className="text-[#4C9FAD]" /></div><h3 className="mt-8 font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-[#68192F]/60">{text}</p></article>)}</div>
          </div>
        </section>

        <section className="bg-white px-5 py-16 sm:px-8">
          <div className="mx-auto grid max-w-7xl gap-8 rounded-3xl border border-[#4C9FAD]/20 bg-[#4C9FAD]/5 p-7 sm:p-10 lg:grid-cols-2">
            <div><span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Más control, menos caos</span><h2 className="mt-4 text-3xl font-bold tracking-tight">Información confiable para administrar mejor tu operación.</h2><p className="mt-4 text-sm leading-7 text-[#68192F]/65">Cada entrada, salida y incidencia queda registrada y disponible para revisar, aprobar y reportar en minutos, no en días.</p></div>
            <ul className="grid content-center gap-4 text-sm">{["Entradas y salidas identificadas por colaborador", "Consulta de registros por empresa", "Incidencias con revisión y aprobación", "Horas extras calculadas con jornadas cerradas"].map((item) => <li key={item} className="flex items-start gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#7C75FB]" />{item}</li>)}</ul>
          </div>
        </section>

        <section className="bg-[#fffaf8] px-5 py-12 sm:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
              <div className="overflow-hidden rounded-[28px] border border-[#0a1f2d]/70 bg-[#081b2d] p-3 shadow-[0_28px_80px_rgba(2,10,20,0.4)] sm:p-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex gap-2">
                      <span className="h-3.5 w-3.5 rounded-full bg-[#ff6b5e]" />
                      <span className="h-3.5 w-3.5 rounded-full bg-[#f9d76e]" />
                      <span className="h-3.5 w-3.5 rounded-full bg-[#6ee7a0]" />
                    </div>
                    <span className="text-[12px] font-medium tracking-[0.08em] text-slate-300">admin.chkdoor.app</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-full border border-[#5ac7d8]/40 bg-[#1b2f3b] px-2.5 py-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#6ee7a0]" />
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#d7fbff]">LIVE</span>
                    <span className="ml-1 text-[10px] text-slate-300">09:41</span>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
                  <aside className="rounded-[18px] border border-white/10 bg-[#0f2336]/80 p-4 text-left">
                    {[
                      { label: "Dashboard", active: true },
                      { label: "Asistencia", active: false },
                      { label: "Empleados", active: false },
                      { label: "Jornada", active: false },
                      { label: "Incidencias", active: false },
                      { label: "Reportes", active: false },
                    ].map((item) => (
                      <button key={item.label} className={`mb-2 flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] transition ${item.active ? "bg-[#a8eff5] text-[#0f1d2b]" : "text-slate-300 hover:bg-white/5"}`}>
                        <span>{item.label}</span>
                        {item.active && <span className="h-2.5 w-2.5 rounded-full bg-[#d7fb60]" />}
                      </button>
                    ))}
                  </aside>

                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-3">
                      {[
                        { label: "Empleados activos", value: "1,482" },
                        { label: "Asistencias hoy", value: "94.2%" },
                        { label: "Horas extra", value: "182h" },
                      ].map((item) => (
                        <div key={item.label} className="rounded-[18px] border border-white/10 bg-[#0d2236] p-4">
                          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">{item.label}</p>
                          <p className="mt-4 text-3xl font-bold text-white">{item.value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-[18px] border border-white/10 bg-[#0d2236] p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[16px] font-bold text-white">Rendimiento semanal</h3>
                        <span className="text-[11px] font-semibold text-[#7ae1ff]">+12.6%</span>
                      </div>

                      <div className="mt-5 flex h-40 items-end gap-3">
                        {[42, 62, 52, 80, 66, 95, 88].map((height, index) => (
                          <div key={index} className="flex-1 rounded-t-[14px] bg-gradient-to-t from-[#a8eff5] via-[#7ecce5] to-[#d9f86d]" style={{ height: `${height}%` }} />
                        ))}
                      </div>

                      <div className="mt-3 flex justify-between px-1 text-[10px] uppercase tracking-[0.2em] text-slate-400">
                        <span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span>
                      </div>
                    </div>

                    <div className="rounded-[18px] border border-white/10 bg-[#0d2236] p-4">
                      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Alertas</p>
                      <div className="mt-4 space-y-3">
                        {[
                          ["Retardos", "8 personas"],
                          ["Vacaciones", "12 pendientes"],
                          ["Incidencias", "3 por revisar"],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                            <p className="text-[14px] font-semibold text-white">{label}</p>
                            <p className="text-[11px] text-slate-300">{value}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-[28px] border border-[#9a5b70]/10 bg-[#f3efee] shadow-[0_18px_55px_rgba(86,50,57,0.12)]">
                <aside className="flex h-full min-h-[620px] bg-[#a24559] text-[#f8e9ee]">
                  <div className="w-[170px] border-r border-white/10 p-4 md:p-5">
                    <div className="flex items-center gap-2 border-b border-white/10 pb-4">
                      <div className="grid h-4 w-4 place-items-center rounded-md bg-[#f1dd6d] text-[10px] text-[#4f1d2b]">◫</div>
                      <span className="text-lg font-semibold">Dashboard</span>
                    </div>

                    <nav className="mt-5 space-y-3 text-[19px]">
                      {[
                        "Dashboard",
                        "Asistencia",
                        "Empleados",
                        "Horarios",
                        "Incidencias",
                        "Horas extras",
                        "Reportes",
                        "Configuración",
                      ].map((label, index) => (
                        <button key={label} className={`flex w-full items-center rounded-xl px-3 py-2.5 text-left transition ${index === 0 ? "bg-[#f5e5e6] text-[#6a1d37]" : "text-[#f4dde3] hover:bg-white/5"}`}>
                          {label}
                        </button>
                      ))}
                    </nav>

                    <div className="mt-8 space-y-3 border-t border-white/10 pt-5 text-sm text-[#f3dfe5]">
                      <div className="rounded-xl bg-[#8b3850]/30 px-3 py-2">Mi jornada</div>
                      <div className="px-3 py-2 text-xs">jreyesdeveloper@gmail.com</div>
                      <div className="px-3 py-2">Cerrar sesión</div>
                    </div>
                  </div>

                  <div className="flex-1 bg-[#f5f2f0] p-5 text-[#3a2d2d] md:p-7">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 rounded-xl border border-[#d7d2d1] bg-white/80 px-3 py-2 text-sm text-[#4f4d4d]">
                        <span>Empresas</span>
                        <span className="text-[#6c5a5d]">Todas las empresas</span>
                      </div>
                      <div className="rounded-xl border border-[#cfeaf8] bg-[#dfeff8] px-3 py-2 text-sm font-medium text-[#1e4961]">
                        Hora actual · Mexico City<br />
                        <span className="text-lg font-bold text-[#133d52]">13:32:54</span>
                      </div>
                    </div>

                    <div className="mt-7 flex items-center justify-between border-b border-[#d8d1d0] pb-4">
                      <h2 className="text-4xl font-bold text-[#212121]">CEMTRI</h2>
                      <button className="text-base font-medium text-[#2a7ad3]">Ver empresa →</button>
                    </div>

                    <div className="mt-8">
                      <h3 className="text-[28px] font-bold text-[#1d1d1d]">Resumen de hoy</h3>
                      <p className="mt-2 text-[#6a6565]">Arrastra las tarjetas o usa las flechas para cambiar su orden.</p>
                    </div>

                    <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                      {[
                        { title: "Presentes", value: "1", tone: "#dfeec4", icon: "✓" },
                        { title: "Ausentes", value: "1", tone: "#f2dfe5", icon: "○" },
                        { title: "Retardos", value: "1", tone: "#dfeaf6", icon: "◔" },
                        { title: "Horas extra", value: "0h 0m", tone: "#e5e0fb", icon: "◔" },
                      ].map((card) => (
                        <div key={card.title} className="rounded-[18px] border border-[#d8d1d0] bg-white p-4 shadow-sm">
                          <div className="flex items-center justify-between">
                            <div className="grid h-7 w-7 place-items-center rounded-full" style={{ background: card.tone }}>
                              {card.icon}
                            </div>
                            <button className="text-xl text-[#4b565d]">›</button>
                          </div>
                          <div className="mt-6 text-[14px] font-semibold uppercase tracking-[0.12em] text-[#5d5d5d]">{card.title}</div>
                          <div className="mt-3 text-4xl font-bold text-[#212121]">{card.value}</div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-10">
                      <div className="flex items-center justify-between pb-3">
                        <h4 className="text-[28px] font-bold text-[#1d1d1d]">Registros de hoy</h4>
                        <button className="text-base font-medium text-[#2a7ad3]">Ver todos</button>
                      </div>

                      <div className="overflow-hidden rounded-[18px] border border-[#d5d0cf] bg-white">
                        <div className="grid grid-cols-4 bg-[#efeeed] px-4 py-3 text-sm font-semibold text-[#5a5a5a]">
                          <span>Nombre</span>
                          <span>Entrada</span>
                          <span>Salida</span>
                          <span>Horas</span>
                        </div>
                        <div className="divide-y divide-[#e7e2e1] text-sm text-[#2f2f2f]">
                          {[
                            ["Junito Perez", "12:49", "12:49", "0h 0m"],
                            ["Junito Perez", "11:46", "11:49", "0h 3m"],
                          ].map(([name, entrada, salida, horas]) => (
                            <div key={name + entrada} className="grid grid-cols-4 px-4 py-4">
                              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#f7d85d]" />{name}</span>
                              <span>{entrada}</span>
                              <span>{salida}</span>
                              <span>{horas}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#EBD1C7]/30 px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">Listo para operar</span>
              <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Diseñado para móvil y escritorio sin fricción.</h2>
            </div>

            <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-center">
              <div className="relative mx-auto w-full max-w-xl">
                <div className="absolute -left-3 top-8 h-20 w-20 rounded-full bg-[#7C75FB]/20 blur-3xl" />
                <div className="absolute -right-5 bottom-6 h-28 w-28 rounded-full bg-[#4C9FAD]/20 blur-3xl" />
                <div className="relative rounded-[32px] border border-[#68192F]/10 bg-white p-4 shadow-[0_25px_80px_rgba(104,25,47,0.12)]">
                  <div className="mx-auto max-w-[420px] rounded-[28px] border border-[#68192F]/10 bg-[#fffaf8] p-4">
                    <div className="flex items-center justify-between border-b border-[#68192F]/10 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-xl bg-[#EAF4F5]" />
                        <div>
                          <p className="text-xs text-[#68192F]/50">Empresa</p>
                          <p className="text-sm font-bold text-[#68192F]">MundoNet</p>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#EBD1C7] px-2 py-1 text-[9px] font-bold uppercase tracking-[0.2em] text-[#68192F]">Hoy</span>
                    </div>
                    <div className="mt-4 space-y-3">
                      {[
                        ["Entrada", "08:10"],
                        ["Salida", "18:05"],
                        ["Horas extra", "1:40h"],
                      ].map(([label, value]) => (
                        <div key={label} className="flex items-center justify-between rounded-2xl border border-[#68192F]/[.08] bg-white px-3 py-2.5">
                          <span className="text-xs uppercase tracking-[0.14em] text-[#68192F]/55">{label}</span>
                          <span className="text-sm font-bold text-[#68192F]">{value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[28px] border border-[#68192F]/10 bg-white p-6 shadow-[0_18px_40px_rgba(104,25,47,0.08)] sm:p-8">
                <p className="text-xs font-bold uppercase tracking-[.18em] text-[#4C9FAD]">UX productiva</p>
                <h3 className="mt-4 text-2xl font-bold text-[#68192F]">Confianza en cada pantalla.</h3>
                <ul className="mt-6 space-y-4 text-sm text-[#68192F]/70">
                  {[
                    "Interfaz clara para administración, supervisión y reportes.",
                    "Vista optimizada para desktop con lógica de trabajo y filtros rápidos.",
                    "Experiencia móvil útil para colaboradores y revisión de jornada en campo.",
                    "Diseño coherente con marca, altos y call-to-actions de conversión.",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[#4C9FAD]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <PricingSection href={loginHref} signedIn={signedIn} />

        <section className="bg-[#EBD1C7]/35 px-5 pb-16 sm:px-8 sm:pb-20"><div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 overflow-hidden rounded-[28px] bg-[#68192F] px-7 py-10 text-white sm:px-12 sm:py-12 lg:flex-row lg:items-center"><div className="max-w-xl"><span className="text-xs font-bold uppercase tracking-[.18em] text-[#CEEF06]">CHKDOOR · Control de asistencia</span><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Empieza a tener una jornada más clara.</h2><p className="mt-3 leading-7 text-white/75">Entra a tu espacio de trabajo y lleva el control de tu equipo desde un solo lugar.</p></div><a data-scroll-cta href={loginHref} className="inline-flex min-h-14 shrink-0 items-center gap-2 rounded-xl bg-[#CEEF06] px-6 font-bold text-[#273000] transition hover:bg-[#ddf74e]">{signedIn ? "Ir al panel" : "Iniciar sesión"}<ArrowRight size={18} /></a></div></section>
      </main>
      <footer className="border-t border-[#68192F]/10 bg-white"><div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-xs text-[#68192F]/50 sm:flex-row sm:items-center sm:justify-between sm:px-8"><a href="#inicio" className="flex items-center gap-2 font-bold text-[#68192F]"><img src="/brand/chkdor-logo.png" alt="CHKDor" className="h-auto w-32 rounded-md object-contain" /></a><span>© {new Date().getFullYear()} CHKDOOR · Control de asistencia</span><a className="hover:text-[#4C9FAD]" href="/privacy">Aviso de privacidad</a></div></footer>
    </div>
  );
}
