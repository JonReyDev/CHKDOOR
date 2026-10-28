import RegistrationSummary from "@/components/RegistrationSummary";
import { useEffect, useState } from "react";
import { Building2, Save, MapPin } from "lucide-react";
import CompanyAudit from "@/views/CompanyAudit";
import WorkerAccountSettings from "@/views/WorkerAccountSettings";
import WhatsAppSetupView from "@/views/WhatsAppSetupView";
import { supabase } from "@/lib/supabase";

export default function CompanySettingsView({ organizationId, organizationName, onOrganizationUpdated }: { organizationId: string; organizationName: string; onOrganizationUpdated: (organization: { id: string; name: string; time_zone: string }) => void }) {
  const [companyName, setCompanyName] = useState(organizationName);
  const [timeZone, setTimeZone] = useState("America/Mexico_City");
  const [companySaving, setCompanySaving] = useState(false);
  const [companySaved, setCompanySaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setCompanyName(organizationName); }, [organizationName]);

  useEffect(() => {
    let cancelled = false;
    void supabase.from("organizations").select("name,time_zone").eq("id", organizationId).single().then(({ data, error: queryError }) => {
      if (cancelled) return;
      if (queryError) setError(queryError.message);
      else if (data) { setCompanyName(data.name); setTimeZone(data.time_zone); }
    });
    return () => { cancelled = true; };
  }, [organizationId]);

  async function saveCompany() {
    setCompanySaving(true); setCompanySaved(false); setError("");
    const { data, error: saveError } = await supabase.from("organizations").update({ name: companyName.trim(), time_zone: timeZone, updated_at: new Date().toISOString() }).eq("id", organizationId).select("id,name,time_zone").single();
    if (saveError) setError(saveError.message); else if (data) { onOrganizationUpdated(data); setCompanySaved(true); }
    setCompanySaving(false);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">Configuración</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500">Gestiona el nombre y la zona horaria de {organizationName}.</p>
      </header>

      <RegistrationSummary organizationId={organizationId} />
      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Building2 className="h-5 w-5" /></span><div><h2 className="font-semibold text-gray-900">Datos de la empresa</h2><p className="text-xs text-gray-500">Nombre y zona horaria de la operación</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-medium text-gray-600">Nombre de la empresa<input maxLength={120} value={companyName} onChange={(event) => { setCompanyName(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900" /></label><label className="block text-xs font-medium text-gray-600"><span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />Zona horaria</span><select value={timeZone} onChange={(event) => { setTimeZone(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900"><option value="America/Mexico_City">Ciudad de México</option><option value="America/Monterrey">Monterrey</option><option value="America/Tijuana">Tijuana</option><option value="America/Cancun">Cancún</option><option value="America/Merida">Mérida</option></select></label></div>
        <button type="button" onClick={() => void saveCompany()} disabled={companySaving || !companyName.trim()} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Save className="h-4 w-4" />{companySaving ? "Guardando…" : companySaved ? "Empresa guardada" : "Guardar empresa"}</button>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <CompanyAudit organizationId={organizationId} />
      <WorkerAccountSettings organizationId={organizationId} />
      <details className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <summary className="cursor-pointer font-semibold text-gray-900">Conexión con WhatsApp</summary>
        <div className="mt-5"><WhatsAppSetupView key={organizationId} organizationId={organizationId} /></div>
      </details>
    </div>
  );
}
