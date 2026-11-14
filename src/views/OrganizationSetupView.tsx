import BrandLogo from "@/components/BrandLogo";
import { useState } from "react";
import { LogOut, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PLANS } from "@/lib/plans";

export type Organization = { id: string; name: string; time_zone: string; archived_at?: string | null };
const input = "mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-gray-900 outline-none focus:ring-2 focus:ring-teal-500";

export default function OrganizationSetupView({ initialCompanyName = "", initialPlan = "", contactEmail = "", onCreated, onSignOut, onCancel }: {
  initialCompanyName?: string; initialPlan?: string; contactEmail?: string;
  onCreated: (organization: Organization) => void; onSignOut: () => void; onCancel?: () => void;
}) {
  const queryPlan = new URLSearchParams(window.location.search).get("plan");
  const [plan, setPlan] = useState((PLANS.find((item) => item.id === queryPlan) ?? PLANS.find((item) => item.id === initialPlan))?.id ?? "empresa");
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialCompanyName);
  const [count, setCount] = useState(1);
  const [email, setEmail] = useState(contactEmail);
  const [phone, setPhone] = useState("");
  const [taxId, setTaxId] = useState("");
  const [zone, setZone] = useState("America/Mexico_City");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = PLANS.find((item) => item.id === plan)!;
  const estimate = plan === "corporativo" ? "Cotización personalizada" : `${new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(count * (plan === "basico" ? 29 : 45))} MXN / mes`;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (plan === "basico" && count > 25) { setError("Básico admite hasta 25 colaboradores. Elige otro paquete para un equipo mayor."); return; }
    if (step < 2) { setStep(step + 1); return; }
    setBusy(true);
    try {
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
      <p className="mt-2 text-sm leading-6 text-gray-500">Elige tu paquete y completa tus datos. Nuestro equipo confirmará la contratación contigo.</p>
      <ol aria-label="Progreso del registro" className="my-7 grid grid-cols-3 gap-2">{["Paquete", "Empresa", "Confirmación"].map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={`rounded-xl px-2 py-3 text-center text-sm font-semibold ${index <= step ? "bg-teal-50 text-teal-800" : "bg-gray-50 text-gray-400"}`}>{index + 1}. {label}</li>)}</ol>
      <form onSubmit={submit} className="space-y-5">
        {step === 0 && <>
          <fieldset><legend className="mb-3 font-semibold text-gray-900">¿Qué paquete necesita tu equipo?</legend><div className="grid gap-3 sm:grid-cols-3">{PLANS.map((item) => <label key={item.id} className={`cursor-pointer rounded-2xl border p-4 ${plan === item.id ? "border-teal-600 bg-teal-50" : "border-gray-200"}`}><span className="flex items-center gap-2 font-semibold"><input type="radio" name="plan" value={item.id} checked={plan === item.id} onChange={() => setPlan(item.id)} />{item.name}</span><span className="mt-3 block text-xl font-bold">{item.price}</span><span className="block text-xs text-gray-500">{item.note}</span><ul className="mt-4 space-y-2 text-xs text-gray-600">{item.items.map((feature) => <li key={feature} className="flex gap-1"><Check className="h-4 w-4 shrink-0 text-teal-600" />{feature}</li>)}</ul></label>)}</div></fieldset>
          <label className="block text-sm font-medium">Cantidad de colaboradores<input className={input} type="number" min={1} max={plan === "basico" ? 25 : 100000} required value={count} onChange={(event) => setCount(Number(event.target.value))} /></label>
          <p className="rounded-xl bg-gray-50 p-4 text-sm">Estimado: <strong>{estimate}</strong><span className="mt-1 block text-xs text-gray-500">Al enviar, administración recibirá tu solicitud. Los datos SPEI estarán disponibles después de autorizarla. Corporativo requiere cotización.</span></p>
        </>}
        {step === 1 && <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium sm:col-span-2">Nombre comercial<input autoFocus required minLength={2} maxLength={120} autoComplete="organization" value={name} onChange={(event) => setName(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">Correo de contacto<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">Teléfono (opcional)<input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={input} /></label>
          <label className="block text-sm font-medium">RFC (opcional)<input maxLength={13} value={taxId} onChange={(event) => setTaxId(event.target.value.toUpperCase())} className={input} /></label>
          <label className="block text-sm font-medium">Zona horaria<select value={zone} onChange={(event) => setZone(event.target.value)} className={input}>{["America/Mexico_City", "America/Monterrey", "America/Tijuana", "America/Cancun", "America/Merida"].map((value) => <option key={value} value={value}>{value.split("/")[1].replace(/_/g, " ")}</option>)}</select></label>
        </div>}
        {step === 2 && <section className="space-y-4"><h2 className="font-semibold text-gray-900">Revisa tu solicitud</h2><dl className="grid gap-4 rounded-2xl bg-gray-50 p-5 text-sm sm:grid-cols-2">{[["Empresa", name], ["Paquete", selected.name], ["Colaboradores", count], ["Estimado mensual", estimate], ["Correo", email], ["Teléfono", phone || "Sin teléfono"], ["RFC", taxId || "Sin RFC"], ["Zona horaria", zone]].map(([label, value]) => <div key={label}><dt className="text-gray-500">{label}</dt><dd className="mt-1 break-words font-medium text-gray-900">{value}</dd></div>)}</dl><p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Crearemos tu espacio para configurar empleados y horarios. Tu solicitud llegará a administración para su autorización. Después verás los datos SPEI en Configuración; las funciones Empresa se activan al confirmar el pago.</p></section>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex justify-between gap-3 border-t border-gray-100 pt-5">{step > 0 ? <button type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }} className="rounded-xl border px-5 py-3 text-sm">Atrás</button> : <a href="/#como-funciona" className="py-3 text-sm text-gray-500">Conocer el servicio</a>}<button disabled={busy} className="rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Registrando…" : step === 2 ? "Enviar solicitud y configurar empresa" : "Continuar"}</button></div>
      </form>
    </section>
  </main>;
}
