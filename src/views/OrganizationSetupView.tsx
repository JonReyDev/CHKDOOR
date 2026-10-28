import { useState } from "react";
import { LogOut, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";

export type Organization = { id: string; name: string; time_zone: string };

export default function OrganizationSetupView({
  userId, initialCompanyName = "", onCreated, onSignOut,
}: { initialCompanyName?: string; userId: string; onCreated: (organization: Organization) => void; onSignOut: () => void }) {
  const [name, setName] = useState(initialCompanyName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { data, error: createError } = await supabase
      .from("organizations")
      .insert({ name: name.trim(), created_by: userId, time_zone: "America/Mexico_City" })
      .select("id,name,time_zone")
      .single();
    if (createError || !data) {
      setError(createError?.message ?? "No se pudo crear la empresa.");
      setBusy(false);
      return;
    }
    const { error: memberError } = await supabase.from("organization_members").insert({
      organization_id: data.id, user_id: userId, role: "owner",
    });
    if (memberError) {
      setError(`La empresa se creó, pero no se pudo registrar tu acceso: ${memberError.message}`);
      setBusy(false);
      return;
    }
    onCreated(data as Organization);
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10 flex items-center justify-center">
      <section className="w-full max-w-lg rounded-3xl border border-gray-100 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-6 flex items-center justify-between"><img src="/brand/chkdor-logo.png" alt="CHKDor" className="h-auto w-44 rounded-lg object-contain" /><button onClick={onSignOut} className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800"><LogOut className="h-4 w-4" />Cerrar sesión</button></div>
        <h1 className="text-2xl font-bold text-gray-900">Crea tu primera empresa</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">La empresa separa a sus empleados, checadas, horarios y reportes. Solo los miembros que agregues podrán consultar esa información.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-gray-700">Nombre de la empresa<input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Cafetería La Esquina" className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" /></label>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"><Plus className="h-4 w-4" />{busy ? "Creando…" : "Crear empresa"}</button>
        </form>
      </section>
    </main>
  );
}
