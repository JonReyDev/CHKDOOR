import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUpRight, Clock3, MessageCircle, CheckCheck, CalendarDays, FileText, Plus, Check, RotateCcw, ArrowRight, BarChart3 } from 'lucide-react';
import SpotlightCard from '@/components/react-bits/SpotlightCard';
import PricingSection from '@/components/PricingSection';
import HeroClockShowcase from '@/components/HeroClockShowcase';
import { useBrandMotion } from '@/hooks/useBrandMotion';
import './landing-reference.css';
import './landing.css';

const functions = [
  { icon: Clock3, n: '01', title: 'Cada entrada. Cada salida.', text: 'Consulta los registros de tu personal en tiempo real y da seguimiento a las jornadas con salidas pendientes.' },
  { icon: CalendarDays, n: '02', title: 'Turnos con orden.', text: 'Organiza horarios, tolerancias y asigna turnos por colaborador según las necesidades de tu operación.' },
  { icon: FileText, n: '03', title: 'Información que sirve.', text: 'Revisa horas ordinarias, horas extra e incidencias desde un panel claro, exportable en CSV, JSON y PDF.' },
];
const faqs = [
  ['¿Mi equipo necesita otra aplicación?', 'Para registrar su asistencia por WhatsApp, el personal utiliza una conversación desde su teléfono. La administración se realiza en el panel web de CHKDor.'],
  ['¿Qué necesito para usar WhatsApp?', 'La empresa debe configurar un número en WhatsApp Cloud API y completar la aprobación de las plantillas que Meta solicite. Cada persona necesita conexión a internet para enviar su movimiento.'],
  ['¿Qué pasa al terminar la prueba de 7 días?', 'No se realiza ningún cargo automáticamente. El propietario puede elegir continuar y autorizar la suscripción mensual en Mercado Pago; si no lo hace, termina el acceso para iniciar jornadas y usar funciones de pago.'],
  ['¿Esta demostración registra asistencia real?', 'No. La conversación de esta página es una simulación local con datos ficticios. No envía mensajes por WhatsApp ni guarda registros de personal.'],
];

const simPeople = [
  {
    id: 'maria', name: 'María', area: 'Ventas', shift: 'Turno 08:00–17:00 · Oficina',
    steps: [
      { send: 'ENTRADA', time: '08:02', reply: 'Entrada registrada a las 08:02. ¡Buen día, María! Tu jornada quedó abierta.' },
      { send: 'COMIDA', time: '13:00', reply: 'Hora de comida registrada a las 13:00. Cuando regreses, escribe REGRESO.' },
      { send: 'REGRESO', time: '14:00', reply: 'Regreso registrado a las 14:00. Pausa de comida: 1 h 00 min.' },
      { send: 'MIS REGISTROS', time: '16:40', reply: 'Tus registros de hoy (ejemplo): entrada 08:02, comida 13:00–14:00. Si algo no coincide, puedes pedir aclaración desde aquí.' },
      { send: 'SALIDA', time: '17:05', reply: 'Salida registrada a las 17:05. Jornada de ejemplo: 8 h 03 min, con 1 h de comida. ¡Hasta mañana, María!' },
    ],
    boss: { entrada: '08:02', comida: '13:00–14:00', comidaAbierta: '13:00–…', salida: '17:05', horas: '8 h 03 min' },
  },
  {
    id: 'carlos', name: 'Carlos', area: 'Reparto', shift: 'Turno 09:00–18:00 · En ruta',
    steps: [
      { send: 'ENTRADA', time: '09:03', reply: 'Entrada registrada a las 09:03. ¡Buen día, Carlos! Tu jornada quedó abierta.' },
      { send: 'COMIDA', time: '14:00', reply: 'Hora de comida registrada a las 14:00. Cuando regreses, escribe REGRESO.' },
      { send: 'REGRESO', time: '15:00', reply: 'Regreso registrado a las 15:00. Pausa de comida: 1 h 00 min.' },
      { send: 'MIS REGISTROS', time: '17:40', reply: 'Tus registros de hoy (ejemplo): entrada 09:03, comida 14:00–15:00. Si algo no coincide, puedes pedir aclaración desde aquí.' },
      { send: 'SALIDA', time: '18:06', reply: 'Salida registrada a las 18:06. Jornada de ejemplo: 8 h 03 min, con 1 h de comida. ¡Hasta mañana, Carlos!' },
    ],
    boss: { entrada: '09:03', comida: '14:00–15:00', comidaAbierta: '14:00–…', salida: '18:06', horas: '8 h 03 min' },
  },
];

