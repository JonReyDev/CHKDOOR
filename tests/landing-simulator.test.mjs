import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const landing = readFileSync(new URL('../src/views/LandingView.tsx', import.meta.url), 'utf8');
const pricing = readFileSync(new URL('../src/components/PricingSection.tsx', import.meta.url), 'utf8');
const heroClock = readFileSync(new URL('../src/components/HeroClockShowcase.tsx', import.meta.url), 'utf8');
const landingCss = readFileSync(new URL('../src/views/landing.css', import.meta.url), 'utf8');
const mainTsx = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const startup = readFileSync(new URL('../src/components/StartupExperience.tsx', import.meta.url), 'utf8');
const startupCss = readFileSync(new URL('../src/components/startup.css', import.meta.url), 'utf8');

test('landing corta: secciones de la imagen aprobada, en orden', () => {
  // Orden de render en LandingView (los componentes Demo* se definen antes).
  const order = [
    'id="inicio"',
    'id="beneficios"',
    '<DemoSection />',
    '<DemoRequestSection />',
    'Lo que CHKDor no hace',
    '<PricingSection',
    'id="preguntas"',
    'Haz espacio para',
  ];
  let last = -1;
  for (const text of order) {
    const index = landing.indexOf(text);
    assert.ok(index > last, `sección fuera de orden o ausente: ${text}`);
    last = index;
  }
  for (const nav of ['Funciones', 'Demo en vivo', 'Solicitar demo', 'Precios', 'Preguntas', 'Pedir demo']) {
    assert.match(landing, new RegExp(`>${nav}<`));
  }
  assert.match(landing, /Probar demo en vivo/);
  assert.match(landing, /Solicitar demo guiada/);
  assert.match(landing, /7 días gratis/);
  assert.match(landing, /Sin tarjeta ni cargos/);
  assert.match(pricing, /Empieza gratis 7 días/);
  assert.match(pricing, /Continúa solo si te sirve/);
});

