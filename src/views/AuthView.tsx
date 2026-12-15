import BrandLogo from "@/components/BrandLogo";
import { useState } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";

export default function AuthView() {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(new URLSearchParams(window.location.search).has("registro") ? "signup" : "login");
  const [adminName, setAdminName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (mode === "signup" && (!adminName.trim() || !companyName.trim())) {
      setError("Escribe el nombre del administrador y el nombre de la empresa.");
      return;
    }
    if (mode === "signup" && !legalAccepted) {
      setError("Acepta los Términos del servicio y confirma que leíste el Aviso de privacidad para crear tu cuenta.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = mode === "forgot"
        ? await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
        : mode === "login"
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: adminName.trim(), company_name: companyName.trim(), requested_plan: new URLSearchParams(window.location.search).get("plan"), chk_dor_terms_version: "2026-12-15", chk_dor_privacy_version: "2026-12-15" } } });
      if (result.error) setError(result.error.message);
      else if (mode === "forgot") setMessage("Si el correo corresponde a una cuenta, recibirás un enlace para cambiar tu contraseña.");
      else if (mode === "signup" && "data" in result && "session" in result.data && !result.data.session) setMessage("Revisa tu correo para confirmar la cuenta. Después inicia sesión aquí.");
    } catch {
      setError("No se pudo conectar. Revisa tu conexión e intenta de nuevo.");
    } finally { setBusy(false); }
  }

  return (
    <main className="auth-shell min-h-screen">
      <aside className="auth-story" aria-label="CHKDor"><BrandLogo inverse /><div><p className="product-eyebrow">RELOJ CHECADOR + WHATSAPP</p><h2>Cada registro cuenta.<br/><em>Cada persona también.</em></h2><p>Un espacio para organizar la asistencia de tu equipo y hacer más clara cada jornada.</p></div><small>PRECISIÓN · ORGANIZACIÓN · CERCANÍA</small></aside>
      <section className="auth-form-card w-full max-w-md p-7 sm:p-9">
        <BrandLogo className="mb-7" />
        <a href="/" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-800">← Volver a CHKDor</a>
        <h1 className="text-2xl font-bold text-gray-900">{mode === "forgot" ? "Recupera tu acceso" : mode === "login" ? "Inicia sesión" : "Crea tu cuenta"}</h1>
          <p className="mt-2 text-sm leading-6 text-gray-500">{mode === "forgot" ? "Te enviaremos un enlace para establecer una nueva contraseña." : mode === "login" ? "Accede a tus empresas y registros de asistencia." : "Crea el acceso del administrador. Al registrar tu empresa tendrás 7 días gratis, sin tarjeta ni cargos. Al terminar, tú decides si continúas."}</p>
        {!hasSupabaseClientConfig && <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Configura la URL y la clave pública de Supabase en el archivo .env para habilitar el acceso.</div>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "signup" && <>
            <label className="block text-sm font-medium text-gray-700">Nombre del administrador<input required maxLength={120} autoComplete="name" value={adminName} onChange={(event) => setAdminName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Tu nombre completo" /></label>
            <label className="block text-sm font-medium text-gray-700">Nombre de la empresa<input required maxLength={120} autoComplete="organization" value={companyName} onChange={(event) => setCompanyName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Nombre de tu empresa" /></label>
            <p className="rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-900">CHKDor, operado por Jony Reyes, usa tus datos de cuenta para administrar el acceso, prestar soporte y gestionar la suscripción. Domicilio: Av. Acuitlapilco, Mz. 1, Lt. 7, Col. Unión Antorchista, Chimalhuacán, Estado de México, C.P. 56335. Solicitudes de privacidad: jreyesdev11@gmail.com. Consulta el <a className="font-semibold underline" href="/privacy/" target="_blank" rel="noreferrer">aviso integral</a>.</p>
          </>}
          <label className="block text-sm font-medium text-gray-700">Correo electrónico<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="tu@empresa.com" /></label>
          {mode !== "forgot" && <label className="block text-sm font-medium text-gray-700">Contraseña<input required minLength={8} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Mínimo 8 caracteres" /></label>}
          {mode === "signup" && <label className="flex items-start gap-2.5 text-sm leading-5 text-gray-600"><input required type="checkbox" checked={legalAccepted} onChange={(event) => setLegalAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500" /><span>Acepto los <a className="font-medium text-teal-700 underline" href="/terms/" target="_blank" rel="noreferrer">Términos del servicio</a> y confirmo que leí el <a className="font-medium text-teal-700 underline" href="/privacy/" target="_blank" rel="noreferrer">Aviso de privacidad</a>.</span></label>}
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">{message}</p>}
          <button disabled={busy || !hasSupabaseClientConfig} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"><LogIn className="h-4 w-4" />{busy ? "Un momento…" : mode === "forgot" ? "Enviar enlace" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</button>
        </form>
        {mode === "login" && <button type="button" onClick={() => { setMode("forgot"); setError(""); setMessage(""); }} className="mt-4 w-full text-sm text-teal-700">Olvidé mi contraseña</button>}
        <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setMessage(""); }} className="mt-5 inline-flex w-full items-center justify-center gap-2 py-2 text-sm font-medium text-teal-700 hover:text-teal-800">
          <UserPlus className="h-4 w-4" />{mode === "login" ? "¿Primera vez? Crear cuenta" : "Ya tengo cuenta · Iniciar sesión"}
        </button>
        <p className="mt-5 text-center text-xs leading-5 text-gray-400">Los registros de asistencia se comparten solo con los miembros autorizados de cada empresa.</p>
        <p className="mt-3 text-center text-xs"><a className="text-teal-700 underline" href="/terms/">Términos</a> · <a className="text-teal-700 underline" href="/data-processing/">Tratamiento de datos para empresas</a> · <a className="text-teal-700 underline" href="/privacy/">Privacidad</a></p>
      </section>
    </main>
  );
}
