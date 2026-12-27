import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { monthlyPrice } from '@/lib/plans';

type Entitlement = { active: boolean; legacy?: boolean; manual?: boolean; trial?: boolean; status?: string; seats: number; paid_until?: string; trial_starts_at?: string; trial_ends_at?: string };
type Contract = { status: string; payment_method: string; seats: number; monthly_amount: number };

const supportEmail = 'jreyesdev11@gmail.com';

export default function BillingPanel({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const [access, setAccess] = useState<Entitlement | null>(null);
  const [legacyContract, setLegacyContract] = useState<Contract | null>(null);
  const [seats, setSeats] = useState(1);
  const [payerEmail, setPayerEmail] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [serviceTermsAccepted, setServiceTermsAccepted] = useState(false);
  const [serviceTermsSaving, setServiceTermsSaving] = useState(false);
  const [acceptedDocuments, setAcceptedDocuments] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      supabase.rpc('my_billing_entitlement', { target_org: organizationId }),
      supabase.from('billing_subscriptions').select('status,payment_method,seats,monthly_amount').eq('organization_id', organizationId).eq('payment_method', 'mercadopago').in('status', ['creating', 'pending', 'authorized', 'paused']).order('created_at', { ascending: false }).limit(10),
      supabase.from('organization_registrations').select('employee_count').eq('organization_id', organizationId).maybeSingle(),
    ]).then(async ([entitlement, subscriptions, registration]) => {
      if (cancelled) return;
      if (entitlement.error || subscriptions.error || registration.error) {
        setLoading(false); setError('No se pudo consultar la suscripción. Vuelve a intentar.'); return;
      }
      setLoading(false);
      if (revision === 0) setError('');
      setAccess(entitlement.data);
      setLegacyContract(subscriptions.data?.[0] ?? null);
      setSeats((entitlement.data?.active && !entitlement.data?.legacy ? entitlement.data.seats : registration.data?.employee_count ?? 1));
      if (revision > 0) window.dispatchEvent(new Event('billing-updated'));
    });
    return () => { cancelled = true; };
  }, [organizationId, revision]);

  useEffect(() => {
    if (access?.status !== 'trial' || !access.trial_ends_at) return;
    const delay = Math.max(0, Date.parse(access.trial_ends_at) - Date.now()) + 500;
    const timer = window.setTimeout(() => setRevision(value => value + 1), Math.min(delay, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [access?.status, access?.trial_ends_at]);

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    void (async () => {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) return;
      const { data, error: acceptanceError } = await supabase.from('legal_acceptances')
        .select('document_type,document_version').eq('user_id', authData.user.id).eq('organization_id', organizationId)
        .in('document_type', ['terms', 'privacy', 'data_processing']);
      if (cancelled || acceptanceError) return;
      const requiredVersions: Record<string, string> = { terms: '2026-12-15', privacy: '2026-12-15', data_processing: '2026-12-15' };
      setAcceptedDocuments([...new Set((data ?? []).filter((row: { document_type: string; document_version: string }) => requiredVersions[row.document_type] === row.document_version).map((row: { document_type: string }) => row.document_type))]);
    })();
    return () => { cancelled = true; };
  }, [organizationId, owner]);

  async function cancelLegacySubscription() {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('billing-checkout', { body: { organizationId, action: 'cancel' } });
      if (invokeError) {
        let message = 'No se pudo confirmar la cancelación. Revisa Mercado Pago.';
        try { message = (await invokeError.context.json()).error ?? message; } catch { /* Respuesta sin JSON. */ }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      setCancelConfirm(false); setNotice(data?.message ?? 'Cancelación confirmada.'); setRevision(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo confirmar la cancelación.'); setRevision(value => value + 1); }
    finally { setBusy(false); }
  }

  async function startCheckout() {
    setCheckoutLoading(true); setError(''); setNotice('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('billing-checkout', { body: { organizationId, action: 'checkout', seats, payerEmail: payerEmail.trim() } });
      if (invokeError) {
        let message = 'No se pudo iniciar el pago con Mercado Pago.';
        try { message = (await invokeError.context.json()).error ?? message; } catch { /* Respuesta sin JSON. */ }
        throw new Error(message);
      }
      if (typeof data?.url !== 'string') throw new Error(data?.error ?? 'Mercado Pago no devolvió el enlace de pago.');
      window.location.assign(data.url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el pago.'); setRevision(value => value + 1); }
    finally { setCheckoutLoading(false); }
  }

  async function acceptServiceTerms() {
    if (!serviceTermsAccepted) return;
    setServiceTermsSaving(true); setError(''); setNotice('');
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) throw new Error('Inicia sesión de nuevo para registrar la aceptación.');
      const requiredVersions: Record<string, string> = { terms: '2026-12-15', privacy: '2026-12-15', data_processing: '2026-12-15' };
      const missing = Object.keys(requiredVersions).filter((documentType) => !acceptedDocuments.includes(documentType));
      if (missing.length) {
        const rows = missing.map((documentType) => ({
          user_id: authData.user!.id, organization_id: organizationId, document_type: documentType,
          document_version: requiredVersions[documentType],
        }));
        const { error: acceptanceError } = await supabase.from('legal_acceptances').insert(rows);
        if (acceptanceError) throw new Error(`No se pudo guardar la aceptación. ${acceptanceError.message}`);
        setAcceptedDocuments((current) => [...new Set([...current, ...missing])]);
      }
      setNotice('Aceptación registrada para esta empresa.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar la aceptación.'); }
    finally { setServiceTermsSaving(false); }
  }

  const oldContractMayCharge = legacyContract && ['creating', 'pending', 'authorized', 'paused'].includes(legacyContract.status);
  const trialActive = access?.status === 'trial';
  const trialExpired = access?.status === 'trial_expired';
  const mayStartSubscription = trialActive || (!access?.active && (trialExpired || access?.status === 'unpaid'));
  const trialEndLabel = access?.trial_ends_at ? new Date(access.trial_ends_at).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'long', timeStyle: 'short' }) : '';
  const invoiceEmailBody = encodeURIComponent(`Solicito el CFDI de mi pago de CHKDor.\n\nRFC del receptor:\nNombre o razón social:\nCódigo postal fiscal:\nRégimen fiscal:\nUso del CFDI:\n\nFecha e importe aproximados del pago (para localizarlo, opcional):\nCorreo para recibir los archivos XML/PDF (opcional):`);
  const invoiceEmailLink = `mailto:${supportEmail}?subject=Solicitud%20de%20CFDI%20CHKDOR&body=${invoiceEmailBody}`;

  return <section className="rounded-2xl border border-blue-200 bg-white p-5 sm:p-6">
    {owner && acceptedDocuments.length < 3 && <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h3 className="font-semibold text-amber-950">Confirma los documentos de tu empresa</h3>
      <p className="mt-1 text-sm text-amber-900">El propietario debe aceptar los términos, el aviso de privacidad y el acuerdo de tratamiento de datos aplicables a esta empresa.</p>
      <label className="mt-3 flex items-start gap-2.5 text-sm leading-5 text-amber-950"><input type="checkbox" checked={serviceTermsAccepted} onChange={event => setServiceTermsAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-800" /><span>En representación de la empresa, acepto los <a className="font-semibold underline" href="/terms/" target="_blank" rel="noreferrer">Términos</a> y el <a className="font-semibold underline" href="/data-processing/" target="_blank" rel="noreferrer">Acuerdo de tratamiento de datos</a>; leí el <a className="font-semibold underline" href="/privacy/" target="_blank" rel="noreferrer">Aviso de privacidad</a>.</span></label>
      <button type="button" onClick={() => void acceptServiceTerms()} disabled={!serviceTermsAccepted || serviceTermsSaving} className="mt-3 rounded-lg bg-blue-800 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50">{serviceTermsSaving ? 'Guardando…' : 'Guardar aceptación'}</button>
    </div>}
    <h2 className="font-semibold text-gray-900">Suscripción y pagos</h2>
    <p className="mt-2 text-sm text-gray-600">{loading ? 'Consultando tu suscripción…' : access?.status === 'suspended' ? 'Servicio suspendido. Contacta a soporte.' : trialActive ? `Prueba gratis activa para ${access.seats} colaboradores hasta el ${trialEndLabel}. No se pidió una tarjeta; no habrá cargos si no autorizas la suscripción.` : trialExpired ? `La prueba terminó el ${trialEndLabel}. No se generó ningún cargo; decide si deseas continuar.` : access?.active ? `${access.manual ? 'Acceso de cortesía · ' : ''}${access.seats} colaboradores · vigente hasta ${access.paid_until ? new Date(access.paid_until).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' }) : '—'}` : 'Elige una suscripción para activar el servicio.'}</p>
    <p className="mt-2 text-sm text-gray-700">CHKDor cuesta $289 MXN al mes, IVA incluido, hasta 10 colaboradores; cada colaborador adicional cuesta $29 MXN al mes. {trialActive ? 'Puedes contratar desde ahora: si autorizas el pago en Mercado Pago, tu mes pagado corre desde el día del pago y los días de prueba restantes no se suman al final.' : 'Mercado Pago procesa los pagos recurrentes después de que el propietario los autoriza.'}</p>
    {legacyContract && <p className="mt-2 text-sm text-gray-700">Autorización histórica de Mercado Pago: {legacyContract.status} · {legacyContract.seats} colaboradores · ${Number(legacyContract.monthly_amount).toLocaleString('es-MX')} MXN.</p>}
    {oldContractMayCharge && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">{legacyContract?.status === 'creating' ? <><strong>Intento de contratación pendiente.</strong> La creación en Mercado Pago no se confirmó; libéralo para poder contratar de nuevo.</> : <><strong>Autorización de Mercado Pago activa.</strong> Los cobros recurrentes se procesan con esa autorización.</>}
      {owner && !cancelConfirm && <button type="button" disabled={busy} onClick={() => setCancelConfirm(true)} className="ml-2 font-semibold underline disabled:opacity-50">{legacyContract?.status === 'creating' ? 'Liberar intento pendiente' : 'Cancelar renovación anterior'}</button>}
      {owner && cancelConfirm && <span className="ml-2 inline-flex flex-wrap items-center gap-2"><span>{legacyContract?.status === 'creating' ? '¿Confirmas liberar este intento? Si Mercado Pago sí lo creó, se cancela ahí.' : '¿Confirmas que detengamos los cargos futuros?'}</span><button type="button" disabled={busy} onClick={() => void cancelLegacySubscription()} className="font-semibold underline disabled:opacity-50">{busy ? 'Procesando…' : legacyContract?.status === 'creating' ? 'Sí, liberar' : 'Sí, cancelar'}</button><button type="button" disabled={busy} onClick={() => setCancelConfirm(false)} className="underline">Volver</button></span>}
    </div>}
    {owner && <p className="mt-3 text-sm text-gray-600">¿Necesitas CFDI? <a href={invoiceEmailLink} className="font-semibold text-blue-800 underline">Enviar datos para facturación</a>. El correo es opcional para recibir el XML/PDF.</p>}
    {owner && !loading && !oldContractMayCharge && mayStartSubscription && <div className="mt-4 space-y-3">
      <label className="block text-sm">Colaboradores a incluir<input type="number" min={1} max={100000} value={seats} onChange={event => setSeats(Number(event.target.value))} disabled={busy || access?.status === 'suspended'} className="mt-1 block w-full rounded-xl border border-gray-300 p-2.5" /></label>
      <label className="block text-sm">Correo de tu cuenta de Mercado Pago<input type="email" autoComplete="email" required value={payerEmail} onChange={event => setPayerEmail(event.target.value)} placeholder="nombre@correo.com" disabled={busy || checkoutLoading} className="mt-1 block w-full rounded-xl border border-gray-300 p-2.5" /><span className="mt-1 block text-xs text-gray-500">Debe ser el correo de una cuenta activa de Mercado Pago. Puede ser distinto al correo de acceso a CHKDor.</span></label>
      {Number.isInteger(seats) && seats >= 1 && seats <= 100000 ? <p className="text-sm text-gray-700">Total mensual: ${monthlyPrice(seats).toLocaleString('es-MX')} MXN, IVA incluido.</p> : <p role="alert" className="text-sm text-red-700">Introduce una cantidad entre 1 y 100,000.</p>}
      {acceptedDocuments.length === 3 && <button type="button" onClick={() => void startCheckout()} disabled={checkoutLoading || busy || loading || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail.trim()) || !Number.isInteger(seats) || seats < 1 || seats > 100000} className="rounded-xl bg-blue-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{checkoutLoading ? 'Conectando con Mercado Pago…' : trialActive ? 'Contratar ahora con Mercado Pago' : trialExpired ? 'Elegir continuar con Mercado Pago' : 'Iniciar suscripción con Mercado Pago'}</button>}
      <p className="text-xs text-gray-500">No se iniciará ningún cargo hasta que autorices la suscripción en Mercado Pago.</p>
    </div>}
    {notice && <p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
