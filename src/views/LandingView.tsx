import { useState } from 'react';
import { ArrowUpRight, Clock3, MessageCircle, CheckCheck, CalendarDays, FileText, Plus } from 'lucide-react';
import SpotlightCard from '@/components/react-bits/SpotlightCard';
import PricingSection from '@/components/PricingSection';
import HeroClockShowcase from '@/components/HeroClockShowcase';
import './landing-reference.css';
import './landing.css';

const functions = [
  { icon: Clock3, n: '01', title: 'Cada entrada. Cada salida.', text: 'Consulta los registros de tu personal y da seguimiento a las jornadas con salidas pendientes.' },
  { icon: CalendarDays, n: '02', title: 'Turnos con orden.', text: 'Organiza horarios y asigna turnos según las necesidades de tu equipo.' },
  { icon: FileText, n: '03', title: 'Información que sirve.', text: 'Revisa horas laboradas e incidencias desde un panel, sin perderte entre registros.' },
];
const faqs = [
  ['¿Mi equipo necesita otra aplicación?', 'Para registrar su asistencia por WhatsApp, el personal utiliza una conversación desde su teléfono. La administración se realiza en el panel web de CHKDor.'],
  ['¿Qué necesito para usar WhatsApp?', 'La empresa debe configurar un número en WhatsApp Cloud API y completar la aprobación de las plantillas que Meta solicite. Cada persona necesita conexión a internet para enviar su movimiento.'],
  ['¿Cómo empieza mi empresa?', 'Crea tu cuenta, configura tu empresa y registra a tus colaboradores. Después configura el canal de WhatsApp y los horarios de tu operación.'],
  ['¿Cuánto cuesta para mi equipo?', 'El plan cuesta $249 MXN al mes, IVA incluido, para hasta 10 colaboradores. Desde el colaborador 11 se agregan $29 MXN al mes por cada persona adicional. Usa la calculadora de precios para ver el total.'],
  ['¿Cómo se paga y cuándo se activa?', 'El pago mensual se procesa de forma recurrente con Mercado Pago. Autoriza la suscripción en su plataforma y el servicio se activa al confirmarse el primer pago.'],
  ['¿Puedo organizar distintos horarios?', 'Sí. El panel permite crear horarios y asignar turnos por colaborador. También puedes revisar incidencias, pausas, horas extra y exportar reportes.'],
  ['¿Esta demostración registra asistencia real?', 'No. La conversación de esta página es una simulación local con datos ficticios. No envía mensajes por WhatsApp ni guarda registros de personal.'],
];
export default function LandingView() {
  const [action, setAction] = useState<'Entrada' | 'Salida'>('Entrada');
  const href = '/login?registro=1';
  const cta = 'Crear mi cuenta';
  return <div className="reference-landing">
  <a className="skip" href="#inicio">Ir al contenido</a>
  <header className="site-header">
    <div className="wrap header-inner">
      <a className="brand" href="#inicio">
        <img src="/landing/chkdor-emblema.png" width="192" height="192" alt="" />
        <span>CHKDor</span>
      </a>
      <nav className="links" aria-label="Navegación principal">
        <a href="#beneficios">Funciones</a>
        <a href="#como-funciona">Cómo funciona</a>
        <a href="/login">Iniciar sesión</a>
        <a className="button" href={href}>Crear cuenta</a>
      </nav>
    </div>
  </header>

  <main>
    <section id="inicio" className="wrap hero" aria-labelledby="titulo-inicio">
      <div className="hero-copy">
        <p className="category">Reloj checador web</p>
        <h1 id="titulo-inicio">La asistencia de tu equipo, <span className="emphasis">de WhatsApp al reporte.</span></h1>
        <p>Tu personal registra entradas y salidas por WhatsApp. Tú revisas jornadas, horarios e incidencias en un solo panel.</p>
        <div className="hero-actions">
          <a className="button" href={href}>{cta}</a>
          <a className="hero-secondary" href="#demo">Ver una jornada de ejemplo <ArrowUpRight size={17}/></a>
        </div>
      </div>
      <figure className="hero-art">
        <HeroClockShowcase />
      </figure>
    </section>

    <div className="chkdor-landing">
      <section id="beneficios" className="cd-section cd-wrap"><div className="cd-section-head"><p className="cd-eyebrow">LA DIFERENCIA CHKDOR</p><h2>Orden para tu empresa.{' '}<br/><span>Facilidad para tu equipo.</span></h2><p>Del primer registro al cierre de la jornada, reúne lo que necesitas para entender la asistencia de tu personal.</p></div>
        <div className="cd-features">{functions.map(({icon:Icon,n,title,text})=><SpotlightCard key={n} className="cd-feature-card" theme="light" spotlightColor="#275F98" proximity={0} intensity={0.3} grain={0}><div className="cd-feature-top"><Icon size={28}/><span>{n}</span></div><h3>{title}</h3><p>{text}</p></SpotlightCard>)}</div>
      </section>
      <section id="demo" className="cd-demo-section"><div className="cd-wrap cd-demo-grid"><div><p className="cd-eyebrow">FAMILIAR PARA ELLOS. ÚTIL PARA TI.</p><h2>Una conversación.{' '}<br/><span>Una jornada más clara.</span></h2><p>Tu personal registra su entrada o salida por WhatsApp. La información se reúne en el panel para que puedas revisarla.</p><div className="cd-demo-note"><MessageCircle size={22}/><p>Prueba los botones de esta conversación.{' '}<br/><strong>Es una simulación, sin registros reales.</strong></p></div><a className="cd-text-link" href={href}>Conocer el panel<ArrowUpRight size={18}/></a></div>
        <div className="cd-preview-stack">
          <div className="cd-product-demo"><div className="cd-chat"><div className="cd-chat-head"><div className="cd-chat-avatar"><Clock3 size={22}/></div><div><strong>CHKDor</strong><small>Demostración interactiva</small></div><MessageCircle size={20}/></div><div className="cd-chat-body"><span className="cd-today">EJEMPLO DE JORNADA</span><div className="cd-bubble cd-bot">Hola, Alex. Registra tu entrada o salida para continuar tu jornada.<small>08:00</small></div><div className="cd-bubble cd-user">{action}<small>{action === 'Entrada' ? '08:02' : '17:05'} <CheckCheck size={13}/></small></div><div className="cd-bubble cd-bot" aria-live="polite">{action === 'Entrada' ? 'Tu entrada quedó registrada a las 08:02. ¡Buen día, Alex!' : 'Tu salida quedó registrada a las 17:05. ¡Hasta pronto, Alex!'}<small>{action === 'Entrada' ? '08:02' : '17:05'}</small></div></div><div className="cd-chat-actions">{(['Entrada','Salida'] as const).map(a=><button key={a} aria-pressed={action===a} onClick={()=>setAction(a)}>{a}<ArrowUpRight size={15}/></button>)}</div></div></div>
          <article className="cd-panel-preview" aria-label="Ejemplo de un registro en el panel CHKDor">
            <header><div><span>CHKDOR · PANEL</span><h3>Registros de hoy</h3></div><span className="cd-panel-status">Guardado</span></header>
            <div className="cd-panel-row"><span className="cd-panel-avatar">A</span><div><strong>Alex Rivera</strong><small>{action} · {action === 'Entrada' ? '08:02' : '17:05'} · WhatsApp</small></div><span className="cd-panel-arrow">→</span></div>
          </article>
          <div className="cd-demo-caption"><span className="cd-dot"/> DATOS FICTICIOS · SOLO PARA EXPLORAR</div>
        </div>
      </div></section>
      <section id="como-funciona" className="cd-onboarding">
        <div className="cd-wrap cd-onboarding-inner">
          <header className="cd-onboarding-head">
            <h2>Cómo empieza <span>tu empresa</span></h2>
            <p>Del primer registro al acompañamiento diario.</p>
          </header>
          <ol className="cd-onboarding-timeline">
            {[
              ['Demostración', 'Explora la conversación de WhatsApp y conoce cómo se registran las entradas y salidas.'],
              ['Configuración', 'Crea tu empresa y define la zona horaria y los datos de operación.'],
              ['Colaboradores', 'Da de alta a tu personal y asigna los horarios correspondientes.'],
              ['Conexión', 'Configura WhatsApp y confirma el canal antes de iniciar el uso real.'],
              ['Acompañamiento', 'Consulta registros, revisa incidencias y organiza cada jornada desde el panel.'],
            ].map(([title, text], index) => (
              <li key={title}>
                <span className="cd-onboarding-number" aria-hidden="true">{index + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section id="para-tu-empresa" className="cd-section cd-wrap cd-operation">
        <div className="cd-section-head"><p className="cd-eyebrow">ASISTENCIA QUE SE ENTIENDE</p><h2>Un reloj checador por WhatsApp para tu operación.</h2><p>CHKDor ayuda a reunir los registros de asistencia en un mismo espacio. El personal utiliza WhatsApp para enviar sus movimientos y la administración consulta la información desde el panel web. Así, cada equipo puede organizar su jornada con un proceso conocido y una referencia común.</p></div>
        <div className="cd-operation-grid">
          <article><h3>Para administración y Recursos Humanos</h3><p>Consulta entradas, salidas y horarios en un solo panel. Detecta registros pendientes y acláralos con la persona antes de interpretarlos.</p></article>
          <article><h3>Para equipos en campo o varias ubicaciones</h3><p>El personal registra su jornada por WhatsApp, sin instalar otra aplicación de CHKDor. Necesita acceso y conexión a WhatsApp.</p></article>
          <article><h3>Para revisar incidencias con contexto</h3><p>Revisa horas e incidencias junto al horario asignado. Un registro faltante requiere aclaración; no confirma por sí solo una ausencia.</p></article>
          <article><h3>Para iniciar con una empresa piloto</h3><p>Prepara colaboradores, horarios y zona horaria. Prueba una entrada y una salida por WhatsApp y confirma que aparezcan en el panel.</p></article>
        </div>
        <p className="cd-operation-close">Empieza con un proceso claro para tu equipo y ajusta la configuración a tu operación. El objetivo es dedicar menos esfuerzo a reunir datos y contar con más claridad para revisar cada jornada.</p>
      </section>
      <section className="cd-scope cd-wrap" aria-labelledby="cd-scope-title">
        <div className="cd-scope-card">
          <div><p className="cd-eyebrow">EXPECTATIVAS CLARAS</p><h2 id="cd-scope-title">Lo que CHKDor no hace.</h2></div>
          <div className="cd-scope-copy">
            <p>No hace nómina, no timbra CFDI de nómina y no lleva reclutamiento. Para la mayoría de las empresas que nos eligen, eso ya lo lleva su contador.</p>
            <p>Tampoco usa huella dactilar, reconocimiento facial ni ningún otro dato biométrico: la asistencia se registra por WhatsApp.</p>
            <p>Si necesitas una suite completa de Recursos Humanos, preferimos decírtelo antes de que la pruebes.</p>
            <h3>CHKDor sí te ayuda a:</h3>
            <ul className="cd-scope-list">
              <li>Registrar entradas, salidas y pausas por WhatsApp.</li>
              <li>Organizar horarios y asignar turnos a tus colaboradores.</li>
              <li>Consultar jornadas, horas trabajadas y registros pendientes.</li>
              <li>Revisar incidencias y dar seguimiento a solicitudes de vacaciones.</li>
              <li>Exportar reportes de asistencia por periodo y centro de trabajo.</li>
            </ul>
            <div className="cd-scope-nom">
              <h3>¿Cómo puede apoyar CHKDor a la NOM-037-STPS-2023?</h3>
              <p>La norma contempla horarios de trabajo y pausas. CHKDor te ayuda a organizar turnos, registrar entradas, salidas y pausas por WhatsApp, y consultar reportes de horas por persona y periodo. Estos registros pueden servir como apoyo para documentar y revisar la jornada de quienes trabajan a distancia.</p>
              <p><strong>Importante:</strong> ese apoyo es parcial. CHKDor no gestiona la política de teletrabajo, el listado normativo de personas y equipos, la verificación de las condiciones de seguridad y salud del espacio de trabajo ni la capacitación anual. Tampoco administra el derecho a la desconexión o certifica el cumplimiento de la NOM.</p>
              <p>La empresa debe atender y documentar esos requisitos, incluida la verificación que corresponda con su Comisión de Seguridad e Higiene.</p>
              <a className="cd-text-link" href="https://sidof.segob.gob.mx/notas/5691672" target="_blank" rel="noopener noreferrer">Consulta la NOM oficial en el DOF<ArrowUpRight size={16}/></a>
            </div>
          </div>
        </div>
      </section>
      <PricingSection href={href} signedIn={false} />
      <section id="preguntas" className="cd-faq cd-wrap"><div><p className="cd-eyebrow">TODO MÁS CLARO</p><h2>Buenas preguntas.{' '}<br/><span>Respuestas directas.</span></h2><p className="cd-faq-contact">¿Tienes una duda sobre tu operación? <a href="mailto:jreyesdev11@gmail.com?subject=Consulta%20sobre%20CHKDor">Escríbenos <ArrowUpRight size={15}/></a></p></div><div>{faqs.map(([q,a])=><details key={q}><summary>{q}<Plus size={19}/></summary><p>{a}</p></details>)}</div></section>
      <section className="cd-final"><div className="cd-wrap"><p className="cd-eyebrow">CADA REGISTRO CUENTA. CADA PERSONA TAMBIÉN.</p><h2>Haz espacio para{' '}<br/><em>lo que sigue.</em></h2><p>Empieza a organizar la asistencia de tu empresa con CHKDor.</p><a className="cd-button cd-button-light" href={href}>{cta}<ArrowUpRight size={20}/></a></div><span className="cd-final-clock" aria-hidden="true"><Clock3/></span></section>
    </div>
  </main>

  <div className="chkdor-landing"><footer className="cd-wrap cd-footer"><a className="cd-brand" href="#inicio">CHKDOR</a><p>Claridad en cada registro.</p><a href="/terms/">Términos<ArrowUpRight size={14}/></a><a href="/data-processing/">Datos para empresas<ArrowUpRight size={14}/></a><a href="/privacy/">Privacidad<ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} CHKDor</small></footer></div>
</div>;
}