function DemoSection() {
  const [personId, setPersonId] = useState('maria');
  const [step, setStep] = useState(0);
  const person = simPeople.find((p) => p.id === personId) ?? simPeople[0];
  const done = step >= person.steps.length;
  const choose = (id: string) => { setPersonId(id); setStep(0); };
  return <section id="demo" className="cd-demo-section"><div className="cd-wrap cd-demo-grid">
    <div>
      <p className="cd-eyebrow">FAMILIAR PARA ELLOS. ÚTIL PARA TI.</p>
      <h2>Una conversación.{' '}<br/><span>Una jornada más clara.</span></h2>
      <p>Prueba aquí mismo cómo funciona CHKDor. Envía los comandos desde el teléfono simulado (o escribe ENTRADA, COMIDA, REGRESO, SALIDA) y observa cómo se actualiza el panel del jefe al instante.</p>
      <p className="cd-sim-choose">Elige un colaborador de ejemplo:</p>
      <div className="cd-sim-people" role="group" aria-label="Colaborador de ejemplo">
        {simPeople.map((p) => <button key={p.id} type="button" aria-pressed={personId === p.id} className={personId === p.id ? 'is-active' : ''} onClick={() => choose(p.id)}><strong>{p.name} · {p.area}</strong><small>{p.shift}</small></button>)}
      </div>
      <div className="cd-boss-view" aria-live="polite">
        <div className="cd-boss-head"><p className="cd-eyebrow"><BarChart3 size={15}/> VISTA DEL JEFE · PANEL EN VIVO</p><span>{step === 0 ? 'Sin iniciar' : done ? 'Jornada cerrada' : 'En curso'}</span></div>
        <table>
          <thead><tr><th>Colaborador</th><th>Entrada</th><th>Comida</th><th>Salida</th><th>Horas</th></tr></thead>
          <tbody><tr><td>{person.name} (ejemplo)</td><td>{step > 0 ? person.boss.entrada : '—'}</td><td>{step > 2 ? person.boss.comida : step > 1 ? person.boss.comidaAbierta : '—'}</td><td>{step > 4 ? person.boss.salida : '—'}</td><td>{step > 4 ? person.boss.horas : 'Pendiente'}</td></tr></tbody>
        </table>
        <p>El registro formal se exporta en CSV, JSON y PDF con datos de la empresa, CURP, horas ordinarias y extraordinarias e incidencias.</p>
      </div>
      <div className="cd-demo-ctas"><a className="cd-button" href="#solicitar-demo">Solicitar demo para mi empresa</a><a className="cd-text-link" href="https://wa.me/525540189739?text=Hola%2C%20quiero%20una%20demo%20de%20CHKDor" target="_blank" rel="noopener noreferrer">Pedir demo por WhatsApp<ArrowUpRight size={18}/></a></div>
    </div>
    <div className="cd-product-demo">
      <div className="cd-chat">
        <div className="cd-chat-head"><img className="cd-chat-logo" src="/landing/chkdor-emblema.png" width="76" height="76" alt="" /><div><strong>CHKDor</strong><small>Simulador · {person.name}, {person.area.toLowerCase()} (ejemplo)</small></div><MessageCircle size={20}/></div>
        <div className="cd-chat-body" aria-live="polite">
          <span className="cd-today">EJEMPLO DE JORNADA · DATOS FICTICIOS</span>
          <div className="cd-bubble cd-bot">Hola, {person.name}. Escribe ENTRADA para abrir tu jornada, o toca el botón de abajo.<small>08:00</small></div>
          {person.steps.slice(0, step).map((m) => <div key={m.send} className="cd-sim-pair">
            <div className="cd-bubble cd-user">{m.send}<small>{m.time} <CheckCheck size={13}/></small></div>
            <div className="cd-bubble cd-bot">{m.reply}<small>{m.time}</small></div>
          </div>)}
          {done && <div className="cd-bubble cd-bot">Así de simple checa tu equipo. Sin otra app que instalar.<small>{person.boss.salida}</small></div>}
        </div>
        <div className="cd-chat-actions cd-sim-actions">
          {!done
            ? <button className="cd-sim-send" onClick={() => setStep(step + 1)}>Enviar “{person.steps[step].send}”<ArrowUpRight size={15}/></button>
            : <button className="cd-sim-send" onClick={() => setStep(0)}><RotateCcw size={15}/> Probar otra vez</button>}
          <button type="button" disabled={step < 3 || done} onClick={() => setStep(4)}>MIS REGISTROS</button>
        </div>
      </div>
      <div className="cd-demo-caption"><span className="cd-dot"/> SIMULACIÓN EN TU NAVEGADOR · NO GUARDA DATOS NI ENVÍA MENSAJES</div>
    </div>
  </div></section>;
}

