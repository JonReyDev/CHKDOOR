import { useCallback, useEffect, useState } from 'react';
import { supabase, type ClockEntry, type WorkerRecordRequest } from '@/lib/supabase';
import { allRows } from '@/lib/query';

type Org = { id: string; name: string; time_zone: string };
const movementLabels: Record<ClockEntry['type'], string> = {
  in: 'Entrada', out: 'Salida', break_start: 'Inicio de pausa', break_end: 'Fin de pausa',
};

// Solicitudes de aclaración/corrección de la persona trabajadora (DOF
// 16/12/2026, Disposición Sexta). Aprobar una corrección anexa un registro
// nuevo que sustituye o anula al original; el original nunca se borra.
export default function WorkerRecordRequestsPanel(
  { organizations, selectedCompany }: { organizations: Org[]; selectedCompany: string },
) {
  const [requests, setRequests] = useState<WorkerRecordRequest[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [originals, setOriginals] = useState<Record<string, ClockEntry>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const ids = organizations
        .filter((o) => selectedCompany === 'all' || o.id === selectedCompany)
        .map((o) => o.id);
      if (!ids.length) { setRequests([]); return; }
      const rows = await allRows<WorkerRecordRequest>((a, b) => {
        let query = supabase.from('worker_record_requests').select('*')
          .order('created_at', { ascending: false }).order('id');
        query = selectedCompany === 'all'
          ? query.in('organization_id', ids)
          : query.eq('organization_id', selectedCompany);
        return query.range(a, b);
      });
      const visible = [
        ...rows.filter((r) => r.status === 'pending'),
        ...rows.filter((r) => r.status !== 'pending').slice(0, 20),
      ];
      setRequests(visible);
      const employeeIds = [...new Set(visible.map((r) => r.employee_id))];
      const entryIds = [...new Set(visible.map((r) => r.clock_entry_id))];
      if (employeeIds.length) {
        const { data, error: nameError } = await supabase.from('employees')
          .select('id,name').in('id', employeeIds);
        if (nameError) throw new Error(nameError.message);
        setNames(Object.fromEntries((data ?? []).map((e) => [e.id, e.name])));
      }
      if (entryIds.length) {
        const { data, error: entryError } = await supabase.from('clock_entries')
          .select('*').in('id', entryIds);
        if (entryError) throw new Error(entryError.message);
        setOriginals(Object.fromEntries((data ?? []).map((e) => [e.id, e as ClockEntry])));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las solicitudes.');
    } finally { setLoading(false); }
  }, [organizations, selectedCompany]);

  useEffect(() => { void load(); }, [load]);

  async function review(request: WorkerRecordRequest, decision: 'approved' | 'rejected') {
    const note = (notes[request.id] ?? '').trim();
    if (decision === 'rejected' && note.length < 3) {
      setError('Indica el motivo del rechazo (mínimo 3 caracteres).');
      return;
    }
    setSaving(request.id); setError('');
    try {
      const { error: rpcError } = await supabase.rpc('review_worker_record_request', {
        target_request: request.id, decision, resolution: note,
      });
      if (rpcError) throw new Error(rpcError.message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revisar la solicitud.');
    } finally { setSaving(null); }
  }

  const company = (id: string) => organizations.find((o) => o.id === id);
  const when = (value: string | null, orgId: string) => value
    ? new Date(value).toLocaleString('es-MX', { timeZone: company(orgId)?.time_zone })
    : '—';
  const pending = requests.filter((r) => r.status === 'pending').length;

  return <section aria-labelledby="worker-requests-title" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="worker-requests-title" className="font-bold text-gray-900">
          Aclaraciones y correcciones del trabajador{pending ? ` · ${pending} pendiente${pending === 1 ? '' : 's'}` : ''}
        </h2>
        <p className="mt-1 text-xs text-gray-500">
          Solicitudes por WhatsApp dentro de los 15 días siguientes a la marcación.
          Aprobar una corrección conserva el registro original y anexa el nuevo con autor y motivo.
        </p>
      </div>
      <button onClick={() => void load()} className="text-sm font-semibold text-teal-700">Actualizar</button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {loading ? <p role="status" className="text-sm text-gray-500">Cargando…</p>
      : !requests.length
        ? <p className="text-sm text-gray-500">No hay solicitudes. La persona trabajadora puede enviar MIS REGISTROS, ACLARAR o CORREGIR por WhatsApp.</p>
        : <ul className="space-y-3">{requests.map((r) => {
          const original = originals[r.clock_entry_id];
          return <li key={r.id} className="rounded-xl bg-gray-50 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-gray-900">
                {names[r.employee_id] ?? 'Empleado'} · {company(r.organization_id)?.name}
              </p>
              <span className={`rounded-full px-2 py-1 text-xs font-semibold ${r.status === 'pending' ? 'bg-amber-100 text-amber-900' : r.status === 'approved' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`}>
                {r.status === 'pending' ? 'Pendiente' : r.status === 'approved' ? 'Aprobada' : 'Rechazada'}
              </span>
            </div>
            <p className="mt-2 text-gray-700">
              {r.kind === 'clarification' ? 'Aclaración' : 'Corrección'} solicitada el {when(r.requested_at, r.organization_id)}.
              {original && <> Registro original: {movementLabels[original.type]} · {when(original.timestamp, r.organization_id)}.</>}
              {r.requested_action === 'void' && <> Pide anular el registro.</>}
              {r.requested_action === 'replace' && <> Debe quedar: {r.requested_type ? movementLabels[r.requested_type] : ''} · {when(r.requested_timestamp, r.organization_id)}.</>}
            </p>
            <p className="mt-1 text-gray-700"><span className="font-medium">Motivo del trabajador:</span> {r.reason}</p>
            {r.status !== 'pending' && <p className="mt-1 text-xs text-gray-500">
              Revisada el {when(r.reviewed_at, r.organization_id)}
              {r.resolution_note ? ` · ${r.resolution_note}` : ''}
              {r.correction_entry_id ? ' · Corrección anexada con historial.' : ''}
            </p>}
            {r.status === 'pending' && <div className="mt-3 space-y-2">
              <label className="block text-xs text-gray-600">
                Nota de resolución (obligatoria si rechazas)
                <textarea value={notes[r.id] ?? ''} maxLength={1000}
                  onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm" />
              </label>
              <div className="flex flex-wrap gap-3">
                <button disabled={saving === r.id} onClick={() => void review(r, 'approved')}
                  className="rounded-xl bg-teal-600 px-4 py-2 font-semibold text-white disabled:opacity-40">
                  {saving === r.id ? 'Guardando…' : r.kind === 'correction' ? 'Aprobar y aplicar corrección' : 'Aprobar aclaración'}
                </button>
                <button disabled={saving === r.id} onClick={() => void review(r, 'rejected')}
                  className="rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-700 disabled:opacity-40">
                  Rechazar
                </button>
              </div>
            </div>}
          </li>;
        })}</ul>}
  </section>;
}
