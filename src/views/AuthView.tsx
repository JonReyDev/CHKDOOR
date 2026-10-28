import { useState } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";

export default function AuthView({ worker = false }: { worker?: boolean }) {
  const [mode, setMode] = useState<"login" | "signup">(!worker && new URLSearchParams(window.location.search).has("registro") ? "signup" : "login");
  const [adminName, setAdminName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (mode === "signup" && (!adminName.trim() || (!worker && !companyName.trim()))) {
      setError(worker ? "Escribe tu nombre." : "Escribe el nombre del administrador y el nombre de la empresa.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");

    const result = mode === "login"
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: adminName.trim(), company_name: companyName.trim(), requested_plan: worker ? null : new URLSearchParams(window.location.search).get("plan") } } });

    if (result.error) setError(result.error.message);
    else if (mode === "signup" && !result.data.session) {
      setMessage("Revisa tu correo para confirmar la cuenta. Después inicia sesión aquí.");
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10 flex items-center justify-center">
      <section className="w-full max-w-md rounded-3xl border border-gray-100 bg-white p-7 shadow-sm sm:p-9">
        <img src="/brand/chkdor-logo.png" alt="CHKDor · Tu jornada comienza aquí" className="mb-7 h-auto w-full rounded-xl object-contain" />
        <a href="/" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-800">← Volver a CHKDOOR</a>
        <h1 className="text-2xl font-bold text-gray-900">{mode === "login" ? "Inicia sesión" : "Crea tu cuenta"}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">{mode === "login" ? worker ? "Accede para revisar y responder sobre tu jornada." : "Accede a tus empresas y registros de asistencia." : worker ? "Crea tu cuenta personal. Tu administrador vinculará tu correo confirmado con tu perfil de empleado." : "Crea el acceso del administrador. Después confirmarás tu paquete y completarás los datos de tu empresa."}</p>
        {!hasSupabaseClientConfig && <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Configura la URL y la clave pública de Supabase en el archivo .env para habilitar el acceso.</div>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "signup" && <>
            <label className="block text-sm font-medium text-gray-700">{worker ? "Tu nombre" : "Nombre del administrador"}<input required maxLength={120} autoComplete="name" value={adminName} onChange={(event) => setAdminName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Tu nombre completo" /></label>
            {!worker && <label className="block text-sm font-medium text-gray-700">Nombre de la empresa<input required maxLength={120} autoComplete="organization" value={companyName} onChange={(event) => setCompanyName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Nombre de tu empresa" /></label>}
          </>}
          <label className="block text-sm font-medium text-gray-700">Correo electrónico<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="tu@empresa.com" /></label>
          <label className="block text-sm font-medium text-gray-700">Contraseña<input required minLength={8} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" placeholder="Mínimo 8 caracteres" /></label>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">{message}</p>}
          <button disabled={busy || !hasSupabaseClientConfig} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"><LogIn className="h-4 w-4" />{busy ? "Un momento…" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</button>
        </form>
        <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setMessage(""); }} className="mt-5 inline-flex w-full items-center justify-center gap-2 py-2 text-sm font-medium text-teal-700 hover:text-teal-800">
          <UserPlus className="h-4 w-4" />{mode === "login" ? "¿Primera vez? Crear cuenta" : "Ya tengo cuenta · Iniciar sesión"}
        </button>
        {!worker && <a href="/mi-jornada" className="mt-4 block text-center text-sm font-medium text-teal-700">Soy colaborador · Revisar mi jornada</a>}
        <p className="mt-5 text-center text-xs leading-5 text-gray-400">Los registros de asistencia se comparten solo con los miembros autorizados de cada empresa.</p>
      </section>
    </main>
  );
}
