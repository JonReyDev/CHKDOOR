import PremiumGate from "@/components/PremiumGate";
import BillingPanel from "@/components/BillingPanel";
import RegistrationSummary from "@/components/RegistrationSummary";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, Save, MapPin, Plus, Trash2 } from "lucide-react";
import CompanyAudit from "@/views/CompanyAudit";
import CompanyWhatsAppCode from "@/components/CompanyWhatsAppCode";
import WhatsAppDeliveryStatus from "@/components/WhatsAppDeliveryStatus";
import { supabase } from "@/lib/supabase";

type WorkCenter = { id: string; organization_id: string; name: string; address: string; active: boolean };

export default function CompanySettingsView({ organizationId, organizationName, onOrganizationUpdated, archived, onLifecycleChanged }: { archived: boolean; onLifecycleChanged: (action: "archive" | "restore" | "delete") => void; organizationId: string; organizationName: string; onOrganizationUpdated: (organization: { id: string; name: string; time_zone: string }) => void }) {
  const [companyName, setCompanyName] = useState(organizationName);
  const [timeZone, setTimeZone] = useState("America/Mexico_City");
  const [legalName, setLegalName] = useState("");
  const [rfc, setRfc] = useState("");
  const [imssEmployerRegistration, setImssEmployerRegistration] = useState("");
  const [workCenters, setWorkCenters] = useState<WorkCenter[]>([]);
  const [holidays, setHolidays] = useState<{ id: string; holiday_date: string; name: string }[]>([]);
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [holidayBusy, setHolidayBusy] = useState(false);
  const [newCenterName, setNewCenterName] = useState("");
  const [newCenterAddress, setNewCenterAddress] = useState("");
  const [centerSaving, setCenterSaving] = useState(false);
  const [companySaving, setCompanySaving] = useState(false);
  const [companySaved, setCompanySaved] = useState(false);
  const [owner, setOwner] = useState(false);
  const [lifecycleAction, setLifecycleAction] = useState<"archive" | "restore" | "delete" | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setCompanyName(organizationName); }, [organizationName]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase.from("organizations").select("name,time_zone,created_by,legal_name,rfc,imss_employer_registration").eq("id", organizationId).single(),
      supabase.from("work_centers").select("id,organization_id,name,address,active").eq("organization_id", organizationId).order("name"),
      supabase.from("organization_holidays").select("id,holiday_date,name").eq("organization_id", organizationId).order("holiday_date"),
    ]).then(async ([company, centers, holidayRows]) => {
      if (cancelled) return;
      if (company.error) setError(company.error.message);
      else if (company.data) {
        setCompanyName(company.data.name);
        setTimeZone(company.data.time_zone);
        setLegalName(company.data.legal_name ?? "");
        setRfc(company.data.rfc ?? "");
        setImssEmployerRegistration(company.data.imss_employer_registration ?? "");
        const { data: auth } = await supabase.auth.getUser();
        if (!cancelled) setOwner(auth.user?.id === company.data.created_by);
      }
      if (centers.error) setError(centers.error.message);
      else setWorkCenters(centers.data ?? []);
      if (holidayRows.error) setError(holidayRows.error.message);
      else setHolidays(holidayRows.data ?? []);
    }).catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo cargar la configuración."); });
    return () => { cancelled = true; };
  }, [organizationId]);

  async function manageCompany() {
    if (!lifecycleAction || confirmation !== organizationName) return;
    setLifecycleBusy(true); setError("");
    try {
      const { error: actionError } = await supabase.rpc("manage_organization", { p_id: organizationId, p_action: lifecycleAction, p_name: confirmation });
      if (actionError) throw actionError;
      onLifecycleChanged(lifecycleAction);
    } catch (cause) { setError(cause instanceof Error ? cause.message : (cause as { message?: string }).message ?? "No se pudo completar la acción."); }
    finally { setLifecycleBusy(false); }
  }

  async function saveCompany() {
    setCompanySaving(true); setCompanySaved(false); setError("");
    const { data, error: saveError } = await supabase.from("organizations").update({
      name: companyName.trim(), time_zone: timeZone, legal_name: legalName.trim(),
      rfc: rfc.trim().toUpperCase(), imss_employer_registration: imssEmployerRegistration.trim(),
      updated_at: new Date().toISOString(),
    }).eq("id", organizationId).select("id,name,time_zone").single();
    if (saveError) setError(saveError.message); else if (data) { onOrganizationUpdated(data); setCompanySaved(true); }
    setCompanySaving(false);
  }

  async function saveWorkCenter(center: Pick<WorkCenter, "id" | "name" | "address"> | null) {
    const name = (center?.name ?? newCenterName).trim();
    const address = (center?.address ?? newCenterAddress).trim();
    if (!name || !address) { setError("Indica el nombre y domicilio completo del centro de trabajo."); return; }
    setCenterSaving(true); setError("");
    const result = center
      ? await supabase.from("work_centers").update({ name, address, updated_at: new Date().toISOString() }).eq("id", center.id).eq("organization_id", organizationId).select("id,organization_id,name,address,active").single()
      : await supabase.from("work_centers").insert({ organization_id: organizationId, name, address }).select("id,organization_id,name,address,active").single();
    if (result.error) setError(result.error.code === "23505" ? "Ya existe un centro con ese nombre en esta empresa." : result.error.message);
    else if (result.data) {
      setWorkCenters((current) => [...current.filter((item) => item.id !== result.data.id), result.data].sort((a, b) => a.name.localeCompare(b.name, "es-MX")));
      setNewCenterName(""); setNewCenterAddress("");
    }
    setCenterSaving(false);
  }

  async function addHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!holidayDate || holidayName.trim().length < 2) { setError("Escribe el nombre del día festivo y selecciona su fecha."); return; }
    setHolidayBusy(true); setError("");
    const { data, error: saveError } = await supabase.from("organization_holidays")
      .insert({ organization_id: organizationId, holiday_date: holidayDate, name: holidayName.trim() })
      .select("id,holiday_date,name").single();
    if (saveError) setError(saveError.message);
    else if (data) { setHolidays((current) => [...current, data].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))); setHolidayDate(""); setHolidayName(""); }
    setHolidayBusy(false);
  }

  async function removeHoliday(id: string) {
    setHolidayBusy(true); setError("");
    const { error: removeError } = await supabase.from("organization_holidays").delete().eq("organization_id", organizationId).eq("id", id);
    if (removeError) setError(removeError.message);
    else setHolidays((current) => current.filter((holiday) => holiday.id !== id));
    setHolidayBusy(false);
  }


  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">Configuración</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-500">Gestiona los datos de la empresa y sus centros de trabajo para generar registros de asistencia por ubicación.</p>
      </header>

      <RegistrationSummary organizationId={organizationId} />
      <BillingPanel organizationId={organizationId} owner={owner} />
      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Building2 className="h-5 w-5" /></span><div><h2 className="font-semibold text-gray-900">Datos del patrón</h2><p className="text-xs text-gray-500">Se incluirán en el encabezado del registro de asistencia</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-medium text-gray-600">Nombre comercial<input maxLength={120} value={companyName} onChange={(event) => { setCompanyName(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900" /></label>
          <label className="block text-xs font-medium text-gray-600">Razón social<input maxLength={180} value={legalName} onChange={(event) => { setLegalName(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900" /></label>
          <label className="block text-xs font-medium text-gray-600">RFC del patrón<input maxLength={13} autoCapitalize="characters" value={rfc} onChange={(event) => { setRfc(event.target.value.toUpperCase()); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900" /></label>
          <label className="block text-xs font-medium text-gray-600">Registro patronal ante el IMSS<input maxLength={30} value={imssEmployerRegistration} onChange={(event) => { setImssEmployerRegistration(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900" /></label>
          <label className="block text-xs font-medium text-gray-600"><span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />Zona horaria</span><select value={timeZone} onChange={(event) => { setTimeZone(event.target.value); setCompanySaved(false); }} className="mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900"><option value="America/Mexico_City">Ciudad de México</option><option value="America/Monterrey">Monterrey</option><option value="America/Tijuana">Tijuana</option><option value="America/Cancun">Cancún</option><option value="America/Merida">Mérida</option></select></label>
        </div>
        <button type="button" onClick={() => void saveCompany()} disabled={companySaving || !companyName.trim()} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Save className="h-4 w-4" />{companySaving ? "Guardando…" : companySaved ? "Empresa guardada" : "Guardar empresa"}</button>
      </section>

      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700"><MapPin className="h-5 w-5" /></span><div><h2 className="font-semibold text-gray-900">Centros de trabajo</h2><p className="text-xs text-gray-500">Cada registro exportado corresponde a un solo centro.</p></div></div>
        <div className="space-y-4">
          {workCenters.map((center) => <CenterEditor key={center.id} center={center} saving={centerSaving} onSave={(updated) => void saveWorkCenter(updated)} />)}
          <div className="rounded-xl border border-dashed border-gray-300 p-4">
            <h3 className="text-sm font-semibold text-gray-800">Agregar centro</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-gray-600">Nombre del centro<input maxLength={120} value={newCenterName} onChange={(event) => setNewCenterName(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
              <label className="text-xs font-medium text-gray-600 sm:col-span-2">Domicilio completo<textarea maxLength={500} rows={2} value={newCenterAddress} onChange={(event) => setNewCenterAddress(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
            </div>
            <button type="button" onClick={() => void saveWorkCenter(null)} disabled={centerSaving || !newCenterName.trim() || !newCenterAddress.trim()} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus className="h-4 w-4" />Agregar centro de trabajo</button>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {owner && <section className="rounded-2xl border border-red-100 bg-white p-5 sm:p-6">
        <h2 className="font-semibold text-gray-900">Administrar empresa{archived ? " · Archivada" : ""}</h2>
        <p className="mt-2 text-sm text-gray-600">Archivar oculta la empresa de la vista Todas las empresas y conserva sus datos. Puedes seleccionarla para consultar su historial o restaurarla. Solo se pueden eliminar empresas sin empleados ni historial de actividad.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button disabled={lifecycleBusy} onClick={() => { setLifecycleAction(archived ? "restore" : "archive"); setConfirmation(""); }} className="rounded-xl border px-4 py-2 text-sm">{archived ? "Restaurar empresa" : "Archivar empresa"}</button>
          <button disabled={lifecycleBusy} onClick={() => { setLifecycleAction("delete"); setConfirmation(""); }} className="rounded-xl border border-red-200 px-4 py-2 text-sm text-red-700">Eliminar empresa</button>
        </div>
        {lifecycleAction && <div className="mt-4 rounded-xl bg-gray-50 p-4">
          <p className="text-sm">{lifecycleAction === "delete" ? "La eliminación es permanente. " : ""}Para confirmar, escribe el nombre exacto: <strong>{organizationName}</strong></p>
          <input aria-label="Nombre de empresa para confirmar" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={lifecycleBusy} className="mt-3 w-full rounded-xl border p-3" />
          <div className="mt-3 flex gap-3"><button disabled={lifecycleBusy || confirmation !== organizationName} onClick={() => void manageCompany()} className="rounded-xl bg-red-700 px-4 py-2 text-sm text-white disabled:opacity-50">{lifecycleBusy ? "Procesando…" : lifecycleAction === "delete" ? "Confirmar eliminación" : lifecycleAction === "archive" ? "Confirmar archivo" : "Confirmar restauración"}</button><button disabled={lifecycleBusy} onClick={() => setLifecycleAction(null)} className="px-3 text-sm">Cancelar</button></div>
        </div>}
      </section>}
      <PremiumGate organizationId={organizationId} onConfigure={() => window.scrollTo({ top: 0, behavior: "smooth" })}><CompanyAudit organizationId={organizationId} /></PremiumGate>
      <section className="space-y-5">
        <CompanyWhatsAppCode organizationId={organizationId} />
        <WhatsAppDeliveryStatus organizationId={organizationId} />
      </section>
      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold text-gray-900">Días festivos</h2>
        <p className="mt-1 text-sm text-gray-500">Días festivos de la empresa, para no marcar falta en esas fechas.</p>
        <form onSubmit={(event) => void addHoliday(event)} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-52 flex-1 text-sm font-medium text-gray-700">Nombre del día festivo
            <input required minLength={2} maxLength={120} value={holidayName} onChange={(event) => setHolidayName(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" placeholder="Ej. Día de la Independencia" />
          </label>
          <label className="text-sm font-medium text-gray-700">Fecha
            <input required type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} className="mt-1 block rounded-xl border border-gray-200 px-3 py-2.5" />
          </label>
          <button type="submit" disabled={holidayBusy} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus className="h-4 w-4" />{holidayBusy ? "Agregando…" : "Agregar día festivo"}</button>
        </form>
        <div className="mt-4">
          {holidays.map((holiday) => (
            <article key={holiday.id} className="flex items-center justify-between gap-4 border-b border-gray-100 py-3 last:border-0">
              <div><h3 className="font-semibold text-gray-900">{holiday.name}</h3><p className="mt-1 text-sm text-gray-500">{holiday.holiday_date}</p></div>
              <button type="button" disabled={holidayBusy} onClick={() => void removeHoliday(holiday.id)} aria-label={`Eliminar ${holiday.name}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
            </article>
          ))}
          {!holidays.length && <p className="py-4 text-sm text-gray-500">Sin días festivos capturados.</p>}
        </div>
      </section>
    </div>
  );
}

function CenterEditor({ center, saving, onSave }: {
  center: WorkCenter;
  saving: boolean;
  onSave: (center: Pick<WorkCenter, "id" | "name" | "address">) => void;
}) {
  const [name, setName] = useState(center.name);
  const [address, setAddress] = useState(center.address);

  useEffect(() => { setName(center.name); setAddress(center.address); }, [center]);

  return <div className="rounded-xl border border-gray-200 p-4">
    <h3 className="text-sm font-semibold text-gray-800">{center.name}</h3>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-medium text-gray-600">Nombre del centro<input maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
      <label className="text-xs font-medium text-gray-600 sm:col-span-2">Domicilio completo<textarea maxLength={500} rows={2} value={address} onChange={(event) => setAddress(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
    </div>
    <button type="button" onClick={() => onSave({ id: center.id, name, address })} disabled={saving || !name.trim() || !address.trim() || (name === center.name && address === center.address)} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium disabled:opacity-50"><Save className="h-4 w-4" />Guardar cambios</button>
  </div>;
}
