import ClockMark from "@/components/ClockMark";
import ClickSpark from '@/components/react-bits/ClickSpark';
import SpotlightCard from '@/components/react-bits/SpotlightCard';
import { useBrandMotion } from '@/hooks/useBrandMotion';
import { useEffect, useState } from 'react';
import { ArrowUpRight, ArrowRight, Clock3, MessageCircle, Check, CheckCheck, Menu, X, CalendarDays, FileText, Users, Plus } from 'lucide-react';
import { hasSupabaseClientConfig, supabase } from '@/lib/supabase';
import './landing.css';

const functions = [
  { icon: Clock3, n: '01', title: 'Cada entrada. Cada salida.', text: 'Consulta los registros de tu personal y da seguimiento a las jornadas con salidas pendientes.' },
  { icon: CalendarDays, n: '02', title: 'Turnos con orden.', text: 'Organiza horarios y asigna turnos según las necesidades de tu equipo.' },
  { icon: FileText, n: '03', title: 'Información que sirve.', text: 'Revisa horas laboradas e incidencias desde un panel, sin perderte entre registros.' },
];
const faqs = [
  ['¿Mi equipo necesita otra aplicación?', 'Para registrar su asistencia por WhatsApp, el personal utiliza una conversación desde su teléfono. La administración se realiza en el panel web de CHKDor.'],
  ['¿Cómo empieza mi empresa?', 'Crea tu cuenta, configura tu empresa y registra a tus colaboradores. Después configura el canal de WhatsApp y los horarios de tu operación.'],
  ['¿Puedo organizar distintos horarios?', 'Sí. El panel permite crear horarios y asignar turnos de forma individual o masiva.'],
  ['¿Esta demostración registra asistencia real?', 'No. La conversación de esta página es una simulación local con datos ficticios. No envía mensajes por WhatsApp ni guarda registros de personal.'],
];
export default function LandingView() {
  const motionRoot = useBrandMotion();
  const [menu, setMenu] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [action, setAction] = useState<'Entrada' | 'Salida'>('Entrada');
  useEffect(() => {
    if (!hasSupabaseClientConfig) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => { if (active) setSignedIn(Boolean(data.session)); });
    return () => { active = false; };
  }, []);
  const href = signedIn ? '/' : '/login?registro=1';
  const cta = signedIn ? 'Ir a mi panel' : 'Comenzar con mi equipo';
  return <div ref={motionRoot} className="chkdor-landing">
    <a className="cd-skip" href="#contenido">Saltar al contenido</a>
    <header className="cd-header"><div className="cd-wrap cd-nav">
      <a href="#inicio" className="cd-brand" aria-label="CHKDor, inicio"><span className="brand-symbol"><ClockMark/></span>CHKDOR</a>
      <nav aria-label="Navegación principal" className={menu ? 'cd-links is-open' : 'cd-links'}>
        {[['#beneficios','La diferencia'],['#como-funciona','Cómo funciona'],['#preguntas','Preguntas']].map(([url,label])=><a key={url} href={url} onClick={()=>setMenu(false)}>{label}</a>)}
      </nav>
      <a className="cd-login" href={signedIn ? '/' : '/login'}>{signedIn ? 'Mi panel' : 'Iniciar sesión'}<ArrowUpRight size={15}/></a>
      <button className="cd-menu" onClick={()=>setMenu(!menu)} aria-expanded={menu} aria-label={menu ? 'Cerrar menú' : 'Abrir menú'}>{menu ? <X/>:<Menu/>}</button>
    </div></header>
    <main id="contenido">
      <section id="inicio" className="cd-hero"><div className="cd-wrap cd-hero-grid">
        <div className="cd-hero-copy"><p className="cd-eyebrow"><span/>RELOJ CHECADOR + WHATSAPP</p>
          <h1><span className="motion-line">Tu equipo checa.</span>{' '}<br/><span className="motion-line">Tu empresa</span>{' '}<br/><em className="motion-line">avanza.</em></h1>
          <p className="cd-intro">La asistencia de tu personal, más clara y más cerca. Organiza entradas, salidas y horarios con la facilidad de WhatsApp.</p>
          <ClickSpark className="motion-spark" sparkColor={["#A8C61F", "#CC531B"]} sparkCount={5} sparkRadius={22} duration={350}><div className="cd-actions"><a className="cd-button" href={href}>{cta}<ArrowUpRight size={19}/></a><a className="cd-text-link" href="#demo">Explorar la demo<ArrowRight size={17}/></a></div></ClickSpark>
          <p className="cd-small"><Check size={14}/> Tu equipo en WhatsApp. Tú, con la información a la mano.</p>
        </div>
        <div className="cd-hero-art"><div className="cd-art-top"><span>PRECISIÓN QUE CONECTA.</span><span>01 / CHKDOR</span></div><div className="cd-logo-art cd-vector-logo" role="img" aria-label="CHKDor: reloj con manecillas animadas"><ClockMark mode="intro"/><span>CHKDOR</span></div><div className="cd-floating"><span className="cd-status"><Check size={15}/></span><div><strong>Una jornada, en orden.</strong><small>Cada registro cuenta.</small></div><Clock3 size={24}/></div><div className="cd-art-bottom"><span>TIEMPO BIEN REGISTRADO.</span><span>PERSONAS BIEN CONECTADAS.</span></div></div>
      </div></section>
      <div className="cd-ribbon"><div className="cd-wrap"><span>Menos tareas manuales.</span><span>Más claridad en la asistencia.</span><ArrowUpRight size={25}/></div></div>
      <section id="beneficios" className="cd-section cd-wrap"><div className="cd-section-head"><p className="cd-eyebrow">LA DIFERENCIA CHKDOR</p><h2>Orden para tu empresa.{' '}<br/><span>Facilidad para tu equipo.</span></h2><p>Del primer registro al cierre de la jornada, reúne lo que necesitas para entender la asistencia de tu personal.</p></div>
        <div className="cd-features">{functions.map(({icon:Icon,n,title,text})=><SpotlightCard key={n} className="cd-feature-card" theme="light" spotlightColor="#275F98" proximity={0} intensity={0.3} grain={0}><div className="cd-feature-top"><Icon size={28}/><span>{n}</span></div><h3>{title}</h3><p>{text}</p></SpotlightCard>)}</div>
      </section>
      <section id="demo" className="cd-demo-section"><div className="cd-wrap cd-demo-grid"><div><p className="cd-eyebrow">FAMILIAR PARA ELLOS. ÚTIL PARA TI.</p><h2>Una conversación.{' '}<br/><span>Una jornada más clara.</span></h2><p>Tu personal registra su entrada o salida por WhatsApp. La información se reúne en el panel para que puedas revisarla.</p><div className="cd-demo-note"><MessageCircle size={22}/><p>Prueba los botones de esta conversación.{' '}<br/><strong>Es una simulación, sin registros reales.</strong></p></div><a className="cd-text-link" href={href}>Conocer el panel<ArrowUpRight size={18}/></a></div>
        <div className="cd-product-demo"><div className="cd-chat"><div className="cd-chat-head"><div className="cd-chat-avatar"><Clock3 size={22}/></div><div><strong>CHKDor</strong><small>Demostración interactiva</small></div><MessageCircle size={20}/></div><div className="cd-chat-body"><span className="cd-today">EJEMPLO DE JORNADA</span><div className="cd-bubble cd-bot">Hola, Alex. Registra tu entrada o salida para continuar tu jornada.<small>08:00</small></div><div className="cd-bubble cd-user">{action}<small>{action === 'Entrada' ? '08:02' : '17:05'} <CheckCheck size={13}/></small></div><div className="cd-bubble cd-bot" aria-live="polite">{action === 'Entrada' ? 'Tu entrada quedó registrada a las 08:02. ¡Buen día, Alex!' : 'Tu salida quedó registrada a las 17:05. ¡Hasta pronto, Alex!'}<small>{action === 'Entrada' ? '08:02' : '17:05'}</small></div></div><div className="cd-chat-actions">{(['Entrada','Salida'] as const).map(a=><button key={a} aria-pressed={action===a} onClick={()=>setAction(a)}>{a}<ArrowUpRight size={15}/></button>)}</div></div><div className="cd-demo-caption"><span className="cd-dot"/> DATOS FICTICIOS · SOLO PARA EXPLORAR</div></div>
      </div></section>
      <section id="como-funciona" className="cd-section cd-wrap"><div className="cd-section-head"><p className="cd-eyebrow">DE LA CONFIGURACIÓN A LA JORNADA</p><h2>Empezar tiene{' '}<br/><span>su propio ritmo. Tres pasos.</span></h2></div><div className="cd-steps">{[{icon:Users,title:'Prepara tu equipo',text:'Configura tu empresa, registra colaboradores y asigna sus horarios.'},{icon:MessageCircle,title:'Conecta WhatsApp',text:'Configura el canal y comparte con tu personal cómo registrar su jornada.'},{icon:FileText,title:'Consulta y organiza',text:'Revisa entradas, salidas e incidencias en el panel de administración.'}].map(({icon:Icon,title,text},i)=><article key={title}><span className="cd-step-num">0{i+1}</span><Icon size={23}/><h3>{title}</h3><p>{text}</p></article>)}</div></section>
      <section id="para-tu-empresa" className="cd-section cd-wrap cd-operation">
        <div className="cd-section-head"><p className="cd-eyebrow">ASISTENCIA QUE SE ENTIENDE</p><h2>Un reloj checador por WhatsApp para tu operación.</h2><p>CHKDor ayuda a reunir los registros de asistencia en un mismo espacio. El personal utiliza WhatsApp para enviar sus movimientos y la administración consulta la información desde el panel web. Así, cada equipo puede organizar su jornada con un proceso conocido y una referencia común.</p></div>
        <div className="cd-operation-grid">
          <article><h3>Para administración y Recursos Humanos</h3><p>Consulta entradas y salidas, revisa los horarios asignados y localiza las incidencias que requieren seguimiento. Tener los registros organizados permite preparar la revisión de una jornada sin reunir conversaciones o capturas por separado. Si falta una salida, puedes identificar el registro pendiente y aclararlo con la persona correspondiente antes de interpretar el resultado.</p></article>
          <article><h3>Para personal en campo y distintas ubicaciones</h3><p>Cuando el equipo trabaja fuera de una oficina, una conversación de WhatsApp puede facilitar el registro de su entrada y salida. Cada colaborador debe estar dado de alta y conocer los mensajes que utiliza la empresa. Para este flujo no necesita instalar una aplicación adicional de CHKDor; sí necesita acceso a WhatsApp y conexión para enviar sus mensajes.</p></article>
          <article><h3>Para revisar horas e incidencias con contexto</h3><p>Los horarios y los registros ayudan a entender cómo se desarrolló la jornada. Revisa las horas laboradas y las incidencias antes de tomar decisiones administrativas. Un registro incompleto necesita aclaración: la ausencia de una checada, por sí sola, no demuestra que una persona haya faltado. CHKDor permite consultar la información para acompañar esa revisión.</p></article>
          <article><h3>Para comenzar con una empresa piloto</h3><p>Prepara la lista de colaboradores, sus horarios y la zona horaria de la operación. Configura el canal de WhatsApp, realiza una entrada y una salida de prueba y confirma el resultado en el panel. Explica al personal cómo registrar sus movimientos y a quién acudir si encuentra un problema. Después revisa los primeros días con la persona responsable de administrar la asistencia.</p></article>
        </div>
        <p className="cd-operation-close">Empieza con un proceso claro para tu equipo y ajusta la configuración a tu operación. El objetivo es dedicar menos esfuerzo a reunir datos y contar con más claridad para revisar cada jornada.</p>
      </section>
      <section id="preguntas" className="cd-faq cd-wrap"><div><p className="cd-eyebrow">TODO MÁS CLARO</p><h2>Buenas preguntas.{' '}<br/><span>Respuestas directas.</span></h2></div><div>{faqs.map(([q,a])=><details key={q}><summary>{q}<Plus size={19}/></summary><p>{a}</p></details>)}</div></section>
      <section className="cd-final"><div className="cd-wrap"><p className="cd-eyebrow">CADA REGISTRO CUENTA. CADA PERSONA TAMBIÉN.</p><h2>Haz espacio para{' '}<br/><em>lo que sigue.</em></h2><p>Empieza a organizar la asistencia de tu empresa con CHKDor.</p><a className="cd-button cd-button-light" href={href}>{cta}<ArrowUpRight size={20}/></a></div><span className="cd-final-clock" aria-hidden="true"><Clock3/></span></section>
    </main><footer className="cd-wrap cd-footer"><a className="cd-brand" href="#inicio">CHKDOR</a><p>Claridad en cada registro.</p><a href="/privacy/">Privacidad<ArrowUpRight size={14}/></a><small>© {new Date().getFullYear()} CHKDor</small></footer>
  </div>;
}
