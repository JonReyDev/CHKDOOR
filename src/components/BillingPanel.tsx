import { useEffect, useState } from 'react';
import { getFunctionErrorMessage, supabase } from '@/lib/supabase';

type Entitlement = { active: boolean; legacy?: boolean; manual?: boolean; status?: string; seats: number; plan_id?: string; paid_until?: string };
type SubscriptionRequest = {id:string;status:string;plan_id:string;seats:number;monthly_amount:number;review_note:string};
type Contract = {status:string;plan_id:string;seats:number;monthly_amount:number;provider_id:string|null;checkout_url:string|null};
type Bank = { bank: string; beneficiary: string; clabe: string; instructions: string };
type BillingAction = 'checkout' | 'refresh' | 'cancel';

const openContractStatuses = ['creating', 'pending', 'authorized', 'paused'];
const contractLabels: Record<string, string> = {
  creating: 'Creación pendiente de conciliación',
  pending: 'Pendiente de autorización',
  authorized: 'Renovación mensual autorizada',
  paused: 'Renovación pausada',
  cancelled: 'Renovación cancelada',
  failed: 'No se pudo crear la suscripción',
};

export default function BillingPanel({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const [access, setAccess] = useState<Entitlement | null>(null);
  const [bank, setBank] = useState<Bank | null>(null);
  const [request, setRequest] = useState<SubscriptionRequest | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [notice, setNotice] = useState('');
  const [plan, setPlan] = useState('empresa');
  const [seats, setSeats] = useState(1);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelSpeiConfirm, setCancelSpeiConfirm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void Promise.all([
      supabase.rpc('my_billing_entitlement', { target_org: organizationId }),
      supabase.from('billing_spei_settings').select('bank,beneficiary,clabe,instructions').eq('id', true).maybeSingle(),
      supabase.from('billing_spei_requests').select('id,status,plan_id,seats,monthly_amount,review_note').eq('organization_id', organizationId).order('created_at', {ascending:false}).limit(1),
      supabase.from('organization_registrations').select('plan_id,employee_count').eq('organization_id', organizationId).maybeSingle(),
      supabase.from('billing_subscriptions').select('status,plan_id,seats,monthly_amount,provider_id,checkout_url').eq('organization_id', organizationId).eq('payment_method', 'mercadopago').order('created_at', {ascending:false}).limit(1),
    ]).then(([entitlement, settings, requests, registration, subscriptions]) => {
      if (cancelled) return;
      setBusy(false);
      if (entitlement.error || settings.error || requests.error || registration.error || subscriptions.error) {
        setError('No se pudieron consultar los pagos. Vuelve a intentar.');
        return;
      }
      setError('');
      setAccess(entitlement.data);
      setBank(settings.data);
      const currentRequest = requests.data?.[0] ?? null;
      const currentContract = subscriptions.data?.[0] ?? null;
      setRequest(currentRequest);
      setContract(currentContract);
      const requestInProgress = currentRequest && ['pending', 'approved', 'paid'].includes(currentRequest.status);
      const selectedPlan = requestInProgress ? currentRequest.plan_id : currentContract?.plan_id ?? entitlement.data?.plan_id ?? registration.data?.plan_id ?? 'empresa';
      setPlan(selectedPlan);
      setSeats(requestInProgress ? currentRequest.seats : currentContract?.seats ?? (entitlement.data?.active && !entitlement.data?.legacy ? entitlement.data.seats : registration.data?.employee_count ?? 1));
      if (revision > 0) window.dispatchEvent(new Event('billing-updated'));
    });
    return () => { cancelled = true; };
  }, [organizationId, revision]);

  async function run(action: BillingAction) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('billing-checkout', {
        body: { organizationId, action, plan, seats },
      });
      if (invokeError) throw new Error(await getFunctionErrorMessage(invokeError));
      if (data?.error) throw new Error(data.error);
      if (action === 'checkout') {
        if (typeof data?.url !== 'string') throw new Error('Mercado Pago no devolvió el enlace de autorización.');
        const url = new URL(data.url);
        if (url.protocol !== 'https:' || url.hostname !== 'www.mercadopago.com.mx' || !url.pathname.startsWith('/subscriptions/checkout')) {
          throw new Error('Enlace de cobro inválido.');
        }
        window.location.assign(url.href);
        return;
      }
      setCancelConfirm(false);
      setNotice(action === 'cancel' ? 'Renovación cancelada. El periodo pagado se conserva.' : 'Estado actualizado.');
      setRevision(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la solicitud.');
    } finally {
      setBusy(false);
    }
  }

  const valid = Number.isInteger(seats) && seats >= 1 && seats <= (plan === 'basico' ? 25 : 100000);
  const suspended = access?.status === 'suspended';
  const openContract = !!contract && openContractStatuses.includes(contract.status);
  const openRequest = !!request && ['pending', 'approved'].includes(request.status);
  const hasPaidPeriod = !!access?.active && !access.legacy;
  const canStartMercadoPago = !openContract && !openRequest && !hasPaidPeriod && !suspended;
  const canRequestSpei = !openContract && !openRequest && !suspended;

  return <section className="rounded-2xl border border-teal-100 bg-white p-5 sm:p-6">
    <h2 className="font-semibold text-gray-900">Paquete y pagos</h2>
    <p className="mt-2 text-sm text-gray-600">{suspended ? 'Servicio suspendido. Contacta a administración.' : access?.legacy ? 'Tu empresa conserva su acceso anterior.' : access?.active ? `${access.manual ? 'Acceso de cortesía · ' : ''}${access.seats} colaboradores · Vigente hasta ${access.paid_until ? new Date(access.paid_until).toLocaleDateString('es-MX') : '—'}` : 'Sin periodo pagado vigente. Las funciones del paquete Empresa se activan al confirmar un pago.'}</p>

    {owner && <div className="mt-5 space-y-5">
      <section className="rounded-xl border p-4">
        <h3 className="font-semibold">Mercado Pago · renovación mensual automática</h3>
        <p className="mt-2 text-sm text-gray-600">El importe se calcula por el plan y número de colaboradores elegidos. Puedes cancelar futuras renovaciones; conservarás el periodo pagado. Los cambios de plan o cupo se aplican al vencer.</p>
        {contract && <p className="mt-3 text-sm">{contractLabels[contract.status] ?? contract.status} · {contract.seats} colaboradores · ${Number(contract.monthly_amount).toLocaleString('es-MX')} MXN / mes.</p>}
        {openRequest && <p className="mt-3 text-sm text-amber-800">Termina o cancela primero la solicitud SPEI pendiente para evitar cobros duplicados.</p>}
        {request?.status === 'pending' && <button type="button" onClick={() => setCancelSpeiConfirm(true)} disabled={busy} className="mt-3 rounded-xl border px-4 py-2 text-sm disabled:opacity-50">Elegir Mercado Pago en lugar de SPEI</button>}
        {request?.status === 'approved' && <p className="mt-3 text-sm text-amber-800">La solicitud SPEI ya fue autorizada. Contacta a administración para cancelarla antes de iniciar una suscripción de Mercado Pago.</p>}
        {cancelSpeiConfirm && request?.status === 'pending' && <div className="mt-3 rounded-xl bg-amber-50 p-4 text-sm">
          <p>Esto cancela únicamente la solicitud SPEI pendiente; no realiza ni cancela una transferencia bancaria. Después podrás iniciar el checkout de Mercado Pago.</p>
          <div className="mt-3 flex gap-3"><button type="button" disabled={busy} onClick={async () => {
            setBusy(true); setError(''); setNotice('');
            try {
              const {error:cancelError}=await supabase.rpc('cancel_spei_subscription_request',{target_org:organizationId,request_id:request.id});
              if(cancelError) throw new Error(cancelError.message);
              setCancelSpeiConfirm(false);
              setNotice('Solicitud SPEI cancelada. Ya puedes continuar con Mercado Pago.');
              setRevision(value=>value+1);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : 'No se pudo cancelar la solicitud SPEI.');
            } finally { setBusy(false); }
          }} className="font-semibold text-red-700">Confirmar cancelación</button><button type="button" disabled={busy} onClick={() => setCancelSpeiConfirm(false)}>Volver</button></div>
        </div>}
        {hasPaidPeriod && !openContract && <p className="mt-3 text-sm text-gray-600">Ya existe un periodo pagado. Podrás contratar con Mercado Pago cuando venza.</p>}
        {openContract && contract?.status === 'pending' && contract.checkout_url && <button type="button" onClick={() => void run('checkout')} disabled={busy} className="mt-3 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Continuar autorización en Mercado Pago</button>}
        {canStartMercadoPago && plan !== 'corporativo' && <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Paquete<select value={plan} onChange={event => setPlan(event.target.value)} disabled={busy} className="mt-1 block w-full rounded-xl border p-2.5"><option value="basico">Básico · $29 MXN por colaborador / mes</option><option value="empresa">Empresa · $45 MXN por colaborador / mes</option><option value="corporativo">Corporativo · Cotización</option></select></label>
          <label className="text-sm">Colaboradores<input type="number" min={1} max={plan === 'basico' ? 25 : 100000} value={seats} onChange={event => setSeats(Number(event.target.value))} disabled={busy} className="mt-1 block w-full rounded-xl border p-2.5" /></label>
          <p className="text-sm sm:col-span-2">Total mensual: <strong>${((plan === 'basico' ? 29 : 45) * seats).toLocaleString('es-MX')} MXN</strong>. El checkout se abrirá en Mercado Pago.</p>
          <button type="button" onClick={() => void run('checkout')} disabled={busy || !valid || suspended} className="w-fit rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Procesando…' : 'Continuar a Mercado Pago'}</button>
        </div>}
        {plan === 'corporativo' && canStartMercadoPago && <p className="mt-3 text-sm text-gray-600">Contacta a administración para cotizar el paquete Corporativo.</p>}
        {contract && <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={() => void run('refresh')} disabled={busy} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-50">{busy ? 'Procesando…' : 'Actualizar estado'}</button>
          {openContract && <button type="button" onClick={() => setCancelConfirm(true)} disabled={busy} className="rounded-xl border px-4 py-2 text-sm text-red-700 disabled:opacity-50">Cancelar renovación</button>}
        </div>}
        {cancelConfirm && <div className="mt-3 rounded-xl bg-amber-50 p-4 text-sm"><p>Se detendrán los próximos cobros. El acceso continuará hasta finalizar el periodo pagado.</p><div className="mt-3 flex gap-3"><button type="button" disabled={busy} onClick={() => void run('cancel')} className="font-semibold text-red-700">Confirmar cancelación</button><button type="button" disabled={busy} onClick={() => setCancelConfirm(false)}>Volver</button></div></div>}
      </section>

      <section className="rounded-xl border p-4">
        <h3 className="font-semibold">Pago manual por SPEI</h3>
        <p className="mt-2 text-sm text-gray-600">Cada transferencia cubre un mes; no hay cargos automáticos.</p>
        {request && <div className="mt-3 rounded-xl bg-slate-50 p-4 text-sm"><p className="font-semibold">{{pending:'Solicitud enviada · pendiente de autorización',approved:'Solicitud autorizada · pendiente de transferencia',paid:'Pago verificado por administración',rejected:'Solicitud no autorizada',cancelled:'Solicitud SPEI cancelada'}[request.status] ?? request.status}</p><p>{request.plan_id} · {request.seats} colaboradores · ${Number(request.monthly_amount).toLocaleString('es-MX')} MXN / mes</p>{request.review_note && <p className="mt-2">{request.review_note}</p>}</div>}
        {openContract && <p className="mt-3 text-sm text-amber-800">Cancela primero la renovación de Mercado Pago antes de solicitar pago SPEI.</p>}
        {(!request || ['paid','rejected'].includes(request.status)) && <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Paquete<select value={plan} onChange={event => setPlan(event.target.value)} disabled={busy || !canRequestSpei} className="mt-1 block w-full rounded-xl border p-2.5"><option value="basico">Básico · $29 MXN por colaborador / mes</option><option value="empresa">Empresa · $45 MXN por colaborador / mes</option><option value="corporativo">Corporativo · Cotización</option></select></label><label className="text-sm">Colaboradores<input type="number" min={1} max={plan === 'basico' ? 25 : 100000} value={seats} onChange={event => setSeats(Number(event.target.value))} disabled={busy || !canRequestSpei} className="mt-1 block w-full rounded-xl border p-2.5" /></label></div>
          {plan === 'corporativo' ? <p className="text-sm text-gray-600">Contacta a administración para cotizar tu paquete.</p> : valid ? <p className="text-sm">Importe mensual: <strong>${((plan === 'basico' ? 29 : 45) * seats).toLocaleString('es-MX')} MXN</strong>.</p> : <p role="alert" className="text-sm text-red-700">Introduce una cantidad válida de colaboradores.</p>}
          {plan !== 'corporativo' && <button type="button" disabled={busy || !valid || !canRequestSpei} onClick={async () => {
            setBusy(true); setError(''); setNotice('');
            try {
              const {error:requestError}=await supabase.rpc('request_spei_subscription',{target_org:organizationId,requested_plan:plan,requested_seats:seats});
              if(requestError) throw new Error(requestError.message);
              setNotice('Solicitud enviada. Recibirás los datos SPEI cuando administración la autorice.');
              setRevision(value=>value+1);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : 'No se pudo enviar la solicitud SPEI.');
            } finally { setBusy(false); }
          }} className="rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Solicitar suscripción SPEI</button>}
        </div>}
        {request?.status === 'approved' && bank ? <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-sm"><h4 className="font-semibold">Datos para la transferencia</h4><dl className="space-y-2"><div><dt className="text-gray-500">Banco</dt><dd>{bank.bank}</dd></div><div><dt className="text-gray-500">Beneficiario</dt><dd>{bank.beneficiary}</dd></div><div><dt className="text-gray-500">CLABE</dt><dd className="break-all font-mono">{bank.clabe}</dd></div><div><dt className="text-gray-500">Concepto sugerido</dt><dd>CHKDOOR {organizationId.slice(0, 8).toUpperCase()}</dd></div></dl>{bank.instructions && <p className="whitespace-pre-wrap">{bank.instructions}</p>}<p>Comparte con administración el comprobante y la clave de rastreo. La transferencia se confirma al revisar el abono en banco.</p></div> : request?.status === 'approved' && !busy && !error && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Solicita a administración los datos bancarios antes de transferir. Aún no están publicados.</p>}
      </section>
    </div>}

    <button type="button" disabled={busy} onClick={() => setRevision(value => value + 1)} className="mt-4 rounded-xl border px-4 py-2 text-sm disabled:opacity-50">{busy ? 'Consultando…' : 'Actualizar estado'}</button>
    {notice && <p role="status" className="mt-3 text-sm text-teal-700">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
