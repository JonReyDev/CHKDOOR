import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Entitlement = { active: boolean; premium: boolean; legacy?: boolean; manual?: boolean; status?: string; seats: number; paid_until?: string };
type Contract = { status: string; plan_id: string; seats: number; monthly_amount: number };
export default function BillingPanel({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [plan, setPlan] = useState('empresa');
  const [seats, setSeats] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase.rpc('my_billing_entitlement', { target_org: organizationId }),
      supabase.from('billing_subscriptions').select('status,plan_id,seats,monthly_amount').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(1),
      supabase.from('organization_registrations').select('plan_id,employee_count').eq('organization_id', organizationId).maybeSingle(),
    ]).then(([access, subscriptions, registration]) => {
      if (cancelled) return;
      if (access.error || subscriptions.error || registration.error) { setError('No se pudo consultar el paquete. Vuelve a intentar.'); return; }
      setError(''); setEntitlement(access.data); setContract(subscriptions.data?.[0] ?? null);
      if (subscriptions.data?.[0]) { setPlan(subscriptions.data[0].plan_id); setSeats(subscriptions.data[0].seats); }
      else if (registration.data) { setPlan(registration.data.plan_id); setSeats(registration.data.employee_count); }
    });
    return () => { cancelled = true; };
  }, [organizationId, revision]);
  async function run(action: 'checkout' | 'refresh' | 'cancel') {
    setBusy(true); setError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('billing-checkout', { body: { organizationId, action, plan, seats } });
      if (invokeError) {
        let message = 'No se pudo completar la solicitud. Intenta actualizar el estado.';
        try { message = (await invokeError.context.json()).error ?? message; } catch { /* Transport errors have no JSON body. */ }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      if (data?.url) {
        const url = new URL(data.url);
        if (url.protocol !== 'https:' || url.hostname !== 'www.mercadopago.com.mx') throw new Error('Enlace de cobro inválido.');
        window.location.assign(url.href);
      } else { setCancelConfirm(false); setRevision(value => value + 1); window.dispatchEvent(new Event('billing-updated')); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo completar la solicitud.'); }
    finally { setBusy(false); }
  }
  const open = contract && ['creating', 'pending', 'authorized', 'paused'].includes(contract.status);
  const statusLabel: Record<string, string> = { creating: 'Creación en conciliación', pending: 'Pendiente de autorización', authorized: 'Cobro recurrente autorizado', paused: 'Cobro pausado', cancelled: 'Renovación cancelada', failed: 'Creación fallida' };
  return <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
    <h2 className="font-semibold text-gray-900">Suscripción y pagos</h2>
    <p className="mt-2 text-sm text-gray-600">{entitlement?.status === 'suspended' ? 'El servicio está suspendido. Contacta a soporte para revisar tu cuenta.' : entitlement?.legacy ? 'Tu empresa conserva el acceso existente. Puedes contratar un paquete cuando acuerdes la transición con soporte.' : entitlement?.active ? `${entitlement.manual ? "Acceso de cortesía · " : ""}${entitlement.seats} colaboradores contratados · Vigente hasta ${new Date(entitlement.paid_until!).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' })}` : 'Sin periodo pagado vigente. Puedes preparar empleados y horarios; las funciones del paquete Empresa se activan al confirmar el pago.'}</p>
    {contract && <p className="mt-2 text-sm">{statusLabel[contract.status] ?? contract.status} · {contract.seats} colaboradores · ${Number(contract.monthly_amount).toLocaleString('es-MX')} MXN al mes.</p>}
    {owner && <div className="mt-4 space-y-4">
      {!open && entitlement?.status !== 'suspended' && (!entitlement?.active || entitlement.legacy || entitlement.manual) && <>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Paquete<select value={plan} onChange={event => setPlan(event.target.value)} disabled={busy} className="mt-1 block w-full rounded-xl border p-2.5"><option value="basico">Básico · $29 MXN por colaborador / mes</option><option value="empresa">Empresa · $45 MXN por colaborador / mes</option><option value="corporativo">Corporativo · Cotización</option></select></label><label className="text-sm">Colaboradores contratados<input type="number" min={1} max={plan === 'basico' ? 25 : 100000} value={seats} onChange={event => setSeats(Number(event.target.value))} disabled={busy} className="mt-1 block w-full rounded-xl border p-2.5" /></label></div>
        {plan === 'corporativo' ? <p className="text-sm text-gray-600">Contacta a soporte para una cotización y activación asistida.</p> : <><p className="text-sm">Total: <strong>${((plan === 'basico' ? 29 : 45) * seats).toLocaleString('es-MX')} MXN al mes</strong>. Autorizarás la renovación mensual en Mercado Pago. Puedes cancelarla aquí; conservarás el periodo ya pagado.</p><button onClick={() => void run('checkout')} disabled={busy || !Number.isInteger(seats) || seats < 1 || seats > (plan === 'basico' ? 25 : 100000)} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Procesando…' : 'Continuar a Mercado Pago'}</button></>}
      </>}
      {open && contract.status === 'pending' && entitlement?.status !== 'suspended' && <button onClick={() => void run('checkout')} disabled={busy} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm text-white disabled:opacity-50">Continuar autorización en Mercado Pago</button>}
      <div className="flex flex-wrap gap-3"><button onClick={() => void run('refresh')} disabled={busy} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-50">{busy ? 'Procesando…' : 'Actualizar estado'}</button>{open && <button onClick={() => setCancelConfirm(true)} disabled={busy} className="rounded-xl border px-4 py-2 text-sm text-red-700">Cancelar renovación</button>}</div>
      {cancelConfirm && <div className="rounded-xl bg-amber-50 p-4 text-sm"><p>Se detendrán los próximos cobros. El acceso continuará hasta finalizar el periodo pagado.</p><div className="mt-3 flex gap-3"><button disabled={busy} onClick={() => void run('cancel')} className="font-semibold text-red-700">Confirmar cancelación</button><button disabled={busy} onClick={() => setCancelConfirm(false)}>Volver</button></div></div>}
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