function DemoRequestSection() {
  const [form, setForm] = useState({ nombre: '', empresa: '', contacto: '', colaboradores: '1 a 10 colaboradores' });
  const set = (field: string) => (event: { target: { value: string } }) => setForm({ ...form, [field]: event.target.value });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = [
      'Hola, quiero una demo guiada de CHKDor.',
      `Nombre: ${form.nombre}`,
      `Empresa: ${form.empresa}`,
      `Correo o WhatsApp: ${form.contacto}`,
      `Colaboradores en mi equipo: ${form.colaboradores}`,
    ].join('\n');
    window.open(`https://wa.me/525540189739?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };
  return <section id="solicitar-demo" className="cd-section cd-wrap cd-demo-request">
    <div className="cd-demo-request-grid">
      <div>
        <p className="cd-eyebrow">AGENDA O PRUEBA CON TU EQUIPO</p>
        <h2>Solicita una demo<br/><span>para tu operación.</span></h2>
        <p>Si prefieres ver CHKDor configurado con los turnos y reglas de tu empresa, déjanos tus datos. Te mostramos el flujo completo de WhatsApp, el panel de administración y los reportes exportables.</p>
        <ul className="cd-demo-request-list">
          <li><Check size={16}/> Recorrido de 15 minutos enfocado en tu plantilla</li>
          <li><Check size={16}/> Ejemplo real de exportación en CSV, JSON y PDF</li>
          <li><Check size={16}/> Guía para activar tus 7 días gratis sin tarjeta</li>
        </ul>
      </div>
      <form className="cd-demo-form" onSubmit={submit}>
        <label>Tu nombre<input required value={form.nombre} onChange={set('nombre')} placeholder="Ej. Laura Mendoza" autoComplete="name" /></label>
        <label>Nombre de tu empresa<input required value={form.empresa} onChange={set('empresa')} placeholder="Ej. Logística Bajío" autoComplete="organization" /></label>
        <label>Correo o WhatsApp<input required value={form.contacto} onChange={set('contacto')} placeholder="laura@empresa.com o 55 1234 5678" /></label>
        <label>Colaboradores en tu equipo
          <select value={form.colaboradores} onChange={set('colaboradores')}>
            <option>1 a 10 colaboradores</option>
            <option>11 a 25 colaboradores</option>
            <option>26 a 50 colaboradores</option>
            <option>Más de 50 colaboradores</option>
          </select>
        </label>
        <div className="cd-demo-form-foot">
          <p>Al enviar se abre WhatsApp con tus datos ya escritos; tú decides si lo mandas.</p>
          <button type="submit" className="cd-button">Solicitar demo guiada<ArrowRight size={17}/></button>
        </div>
      </form>
    </div>
  </section>;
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
        <a href="#beneficios">Funciones</a>
        <a href="#demo">Demo en vivo</a>
        <a className="nav-demo-link" href="#solicitar-demo">Solicitar demo</a>
        <a href="#precios">Precios</a>
        <a href="#preguntas">Preguntas</a>
        <a className="nav-login" href="/login">Iniciar sesión</a>
        <a className="button" href="#solicitar-demo">Pedir demo</a>
      </nav>
    </div>
  </header>

  <main>
    <section id="inicio" className="wrap hero" aria-labelledby="titulo-inicio">
      <div className="hero-copy">
        <p className="category">Control de asistencia para tu equipo</p>
        <h1 id="titulo-inicio">Cada jornada en orden. <span className="emphasis">Desde WhatsApp.</span></h1>
        <p>Registra entradas, salidas y pausas por WhatsApp. Organiza turnos, revisa incidencias y consulta reportes desde un solo panel, sin apps extra ni checadores biométricos.</p>
        <div className="hero-actions"><a className="button hero-button-primary" href="#demo">Probar demo en vivo</a><a className="button hero-button-outline" href="#solicitar-demo">Solicitar demo guiada</a></div>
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
      <DemoSection />
      <DemoRequestSection />
      <section className="cd-scope cd-wrap" aria-labelledby="cd-scope-title">
        <div className="cd-scope-grid">
          <div>
            <p className="cd-eyebrow">EXPECTATIVAS CLARAS</p>
            <h2 id="cd-scope-title">Lo que CHKDor no hace.</h2>
            <p>No hace nómina, no timbra CFDI de nómina y no lleva reclutamiento. Tampoco usa huella dactilar, reconocimiento facial ni ningún otro dato biométrico: la asistencia se registra por WhatsApp.</p>
          </div>
          <div className="cd-scope-card">
            <h3>CHKDor sí te ayuda a:</h3>
            <ul className="cd-scope-list">
              <li>Registrar entradas, salidas y pausas por WhatsApp.</li>
              <li>Organizar horarios y asignar turnos a tu equipo.</li>
              <li>Consultar jornadas, horas trabajadas e incidencias.</li>
              <li>Exportar reportes por periodo y centro de trabajo.</li>
            </ul>
          </div>
          <div className="cd-scope-card">
            <h3>Registro electrónico de jornada</h3>
            <p>Preparado para lo que piden las disposiciones: identifica a cada persona con nombre, CURP y puesto; calcula horas ordinarias y extraordinarias y permite solicitar aclaraciones dentro de los 15 días siguientes, exportable en CSV, JSON y PDF.</p>
          </div>
        </div>
      </section>
      <PricingSection href={href} signedIn={false} />
      <section id="preguntas" className="cd-faq cd-wrap"><div><p className="cd-eyebrow">TODO MÁS CLARO</p><h2>Buenas preguntas.{' '}<br/><span>Respuestas directas.</span></h2><p className="cd-faq-contact">¿Tienes una duda sobre tu operación? Escríbenos o solicita una demo guiada.</p></div><div>{faqs.map(([q,a])=><details key={q}><summary>{q}<Plus size={19}/></summary><p>{a}</p></details>)}</div></section>
      <section className="cd-final"><div className="cd-wrap"><p className="cd-eyebrow">CADA REGISTRO CUENTA. CADA PERSONA TAMBIÉN.</p><h2>Haz espacio para{' '}<br/><em>lo que sigue.</em></h2><p>Empieza a organizar la asistencia de tu empresa con CHKDor.</p><a className="cd-button cd-button-light" href={href}>{cta}<ArrowUpRight size={20}/></a></div><span className="cd-final-clock" aria-hidden="true"><Clock3/></span></section>
    </div>
  </main>

  <a className="chkdor-chatbot-button" href="https://muse.ai/s/chatbot-chkdor-xjz75x08kxw2sr/0e-TPJtYNxV0tpFgLuWsPZL8cU3UCyhqCVI5zZAP85U" target="_blank" rel="noopener noreferrer" aria-label="Pregúntale a CHKDor (abre en pestaña nueva)"><MessageCircle size={20}/>Pregúntale a CHKDor</a>

  <div className="chkdor-landing"><footer className="cd-wrap cd-footer"><a className="cd-brand" href="#inicio">CHKDOR</a><p>Claridad en cada registro.</p><a href="/terms/">Términos<ArrowUpRight size={14}/></a><a href="/data-processing/">Datos para empresas<ArrowUpRight size={14}/></a><a href="/privacy/">Privacidad<ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} CHKDor</small></footer></div>
</div>;
}
