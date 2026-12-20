import { useState } from 'react';
import { ArrowUpRight, Clock3, MessageCircle, CheckCheck, CalendarDays, FileText, Plus, Check, RotateCcw, Eye } from 'lucide-react';
import SpotlightCard from '@/components/react-bits/SpotlightCard';
import PricingSection from '@/components/PricingSection';
import HeroClockShowcase from '@/components/HeroClockShowcase';
import { useBrandMotion } from '@/hooks/useBrandMotion';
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
  ['¿Cuánto cuesta para mi equipo?', 'Prueba CHKDor durante 7 días sin registrar tarjeta ni recibir cargos. Si decides continuar, cuesta $289 MXN al mes con IVA para hasta 10 colaboradores; desde el colaborador 11 se agregan $29 MXN al mes por persona.'],
  ['¿Qué pasa al terminar la prueba?', 'No se realiza ningún cargo automáticamente. El propietario puede elegir continuar y autorizar la suscripción mensual en Mercado Pago; si no lo hace, termina el acceso para iniciar jornadas y usar funciones de pago.'],
  ['¿Puedo organizar distintos horarios?', 'Sí. El panel permite crear horarios y asignar turnos por colaborador. También puedes revisar incidencias, pausas, horas extra y exportar reportes.'],
  ['¿Esta demostración registra asistencia real?', 'No. La conversación de esta página es una simulación local con datos ficticios. No envía mensajes por WhatsApp ni guarda registros de personal.'],
];

const simSteps = [
  { send: 'ENTRADA', time: '08:02', reply: 'Entrada registrada a las 08:02. ¡Buen día, María! Tu jornada quedó abierta.' },
  { send: 'COMIDA', time: '13:00', reply: 'Hora de comida registrada a las 13:00. Cuando regreses, escribe REGRESO.' },
  { send: 'REGRESO', time: '14:00', reply: 'Regreso registrado a las 14:00. Pausa de comida: 1 h 00 min.' },
  { send: 'MIS REGISTROS', time: '16:40', reply: 'Tus registros de hoy (ejemplo): entrada 08:02, comida 13:00–14:00. Si algo no coincide, puedes pedir aclaración desde aquí.' },
  { send: 'SALIDA', time: '17:05', reply: 'Salida registrada a las 17:05. Jornada de ejemplo: 8 h 03 min, con 1 h de comida. ¡Hasta mañana, María!' },
];
function WhatsAppSimulator() {
  const [step, setStep] = useState(0);
  const [boss, setBoss] = useState(false);
  const done = step >= simSteps.length;
  return <div className="cd-product-demo">
    <div className="cd-chat">
      <div className="cd-chat-head"><img className="cd-chat-logo" src="/landing/chkdor-emblema.png" width="76" height="76" alt="" /><div><strong>CHKDor</strong><small>Simulador · María, equipo de ventas (ejemplo)</small></div><MessageCircle size={20}/></div>
      <div className="cd-chat-body" aria-live="polite">
        <span className="cd-today">EJEMPLO DE JORNADA · DATOS FICTICIOS</span>
        <div className="cd-bubble cd-bot">Hola, María. Escribe ENTRADA para abrir tu jornada, o toca el botón de abajo.<small>08:00</small></div>
        {simSteps.slice(0, step).map((m) => <div key={m.send} className="cd-sim-pair">
          <div className="cd-bubble cd-user">{m.send}<small>{m.time} <CheckCheck size={13}/></small></div>
          <div className="cd-bubble cd-bot">{m.reply}<small>{m.time}</small></div>
        </div>)}
        {done && <div className="cd-bubble cd-bot">Así de simple checa tu equipo. Sin otra app que instalar.<small>17:05</small></div>}
      </div>
      <div className="cd-chat-actions cd-sim-actions">
        {!done
          ? <button onClick={() => setStep(step + 1)}>Enviar “{simSteps[step].send}”<ArrowUpRight size={15}/></button>
          : <button onClick={() => { setStep(0); setBoss(false); }}><RotateCcw size={15}/> Probar otra vez</button>}
        <button aria-pressed={boss} onClick={() => setBoss(!boss)}><Eye size={15}/> {boss ? 'Ocultar vista del jefe' : 'Ver como jefe'}</button>
      </div>
    </div>
    {boss && <div className="cd-boss-view" aria-live="polite">
      <p className="cd-eyebrow">VISTA DEL JEFE · EJEMPLO</p>
      <table>
        <thead><tr><th>Empleado</th><th>Entrada</th><th>Comida</th><th>Salida</th><th>Horas</th></tr></thead>
        <tbody><tr><td>María (ejemplo)</td><td>{step > 0 ? '08:02' : '—'}</td><td>{step > 2 ? '13:00–14:00' : step > 1 ? '13:00–…' : '—'}</td><td>{step > 4 ? '17:05' : '—'}</td><td>{step > 4 ? '8 h 03 min' : 'En curso'}</td></tr></tbody>
      </table>
      <p>El registro formal se exporta en CSV, JSON y PDF, con datos de la empresa, CURP, horas ordinarias y extraordinarias e incidencias.</p>
    </div>}
    <div className="cd-demo-caption"><span className="cd-dot"/> SIMULACIÓN EN TU NAVEGADOR · NO GUARDA DATOS NI ENVÍA MENSAJES</div>
  </div>;
}

