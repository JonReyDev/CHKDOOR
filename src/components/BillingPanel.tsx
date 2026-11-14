import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Entitlement = { active: boolean; legacy?: boolean; manual?: boolean; status?: string; seats: number; paid_until?: string };
type SubscriptionRequest = {id:string;status:string;plan_id:string;seats:number;monthly_amount:number;review_note:string};
type Bank = { bank: string; beneficiary: string; clabe: string; instructions: string };
export default function BillingPanel({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const [access, setAccess] = useState<Entitlement | null>(null);
  const [bank, setBank] = useState<Bank | null>(null);
  const [request, setRequest] = useState<SubscriptionRequest | null>(null);
  const [notice, setNotice] = useState('');
  const [plan, setPlan] = useState('empresa');
  const [seats, setSeats] = useState(1);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void Promise.all([
      supabase.rpc('my_billing_entitlement', { target_org: organizationId }),
      supabase.from('billing_spei_settings').select('bank,beneficiary,clabe,instructions').eq('id', true).maybeSingle(),
      supabase.from('billing_spei_requests').select('id,status,plan_id,seats,monthly_amount,review_note').eq('organization_id', organizationId).order('created_at', {ascending:false}).limit(1),
      supabase.from('organization_registrations').select('plan_id,employee_count').eq('organization_id', organizationId).maybeSingle(),
    ]).then(([entitlement, settings, requests, registration]) => {
      if (cancelled) return;
      setBusy(false);
      if (entitlement.error || settings.error || requests.error || registration.error) { setError('No se pudieron consultar los pagos. Vuelve a intentar.'); return; }
      setError(''); setAccess(entitlement.data); setBank(settings.data); setRequest(requests.data?.[0] ?? null);
      const selectedPlan = requests.data?.[0]?.plan_id ?? entitlement.data?.plan_id ?? registration.data?.plan_id ?? 'empresa';
      setPlan(selectedPlan);
      setSeats(requests.data?.[0]?.seats ?? (entitlement.data?.active && !entitlement.data?.legacy ? entitlement.data.seats : registration.data?.employee_count ?? 1));
      if (revision > 0) window.dispatchEvent(new Event('billing-updated'));
    });
    return () => { cancelled = true; };
  }, [organizationId, revision]);
  const valid = Number.isInteger(seats) && seats >= 1 && seats <= (plan === 'basico' ? 25 : 100000);
  return <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
    <h2 className="font-semibold text-gray-900">Paquete y pagos por SPEI</h2>
    <p className="mt-2 text-sm text-gray-600">{access?.status === 'suspended' ? 'Servicio suspendido. Contacta a administración.' : access?.legacy ? 'Tu empresa conserva su acceso anterior.' : access?.active ? `${access.manual ? 'Acceso de cortesía · ' : ''}${access.seats} colaboradores · Vigente hasta ${access.paid_until ? new Date(access.paid_until).toLocaleDateString('es-MX') : '—'}` : 'Sin periodo pagado vigente. La administración activa el servicio después de verificar la transferencia.'}</p>
    <p className="mt-2 text-sm text-gray-600">El pago es manual por transferencia SPEI. Cada pago cubre un mes; no hay cargos automáticos.</p>
    {request && <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm"><p className="font-semibold">{{pending:'Solicitud enviada · pendiente de autorización',approved:'Solicitud autorizada · pendiente de transferencia',paid:'Pago verificado por administración',rejected:'Solicitud no autorizada'}[request.status] ?? request.status}</p><p>{request.plan_id} · {request.seats} colaboradores · ${Number(request.monthly_amount).toLocaleString('es-MX')} MXN / mes</p>{request.review_note && <p className="mt-2">{request.review_note}</p>}</div>}
    {owner && <div className="mt-4 space-y-4">
      {(!request || ['paid','rejected'].includes(request.status)) && <><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Paquete<select value={plan} onChange={event => setPlan(event.target.value)} className="mt-1 block w-full rounded-xl border p-2.5"><option value="basico">Básico · $29 MXN por colaborador / mes</option><option value="empresa">Empresa · $45 MXN por colaborador / mes</option><option value="corporativo">Corporativo · Cotización</option></select></label><label className="text-sm">Colaboradores<input type="number" min={1} max={plan === 'basico' ? 25 : 100000} value={seats} onChange={event => setSeats(Number(event.target.value))} className="mt-1 block w-full rounded-xl border p-2.5" /></label></div>
      {plan === 'corporativo' ? <p className="text-sm text-gray-600">Contacta a administración para cotizar tu paquete.</p> : valid ? <p className="text-sm">Importe mensual: <strong>${((plan === 'basico' ? 29 : 45) * seats).toLocaleString('es-MX')} MXN</strong>. Envía la solicitud para que administración la revise.</p> : <p role="alert" className="text-sm text-red-700">Introduce una cantidad válida de colaboradores.</p>}
      {plan !== 'corporativo' && <button type="button" disabled={busy || !valid} onClick={async () => {setBusy(true);setError('');setNotice('');const {error:requestError}=await supabase.rpc('request_spei_subscription',{target_org:organizationId,requested_plan:plan,requested_seats:seats});setBusy(false);if(requestError){setError(requestError.message);return;}setNotice('Solicitud enviada. Recibirás los datos SPEI cuando administración la autorice.');setRevision(value=>value+1);}} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Solicitar suscripción</button>}</>}
      {request?.status === 'approved' && bank ? <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm"><h3 className="font-semibold">Datos para la transferencia</h3><dl className="space-y-2"><div><dt className="text-gray-500">Banco</dt><dd>{bank.bank}</dd></div><div><dt className="text-gray-500">Beneficiario</dt><dd>{bank.beneficiary}</dd></div><div><dt className="text-gray-500">CLABE</dt><dd className="break-all font-mono">{bank.clabe}</dd></div><div><dt className="text-gray-500">Concepto sugerido</dt><dd>CHKDOOR {organizationId.slice(0, 8).toUpperCase()}</dd></div></dl>{bank.instructions && <p className="whitespace-pre-wrap">{bank.instructions}</p>}<p>Comparte con administración el comprobante y la clave de rastreo. La transferencia se confirma al revisar el abono en banco.</p></div> : request?.status === 'approved' && !busy && !error && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Solicita a administración los datos bancarios antes de transferir. Aún no están publicados.</p>}
      <p className="text-xs text-gray-500">Una renovación del mismo paquete suma un mes al final del periodo pagado. Los cambios de paquete o cupo se acuerdan al vencer.</p>
    </div>}
    <button type="button" disabled={busy} onClick={() => setRevision(value => value + 1)} className="mt-4 rounded-xl border px-4 py-2 text-sm disabled:opacity-50">{busy ? 'Consultando…' : 'Actualizar estado'}</button>
    {notice && <p role="status" className="mt-3 text-sm text-teal-700">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
