import BrandLogo from "@/components/BrandLogo";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { monthlyPrice } from "@/lib/plans";

export type Organization = { id: string; name: string; time_zone: string; archived_at?: string | null };
const input = "mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-gray-900 outline-none focus:ring-2 focus:ring-teal-500";
const zoneLabels: Record<string, string> = {
  "America/Mexico_City": "Ciudad de México",
  "America/Monterrey": "Monterrey",
  "America/Tijuana": "Tijuana",
  "America/Cancun": "Cancún",
  "America/Merida": "Mérida",
};

export default function OrganizationSetupView({ initialCompanyName = "", contactEmail = "", onCreated, onSignOut, onCancel }: {
  initialCompanyName?: string; initialPlan?: string; contactEmail?: string;
  onCreated: (organization: Organization) => void; onSignOut: () => void; onCancel?: () => void;
}) {
  const plan = "empresa";
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialCompanyName);
  const [count, setCount] = useState(() => {
    const requested = Number(new URLSearchParams(window.location.search).get("colaboradores"));
    return Number.isInteger(requested) && requested >= 1 && requested <= 100000 ? requested : 1;
  });
  const [email, setEmail] = useState(contactEmail);
  const [phone, setPhone] = useState("");
  const [taxId, setTaxId] = useState("");
  const [dataTermsAccepted, setDataTermsAccepted] = useState(false);
  const [zone, setZone] = useState("America/Mexico_City");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const estimate = `${new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(monthlyPrice(count))} MXN / mes (IVA incluido)`;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!Number.isInteger(count) || count < 1 || count > 100000) { setError("Indica entre 1 y 100,000 colaboradores."); return; }
    if (step === 2 && !dataTermsAccepted) { setError("Confirma que leíste y aceptas el acuerdo de tratamiento de datos para registrar la empresa."); return; }
    if (step < 2) { setStep(step + 1); return; }
    setBusy(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) throw new Error("Inicia sesión de nuevo para registrar la aceptación del acuerdo.");
      const { error: acceptanceError } = await supabase.from("legal_acceptances").insert({
        user_id: authData.user.id, document_type: "data_processing", document_version: "2026-12-15",
      });
      if (acceptanceError) throw new Error(`No se pudo guardar la aceptación del acuerdo de datos. ${acceptanceError.message}`);
      const { data, error: createError } = await supabase.rpc("register_organization", {
        p_name: name.trim(), p_time_zone: zone, p_plan: plan, p_employee_count: count,
        p_tax_id: taxId.trim(), p_contact_email: email.trim(), p_contact_phone: phone.trim(),
      });
      if (createError) throw createError;
      const company = Array.isArray(data) ? data[0] : data;
      if (!company?.id) throw new Error("No se pudo confirmar el registro. Revisa tus empresas antes de reintentar.");
      onCreated(company as Organization);
    } catch (cause) { setError(cause instanceof Error ? cause.message : (cause as { message?: string }).message ?? "No se pudo registrar la empresa. Intenta de nuevo."); }
    finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-gray-50 px-4 py-10 flex items-center justify-center">
    <section className="w-full max-w-3xl rounded-3xl border border-gray-100 bg-white p-6 shadow-sm sm:p-9">
      <div className="mb-7 flex items-center justify-between gap-4"><BrandLogo /><button disabled={busy} onClick={onCancel ?? onSignOut} className="inline-flex items-center gap-2 text-sm text-gray-500"><LogOut className="h-4 w-4" />{onCancel ? "Volver al panel" : "Cerrar sesión"}</button></div>
      <h1 className="text-2xl font-bold text-gray-900">Registra tu empresa</h1>
      <p className="mt-2 text-sm leading-6 text-gray-500">Al registrar tu empresa empieza una prueba gratis de 7 días con todas las funciones. No pedimos tarjeta ni hacemos cargos durante la prueba; al terminar decides si continúas.</p>
      <ol aria-label="Progreso del registro" className="my-7 grid grid-cols-3 gap-2">{["Paquete", "Empresa", "Confirmación"].map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={`rounded-xl px-2 py-3 text-center text-sm font-semibold ${index <= step ? "bg-teal-50 text-teal-800" : "bg-gray-50 text-gray-400"}`}>{index + 1}. {label}</li>)}</ol>
      <form onSubmit={submit} className="space-y-5">
        {step === 0 && <>
          <fieldset><legend className="mb-3 font-semibold text-gray-900">Tu plan CHKDor</legend><div className="rounded-2xl border border-teal-200 bg-teal-50 p-4"><span className="flex items-center gap-2 font-semibold"><input type="radio" name="plan" value="empresa" checked readOnly />CHKDor · todas las funciones</span><span className="mt-2 block text-sm text-gray-600">$249 MXN al mes con IVA incluido hasta 10 colaboradores. Desde el colaborador 11, cada adicional cuesta $29 MXN al mes, IVA incluido.</span></div></fieldset>
          <label className="block text-sm font-medium">Cantidad de colaboradores<input className={input} type="number" min={1} max={100000} required value={count} onChange={(event) => setCount(Number(event.target.value))} /></label>
          <p className="rounded-xl bg-gray-50 p-4 text-sm">Después de la prueba: <strong>{estimate}</strong><span className="mt-1 block text-xs text-gray-500">Solo se inicia una suscripción mensual si el propietario elige continuar y la autoriza en Mercado Pago.</span></p>
        </>}
        {step === 1 && <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium sm:col-span-2">Nombre comercial<input autoFocus required minLength={2} maxLength={120} autoComplete="organization" value={name} onChange={(event) => setName(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">Correo de contacto<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">Teléfono (opcional)<input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">RFC (opcional)<input maxLength={13} value={taxId} onChange={(event) => setTaxId(event.target.value.toUpperCase())} className={input} /></label>
          <label className="block text-sm font-medium">Zona horaria<select value={zone} onChange={(event) => setZone(event.target.value)} className={input}>{[
            ["America/Mexico_City", "Ciudad de México"],
            ["America/Monterrey", "Monterrey"],
            ["America/Tijuana", "Tijuana"],
            ["America/Cancun", "Cancún"],
            ["America/Merida", "Mérida"],
          ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>}
        {step === 2 && <div className="space-y-4 rounded-2xl border border-gray-200 bg-gray-50 p-5">
          <h2 className="font-semibold text-gray-900">Confirma el registro de tu empresa</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-gray-500">Empresa</dt><dd className="font-medium text-gray-900">{name || "—"}</dd></div>
            <div><dt className="text-gray-500">Correo de contacto</dt><dd className="font-medium text-gray-900">{email || "—"}</dd></div>
            <div><dt className="text-gray-500">Colaboradores</dt><dd className="font-medium text-gray-900">{count}</dd></div>
            <div><dt className="text-gray-500">Zona horaria</dt><dd className="font-medium text-gray-900">{zoneLabels[zone] ?? zone}</dd></div>
            <div className="sm:col-span-2"><dt className="text-gray-500">Prueba gratis</dt><dd className="font-medium text-gray-900">7 días, sin tarjeta ni cargos</dd><dt className="mt-2 text-gray-500">Precio después de la prueba</dt><dd className="font-medium text-gray-900">{estimate}, si eliges continuar</dd></div>
          </dl>
          <label className="flex items-start gap-3 text-sm leading-6 text-gray-700">
            <input type="checkbox" checked={dataTermsAccepted} onChange={(event) => setDataTermsAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-teal-600" />
            <span>Leí y acepto el <a href="/data-processing/" target="_blank" rel="noreferrer" className="font-semibold text-teal-700 underline">Acuerdo de tratamiento de datos</a> para registrar y administrar esta empresa.</span>
          </label>
        </div>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex justify-between gap-3 border-t border-gray-100 pt-5">{step > 0 ? <button type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }} className="rounded-xl border px-5 py-3 text-sm">Atrás</button> : <a href="/#como-funciona" className="py-3 text-sm text-gray-500">Conocer el servicio</a>}<button disabled={busy} className="rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Registrando…" : step === 2 ? "Iniciar prueba gratis" : "Continuar"}</button></div>
      </form>
    </section>
  </main>;
}