export default function LandingView() {
  const motionRoot = useBrandMotion();
  const href = '/login?registro=1';
  const cta = 'Comenzar con mi equipo';
  return <div className="reference-landing" ref={motionRoot}>
  <a className="skip" href="#inicio">Ir al contenido</a>
  <header className="site-header">
    <div className="wrap header-inner">
      <a className="brand" href="#inicio">
        <img src="/landing/chkdor-emblema.png" width="192" height="192" alt="CHKDor" />
        <span>CHKDor</span>
      </a>
      <nav className="links" aria-label="Navegación principal">
        <a href="#inicio">Inicio</a>
        <a href="#beneficios">Funciones</a>
        <a href="#precios">Precios</a>
        <a href="/login?registro=1">Iniciar sesión</a>
        <a className="button" href="#precios">Ver precio y comenzar</a>
      </nav>
    </div>
  </header>

  <main>
    <section id="inicio" className="wrap hero" aria-labelledby="titulo-inicio">
      <div className="hero-copy">
        <p className="category">Control de asistencia para tu equipo</p>
        <h1 id="titulo-inicio">Cada jornada en orden. <span className="emphasis">Desde WhatsApp.</span></h1>
        <p>Registra entradas, salidas y pausas por WhatsApp. Organiza turnos, revisa incidencias y consulta reportes desde un solo panel.</p>
        <div className="hero-actions"><a className="button" href="#precios">Ver precio y comenzar</a><a className="hero-demo-link" href="#demo">Explorar demostración <ArrowUpRight size={17}/></a></div>
        <div className="hero-proof"><span><Check size={15}/> 7 días gratis</span><span><Check size={15}/> Sin tarjeta ni cargos</span><small>Después eliges si continúas</small></div>
      </div>
      <figure className="hero-art">
        <HeroClockShowcase />
      </figure>
    </section>

    <div className="chkdor-landing">
      <section id="beneficios" className="cd-section cd-wrap"><div className="cd-section-head"><p className="cd-eyebrow">LA DIFERENCIA CHKDOR</p><h2>Orden para tu empresa.{' '}<br/><span>Facilidad para tu equipo.</span></h2><p>Del primer registro al cierre de la jornada, reúne lo que necesitas para entender la asistencia de tu personal.</p></div>
        <div className="cd-features">{functions.map(({icon:Icon,n,title,text})=><SpotlightCard key={n} className="cd-feature-card" theme="light" spotlightColor="#45a6cf" proximity={0} intensity={0.3} grain={0}><div className="cd-feature-top"><Icon size={28}/><span>{n}</span></div><h3>{title}</h3><p>{text}</p></SpotlightCard>)}</div>
      </section>
      <section id="demo" className="cd-demo-section"><div className="cd-wrap cd-demo-grid"><div><p className="cd-eyebrow">FAMILIAR PARA ELLOS. ÚTIL PARA TI.</p><h2>Una conversación.{' '}<br/><span>Una jornada más clara.</span></h2><p>Tu personal checa entrada, comida, regreso y salida por WhatsApp, y puede consultar sus registros con MIS REGISTROS. Tú lo ves todo en el panel, con reportes y registro formal exportable.</p><div className="cd-demo-note"><MessageCircle size={22}/><p>Prueba el simulador completo: entrada, comida, regreso, MIS REGISTROS y salida.{' '}<br/><strong>Es una simulación, sin registros reales.</strong></p></div><div className="cd-demo-ctas"><a className="cd-button" href="https://wa.me/525540189739?text=Hola%2C%20quiero%20una%20demo%20de%20CHKDor" target="_blank" rel="noopener noreferrer">Pedir demo por WhatsApp<ArrowUpRight size={18}/></a><a className="cd-text-link" href={href}>Conocer el panel<ArrowUpRight size={18}/></a></div></div>
        <WhatsAppSimulator />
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
          <article><h3>Para administración y Recursos Humanos</h3><p>Consulta entradas y salidas, revisa los horarios asignados y localiza las incidencias que requieren seguimiento. Tener los registros organizados permite preparar la revisión de una jornada sin reunir conversaciones o capturas por separado. Si falta una salida, puedes identificar el registro pendiente y aclararlo con la persona correspondiente antes de interpretar el resultado.</p></article>
          <article><h3>Para equipos que no están en una sola oficina</h3><p>Cuando el equipo trabaja fuera de una oficina, una conversación de WhatsApp puede facilitar el registro de su entrada y salida, sin aparatos especiales en la puerta. Cada colaborador debe estar dado de alta y conocer los mensajes que utiliza la empresa. Para este flujo no necesita instalar una aplicación adicional de CHKDor; sí necesita acceso a WhatsApp y conexión para enviar sus mensajes.</p></article>
          <article><h3>Para revisar horas e incidencias con contexto</h3><p>Los horarios y los registros ayudan a entender cómo se desarrolló la jornada. Revisa las horas laboradas y las incidencias antes de tomar decisiones administrativas. Un registro incompleto necesita aclaración: la ausencia de una checada, por sí sola, no demuestra que una persona haya faltado. CHKDor permite consultar la información para acompañar esa revisión.</p></article>
          <article><h3>Para comenzar con una empresa piloto</h3><p>Prepara la lista de colaboradores, sus horarios y la zona horaria de la operación. Configura el canal de WhatsApp, realiza una entrada y una salida de prueba y confirma el resultado en el panel. Explica al personal cómo registrar sus movimientos y a quién acudir si encuentra un problema. Después revisa los primeros días con la persona responsable de administrar la asistencia.</p></article>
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
      <section id="registro-electronico" className="cd-section cd-wrap"><div className="cd-section-head"><p className="cd-eyebrow">REGISTRO ELECTRÓNICO DE JORNADA</p><h2>Preparado para lo que piden <span>las disposiciones.</span></h2><p>CHKDor está preparado para el registro electrónico de jornada: identifica a cada persona con nombre, CURP y puesto, documenta entradas, salidas, pausas e incidencias, calcula horas ordinarias y extraordinarias, y permite que cada trabajador consulte sus registros y pida aclaración o corrección dentro de los 15 días siguientes a su marcación. El registro formal por centro de trabajo se exporta en CSV, JSON y PDF con los datos de tu empresa.</p><p>La obligación de llevar este registro entra por etapas según el tamaño de la empresa y empieza en centros de trabajo de 11 o más colaboradores. Empezar antes te deja el proceso listo y a tu equipo acostumbrado, sin papel.</p></div></section>
      <PricingSection href={href} signedIn={false} />
      <section id="preguntas" className="cd-faq cd-wrap"><div><p className="cd-eyebrow">TODO MÁS CLARO</p><h2>Buenas preguntas.{' '}<br/><span>Respuestas directas.</span></h2><p className="cd-faq-contact">¿Tienes una duda sobre tu operación? <a href="mailto:jreyesdev11@gmail.com?subject=Consulta%20sobre%20CHKDor">Escríbenos <ArrowUpRight size={15}/></a></p><div className="cd-share-links" aria-label="Compartir CHKDor"><a href="https://wa.me/?text=https%3A%2F%2Fchkdor.web.app%2F" target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fchkdor.web.app%2F" target="_blank" rel="noopener noreferrer">Compartir en LinkedIn</a><a href="https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fchkdor.web.app%2F" target="_blank" rel="noopener noreferrer">Compartir en Facebook</a></div></div><div>{faqs.map(([q,a])=><details key={q}><summary>{q}<Plus size={19}/></summary><p>{a}</p></details>)}</div></section>
      <section className="cd-final"><div className="cd-wrap"><p className="cd-eyebrow">CADA REGISTRO CUENTA. CADA PERSONA TAMBIÉN.</p><h2>Haz espacio para{' '}<br/><em>lo que sigue.</em></h2><p>Empieza a organizar la asistencia de tu empresa con CHKDor.</p><a className="cd-button cd-button-light" href={href}>{cta}<ArrowUpRight size={20}/></a></div><span className="cd-final-clock" aria-hidden="true"><Clock3/></span></section>
    </div>
  </main>

  <div className="chkdor-landing"><footer className="cd-wrap cd-footer"><a className="cd-brand" href="#inicio">CHKDOR</a><p>Claridad en cada registro.</p><a href="/terms/">Términos<ArrowUpRight size={14}/></a><a href="/data-processing/">Datos para empresas<ArrowUpRight size={14}/></a><a href="/privacy/">Privacidad<ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} CHKDor</small></footer></div>
</div>;
}
