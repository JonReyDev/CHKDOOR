import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
export default function PremiumGate({ organizationId, children, onConfigure }: { organizationId: string; children: ReactNode; onConfigure: () => void }) {
  const [access, setAccess] = useState<{ premium: boolean; status?: string; trial_ends_at?: string } | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('billing-updated', refresh);
    return () => window.removeEventListener('billing-updated', refresh);
  }, []);
  useEffect(() => {
    let cancelled = false;
    setAccess(null); setError(false);
    void supabase.rpc('my_billing_entitlement', { target_org: organizationId }).then(({ data, error: queryError }) => {
      if (!cancelled) { setError(Boolean(queryError)); setAccess(queryError ? null : { premium: data?.premium === true, status: data?.status, trial_ends_at: data?.trial_ends_at }); }
    });
    return () => { cancelled = true; };
  }, [organizationId, revision]);
  useEffect(() => {
    if (access?.status !== 'trial' || !access.trial_ends_at) return;
    const timer = window.setTimeout(() => setRevision(value => value + 1), Math.max(0, Date.parse(access.trial_ends_at) - Date.now()) + 500);
    return () => window.clearTimeout(timer);
  }, [access?.status, access?.trial_ends_at]);
  if (access === null && !error) return <p role="status" className="p-5 text-sm text-gray-500">Consultando paquete…</p>;
  if (access?.premium) return children;
  const trialExpired = access?.status === 'trial_expired';
  return <section className="rounded-2xl border bg-white p-6"><h2 className="font-semibold">{error ? 'No se pudo consultar el paquete' : trialExpired ? 'Terminó tu prueba gratuita' : 'Disponible con Empresa'}</h2><p className="mt-2 text-sm text-gray-600">{error ? 'Vuelve a intentar para verificar tu acceso.' : trialExpired ? 'No se generó ningún cargo. Si quieres continuar con CHKDor, el propietario puede autorizar una suscripción desde Configuración.' : 'Activa tu suscripción para usar incidencias, revisión de jornadas, horas extras y reportes CSV.'}</p><button onClick={error ? () => setRevision(value => value + 1) : onConfigure} className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-sm text-white">{error ? 'Volver a intentar' : 'Ver suscripción'}</button></section>;
}
