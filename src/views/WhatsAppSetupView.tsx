import WhatsAppDeliveryStatus from "@/components/WhatsAppDeliveryStatus";
import { supabase, getFunctionErrorMessage } from "@/lib/supabase";
import { parseAttendanceCommand } from "../../supabase/functions/_shared/attendance-command";
import { useState } from "react";
import {
  MessageCircle, Check, Copy, ExternalLink, Server, Smartphone,
  KeyRound, Webhook, Zap, AlertCircle, BookOpen, Play, RotateCcw, Send,
} from "lucide-react";

type SimulatedCheck = { id: number; message: string; type: "in" | "out" | "break_start" | "break_end" | "ignored"; breakPaid: boolean; at: Date };

export default function WhatsAppSetupView({ organizationId }: { organizationId: string }) {
  const [pin, setPin] = useState("");
  const [registering, setRegistering] = useState(false);
  const [registration, setRegistration] = useState<string | null>(null);
  async function registerNumber() {
    if (!/^\d{6}$/.test(pin)) return;
    setRegistering(true);
    setRegistration(null);
    try {
      const { data, error } = await supabase.functions.invoke("whatsapp-send-welcome", { body: { action: "register", organizationId, pin } });
      setRegistration(error ? await getFunctionErrorMessage(error) : `${data.message}${data.code ? ` Código ${data.code}${data.subcode ? ` / ${data.subcode}` : ""}.` : ""}`);
    } catch { setRegistration("No se pudo confirmar el registro. Revisa el estado en Meta antes de reintentar."); }
    finally { setPin(""); setRegistering(false); }
  }
  const [testing, setTesting] = useState(false);
  const [connection, setConnection] = useState<string | null>(null);
  async function diagnose() {
    setTesting(true);
    setConnection(null);
    try {
      const { data, error } = await supabase.functions.invoke("whatsapp-send-welcome", { body: { action: "diagnose", organizationId } });
      if (error) setConnection(await getFunctionErrorMessage(error));
      else setConnection(`${data.message}${data.code ? ` Código ${data.code}${data.subcode ? ` / ${data.subcode}` : ""}.` : ""}${data.phone ? ` Número: ${data.phone}.` : ""}`);
    } catch { setConnection("No se pudo comprobar la conexión."); }
    finally { setTesting(false); }
  }
  const [copied, setCopied] = useState<string | null>(null);
  const [message, setMessage] = useState("Llegué");
  const [checks, setChecks] = useState<SimulatedCheck[]>([]);
  const webhookUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-webhook`;
  const welcomeFunctionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-send-welcome`;

  function copy(text: string, id: string) {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  function simulateMessage() {
    if (!message.trim()) return;
    const parsed = parseAttendanceCommand(message);
    setChecks((current) => [{ id: Date.now(), message: message.trim(), type: parsed?.type ?? "ignored", breakPaid: parsed?.breakPaid ?? true, at: new Date() }, ...current]);
    setMessage("");
  }

  const metaSteps = [
    {
      icon: BookOpen,
      title: "Paso 1 — Crear app en Meta for Developers",
      desc: "Ve a developers.facebook.com y crea una nueva Business App. Selecciona WhatsApp como producto. Meta te dará un número de teléfono de prueba.",
      link: { label: "Meta for Developers", url: "https://developers.facebook.com/apps" },
    },
    {
      icon: KeyRound,
      title: "Paso 2 — Configurar el token de verificación",
      desc: "Genera un secreto aleatorio y guárdalo en Supabase > Edge Functions > Secrets como WHATSAPP_VERIFY_TOKEN; usa exactamente ese mismo valor en Meta. Si falta o no coincide, Meta no podrá verificar el callback.",
      action: { label: "Configurar secreto", value: "WHATSAPP_VERIFY_TOKEN", id: "secret-name", isSecretName: true },
    },
    {
      icon: Webhook,
      title: "Paso 3 — Registrar el webhook en Meta",
      desc: "En Meta for Developers, abre WhatsApp > Configuración > Webhooks. Pega la URL del callback y el mismo token de verificación; suscribe el campo messages. En Supabase > Edge Functions > Secrets agrega META_APP_SECRET (App Secret de Meta) para validar la firma de cada POST. Después suscribe la app al WABA para que Meta entregue eventos de sus números. Estos eventos confirman si los mensajes fueron enviados, entregados o fallaron.",
      action: { label: "Copiar URL del webhook", value: webhookUrl, id: "url" },
    },
    {
      icon: Smartphone,
      title: "Paso 4 — Probar con número de prueba",
      desc: "Meta incluye números de prueba. Agrega el número del empleado al sistema con el formato completo (código de país + número). Cuando el webhook esté verificado y la app suscrita al WABA, envía un mensaje al número de Meta y revisa que se registre la checada.",
    },
    {
      icon: Zap,
      title: "Paso 5 — Registrar el número de producción",
      desc: "En Meta Business Suite, completa la verificación del negocio y abre WhatsApp Manager > Números de teléfono para agregar el número. Debe poder recibir un SMS o una llamada para confirmar el código. Si el número ya está activo en WhatsApp o WhatsApp Business, primero tendrás que migrarlo o liberarlo. Al terminar, copia el Phone Number ID y configura WHATSAPP_PHONE_NUMBER_ID y un token de acceso de producción como secretos de Supabase; no los pegues en el código ni los compartas.",
      link: { label: "Documentación Meta", url: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" },
    },
    {
      icon: Send,
      title: "Paso 6 — Crear y enviar las plantillas a revisión",
      desc: "En WhatsApp Manager > Herramientas de la cuenta > Plantillas de mensajes, crea las plantillas en español de México (es_MX) y selecciona Utilidad si está disponible. Usa los nombres chkdoor_bienvenida y chkdoor_incidencia; para incidencia, el cuerpo puede ser: «Hola {{1}}, detectamos la incidencia {{2}} en tu asistencia. Horario programado: {{3}}.» Meta decide la categoría y la aprobación; el envío real funcionará hasta que aparezcan aprobadas.",
      action: {
        label: "Copiar plantilla de bienvenida",
        value: "Hola {{1}}, tu registro en CHKDor está listo. Puedes enviar un mensaje a este número para registrar tu asistencia.",
        id: "welcome-template",
      },
      link: { label: "Guía de plantillas de Meta", url: "https://developers.facebook.com/docs/whatsapp/message-templates/" },
    },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Integración WhatsApp</h1>
        <p className="text-sm text-gray-500 mt-1">Conecta Meta WhatsApp Business API para que los empleados chequen enviando un mensaje</p>
      </div>

      <WhatsAppDeliveryStatus organizationId={organizationId} />

      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="font-semibold text-gray-900">Comprobar conexión con Meta</h2>
        <p className="mt-1 text-sm text-gray-600">Consulta el número con las credenciales guardadas en el servidor, sin enviar mensajes.</p>
        <button type="button" disabled={testing} onClick={() => void diagnose()} className="mt-3 rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{testing ? "Comprobando…" : "Comprobar conexión"}</button>
        {connection && <p role="status" className="mt-3 text-sm text-gray-800">{connection}</p>}
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="font-semibold text-gray-900">Registrar el número en Cloud API</h2>
        <p className="mt-1 text-sm text-gray-600">Solo el propietario puede registrar el número configurado. Introduce su PIN de verificación en dos pasos de seis dígitos; si es el primer registro, elige uno y consérvalo de forma segura. Este PIN no es el código de SMS. Se envía a Meta para registrar el número y configurar su protección. No se guarda en CHKDor.</p>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void registerNumber(); }}>
          <input aria-label="PIN de registro de WhatsApp" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} placeholder="PIN de 6 dígitos" className="rounded-xl border border-gray-200 px-3 py-2" />
          <button type="submit" disabled={registering || pin.length !== 6} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{registering ? "Registrando…" : "Registrar número en Meta"}</button>
        </form>
        {registration && <p role="status" className="mt-3 text-sm text-gray-800">{registration}</p>}
      </section>

      <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div><h2 className="font-semibold text-amber-900">Simulador aislado</h2><p className="text-sm text-amber-800 mt-1 leading-relaxed">Los mensajes de este simulador no se envían ni se guardan en la base de datos. La recepción real depende de la configuración de Meta y sus credenciales.</p></div>
        </div>
      </div>

      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600"><Send className="h-5 w-5 text-white" /></div>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-gray-900">Bienvenida automática al dar de alta</h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">El administrador crea al empleado y la app manda su nombre y número a la función protegida; las credenciales de Meta nunca están en el navegador.</p>
            <div className="mt-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-600"><p><strong>Función de envío:</strong> <code className="break-all text-xs">{welcomeFunctionUrl}</code></p><p className="mt-2">Configura estos secretos en Supabase Functions: <code>WHATSAPP_ACCESS_TOKEN</code>, <code>WHATSAPP_PHONE_NUMBER_ID</code>, <code>WHATSAPP_WELCOME_TEMPLATE</code> (por defecto <code>chkdoor_bienvenida</code>), <code>WHATSAPP_INCIDENT_TEMPLATE</code> (por defecto <code>chkdoor_incidencia</code>) y <code>WHATSAPP_TEMPLATE_LANGUAGE</code> (por defecto <code>es_MX</code>).</p></div>
            <p className="mt-3 text-xs text-amber-800">Meta debe aprobar la plantilla de bienvenida con un parámetro de nombre en el cuerpo. Configura WHATSAPP_WELCOME_TEMPLATE_LANGUAGE si la plantilla usa otro idioma; por defecto se usa es_MX. Sin los secretos y la plantilla activa, el alta se guarda y la pantalla indica que la bienvenida está pendiente.</p>
            <p className="mt-2 text-xs text-gray-500">Los avisos de incidencias usan una plantilla aprobada con tres parámetros de cuerpo: nombre del empleado, tipo de incidencia y fecha/hora esperada. Su nombre e idioma se configuran con WHATSAPP_INCIDENT_TEMPLATE y WHATSAPP_TEMPLATE_LANGUAGE.</p>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0"><MessageCircle className="w-5 h-5 text-white" /></div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-gray-900">Simular mensaje del empleado</h2>
            <p className="text-sm text-gray-500 mt-1">Prueba entradas, salidas y pausas con el mismo intérprete del webhook, sin afectar registros reales.</p>
            <form className="mt-4 flex flex-col sm:flex-row gap-2" onSubmit={(event) => { event.preventDefault(); simulateMessage(); }}>
              <input aria-label="Mensaje de prueba" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ej. Llegué" className="flex-1 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-teal-500" />
              <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-700" type="submit"><Play className="w-4 h-4" />Probar</button>
              <button className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-600 hover:bg-gray-50" type="button" onClick={() => setChecks([])}><RotateCcw className="w-4 h-4" />Reiniciar</button>
            </form>
            {checks.length > 0 ? <ol className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-100 px-3">{checks.map((check) => <li key={check.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0"><span className="block truncate text-sm font-medium text-gray-800">“{check.message}”</span><span className="text-xs text-gray-400">{check.at.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}</span></span><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${check.type === "in" ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700"}`}>{{in:"Entrada",out:"Salida",break_start:check.breakPaid?"Pausa computable":"Pausa libre no computable",break_end:"Reanudación",ignored:"No reconocido · no se registra"}[check.type]}</span></li>)}</ol> : <p className="mt-4 rounded-xl bg-gray-50 px-3.5 py-3 text-xs text-gray-500">Aún no hay mensajes simulados. Prueba “ENTRADA”, “SALIDA”, “PAUSA” o “REANUDAR”. “PAUSA LIBRE” se usa únicamente si la persona puede salir y disponer libremente de ese tiempo. Un mensaje desconocido no registra movimientos.</p>}
          </div>
        </div>
      </section>

      {/* How it works */}
      <div className="bg-gradient-to-br from-teal-50 to-emerald-50 rounded-2xl border border-teal-100 p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Cómo funciona</h2>
            <p className="text-sm text-gray-600 mt-1 leading-relaxed">
              El empleado envía un mensaje de WhatsApp al número conectado. Meta reenvía el mensaje a tu webhook,
              que identifica al empleado por su número de teléfono y registra la entrada o salida automáticamente.
              La conexión real todavía requiere configurar y verificar la cuenta de WhatsApp Business.
            </p>
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center">
            <Server className="w-4 h-4 text-blue-600" />
          </div>
          <h2 className="font-semibold text-gray-900 text-sm">Configuración con Meta WhatsApp Cloud API</h2>
        </div>
        <div className="space-y-3">
          {metaSteps.map((step, i) => {
            const Icon = step.icon;
            return (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-teal-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-900 text-sm">{step.title}</h3>
                    <p className="text-sm text-gray-500 mt-1 leading-relaxed">{step.desc}</p>

                    {step.action && (
                      <div className="mt-3 flex items-center gap-2 bg-gray-50 rounded-xl px-3.5 py-2.5">
                        <code className="text-xs text-gray-700 flex-1 truncate font-mono">{step.action.value}</code>
                        <button
                          onClick={() => copy(step.action!.value, step.action!.id)}
                          className="text-teal-600 hover:text-teal-700 p-1 rounded-lg hover:bg-teal-50 transition-colors shrink-0"
                        >
                          {copied === step.action.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    )}

                    {step.link && (
                      <a
                        href={step.link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-600 hover:text-teal-700 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded-lg transition-colors mt-3"
                      >
                        {step.link.label}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Phone format reminder */}
      <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800">
            <strong>Importante:</strong> El teléfono del empleado en el sistema debe coincidir con el número que Meta reporta,
            incluyendo código de país (ej. 5215512345678 para México). Sin el código, el webhook no encontrará al empleado.
          </p>
        </div>
      </div>
    </div>
  );
}