test('landing corta: lo repetitivo quedó fuera', () => {
  assert.doesNotMatch(landing, /Cómo empieza tu empresa|cd-onboarding/);
  assert.doesNotMatch(landing, /Para administración y Recursos Humanos|cd-operation/);
  assert.doesNotMatch(landing, /NOM-037/);
  assert.doesNotMatch(landing, /Compartir por WhatsApp|Compartir en LinkedIn|Compartir en Facebook/);
  assert.doesNotMatch(pricing, /calculator|employeeCount|Total mensual estimado/);
  // Solo 4 preguntas frecuentes, las de la imagen.
  const faqs = landing.match(/\[\'¿/g) ?? [];
  assert.equal(faqs.length, 4);
  for (const q of ['¿Mi equipo necesita otra aplicación?', '¿Qué necesito para usar WhatsApp?', '¿Qué pasa al terminar la prueba de 7 días?', '¿Esta demostración registra asistencia real?']) {
    assert.ok(landing.includes(q), `falta FAQ: ${q}`);
  }
});

test('precio oficial $289 IVA incluido y demo por WhatsApp', () => {
  assert.match(pricing, /<span>\$<\/span>289 MXN \/ mes/);
  assert.match(pricing, /IVA incluido/);
  assert.match(pricing, /hasta 10 colaboradores/);
  assert.match(pricing, /\$29 MXN al mes por persona/);
  assert.doesNotMatch(landing + pricing, /\$249/);
  assert.match(landing, /https:\/\/wa\.me\/525540189739/);
  assert.match(landing, /Pedir demo por WhatsApp/);
});

test('formulario de demo abre WhatsApp con los datos, sin promesas falsas', () => {
  for (const field of ['Tu nombre', 'Nombre de tu empresa', 'Correo o WhatsApp', 'Colaboradores en tu equipo']) {
    assert.ok(landing.includes(field), `falta campo: ${field}`);
  }
  assert.match(landing, /wa\.me\/525540189739\?text=\$\{encodeURIComponent\(message\)\}/);
  assert.match(landing, /Nombre: \$\{form\.nombre\}/);
  assert.match(landing, /Empresa: \$\{form\.empresa\}/);
  assert.match(landing, /Colaboradores en mi equipo: \$\{form\.colaboradores\}/);
  assert.doesNotMatch(landing, /respuesta el mismo día/i);
});

test('landing sin ubicación ni GPS (sin ubi)', () => {
  assert.doesNotMatch(landing.toLowerCase(), /ubicaci|gps|geolocal/);
});

test('simulador cubre entrada, comida, regreso, MIS REGISTROS y salida', () => {
  for (const cmd of ['ENTRADA', 'COMIDA', 'REGRESO', 'MIS REGISTROS', 'SALIDA']) {
    assert.match(landing, new RegExp(`send: '${cmd}'`));
  }
  assert.match(landing, /María · Ventas|name: 'María'/);
  assert.match(landing, /Carlos/);
  assert.match(landing, /VISTA DEL JEFE/);
  assert.match(landing, /CSV, JSON y PDF/);
  assert.match(landing, /DATOS FICTICIOS/);
  // El aviso de simulación va una sola vez.
  assert.equal((landing.match(/NO GUARDA DATOS NI ENVÍA MENSAJES/g) ?? []).length, 1);
});

test('lenguaje legal honesto, sin prometer cumplimiento cerrado', () => {
  assert.match(landing, /Preparado para lo que piden las disposiciones/);
  assert.match(landing, /15 días siguientes/);
  assert.doesNotMatch(landing, /cumple la norma|100% conforme|garantiza el cumplimiento/i);
});

test('hero con reloj análogo vivo en la tarjeta azul', () => {
  assert.match(landing, /<HeroClockShowcase \/>/);
  // Análogo vivo con manecillas (ClockMark en modo live), hora CDMX cada segundo.
  assert.match(heroClock, /<ClockMark mode="live" now=\{now\} timeZone="America\/Mexico_City"/);
  assert.match(heroClock, /setInterval\(\(\) => setNow\(new Date\(\)\), 1000\)/);
  assert.match(heroClock, /timeZone: 'America\/Mexico_City'/);
  // Accesible: la hora va en el aria-label.
  assert.match(heroClock, /aria-label=\{`Reloj análogo en vivo\. Hora de Ciudad de México: \$\{time\}/);
  // La tarjeta conserva última checada, presentes, salidas y registro exportable.
  for (const text of ['CDMX · TIEMPO REAL', 'CANAL ACTIVO', 'Hora de operación', 'Última checada', 'María González · Ventas', 'ENTRADA', 'Confirmada', '18/20', 'Presentes hoy', 'Salidas pendientes', 'CSV · PDF', 'Registro exportable']) {
    assert.ok(heroClock.includes(text), `falta en la tarjeta del hero: ${text}`);
  }
  assert.doesNotMatch(heroClock.toLowerCase(), /ubicaci|gps|geolocal/);
});

test('botones del hero con fondo y texto visibles (sin negro sobre negro)', () => {
  // La regla vieja .hero-copy .hero-actions .button pinta fondo #090a0c con
  // 4 clases; las del hero corto deben llevar la misma especificidad
  // (incluir .hero-actions) y venir después para ganar.
  assert.match(landingCss, /\.hero-copy \.hero-actions \.hero-button-primary \{ background:#f6e917; color:#090a0c; \}/);
  assert.match(landingCss, /\.hero-copy \.hero-actions \.hero-button-primary:hover \{ background:#e4dc10; \}/);
  assert.match(landingCss, /\.hero-copy \.hero-actions \.hero-button-outline \{ background:#fff; color:#090a0c; border:1px solid #c9d4dc; \}/);
  assert.match(landingCss, /\.hero-copy \.hero-actions \.hero-button-outline:hover \{ background:#f5f7f6; \}/);
  assert.match(landingCss, /\.hero-button-primary:focus-visible/);
  assert.match(landingCss, /\.hero-button-outline:focus-visible/);
  // Sin la versión corta de 3 clases que perdía contra el fondo negro.
  assert.doesNotMatch(landingCss, /\.hero-copy \.hero-button-(primary|outline)[\s:{]/);
  // El resto de botones de la landing corta con fondo y texto definidos.
  assert.match(landingCss, /\.cd-sim-actions \.cd-sim-send \{ background:#f6e917;[^}]*color:#090a0c/);
  assert.match(landingCss, /\.cd-demo-ctas \.cd-button \{ background:#1c5482/);
  assert.match(landingCss, /\.cd-demo-form-foot \.cd-button \{ background:#1c5482/);
  assert.match(landingCss, /\.cd-plan-button \{[^}]*background:#f6e917; color:#090a0c/);
  assert.match(landingCss, /\.cd-plan-button-outline \{ background:#fff;[^}]*color:#1c5482/);
  assert.match(landingCss, /\.cd-final \.cd-button-light \{ background:#f6e917; color:#090a0c/);
});

test('preload de bienvenida sigue conectado y se ve una vez por sesión', () => {
  // main.tsx envuelve la app con StartupExperience (el preload con logo).
  assert.match(mainTsx, /import StartupExperience from '\.\/components\/StartupExperience';/);
  assert.match(mainTsx, /<StartupExperience><App \/><\/StartupExperience>/);
  // Clave v2: con la landing corta vuelve a verse una vez aunque la sesión
  // ya trajera la v1 marcada como vista; recargar no lo repite.
  assert.match(startup, /const SESSION_KEY = 'chkdor-startup-v2';/);
  assert.match(startup, /sessionStorage\.getItem\(SESSION_KEY\) !== 'seen'/);
  assert.match(startup, /sessionStorage\.setItem\(SESSION_KEY, 'seen'\)/);
  // Logo, botón para omitir y salida garantizada aunque la animación se trabe.
  assert.match(startup, /<BrandLogo inverse\/>/);
  assert.match(startup, /Omitir animación/);
  assert.match(startup, /window\.setTimeout\(finish, 3600\)/);
  // Sin movimiento si el usuario lo pide, y overlay por encima de la landing.
  assert.match(startup, /prefers-reduced-motion: reduce/);
  assert.match(startupCss, /\.startup-root\{position:fixed;inset:0;z-index:1000\}/);
});

test('acceso de inicio de sesión en la nav y registro claro', () => {
  // Iniciar sesión visible en la nav, junto a Pedir demo, a la ruta real
  // de login de la app (/login abre AuthView en modo login).
  assert.match(landing, /<a className="nav-login" href="\/login">Iniciar sesión<\/a>\s*<a className="button" href="#solicitar-demo">Pedir demo<\/a>/);
  // Crear cuenta sigue claro: precios y cierre llevan a registro
  // (/login?registro=1 abre AuthView en modo signup).
  assert.match(landing, /const href = '\/login\?registro=1';/);
  assert.match(landing, /<PricingSection href=\{href\} signedIn=\{false\} \/>/);
  assert.match(landing, /<a className="cd-button cd-button-light" href=\{href\}>\{cta\}/);
  assert.match(landing, /const cta = 'Comenzar con mi equipo';/);
  // En móvil la nav no se satura: se oculta el enlace duplicado a la demo
  // y el acceso a sesión permanece visible.
  assert.match(landing, /<a className="nav-demo-link" href="#solicitar-demo">Solicitar demo<\/a>/);
  assert.match(landingCss, /@media\(max-width:767px\)\{[\s\S]*?\.reference-landing \.links \.nav-demo-link \{ display:none; \}/);
  assert.doesNotMatch(landingCss, /\.nav-login \{ display:none/);
});
