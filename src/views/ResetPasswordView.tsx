import { useEffect, useState, type FormEvent } from 'react';
import BrandLogo from '@/components/BrandLogo';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordView() {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) { setReady(Boolean(session)); setLoading(false); }
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!cancelled) { setReady(Boolean(data.session)); setLoading(false); if (error) setError(error.message); }
    }).catch(() => { if (!cancelled) { setLoading(false); setError('No se pudo validar el enlace.'); } });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    if (password.length < 8 || password !== confirmation) { setError('Las contraseñas deben coincidir y tener al menos ocho caracteres.'); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
      await supabase.auth.signOut();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la contraseña.'); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center bg-gray-50 p-5"><section className="w-full max-w-md rounded-2xl bg-white p-7 shadow-sm"><BrandLogo /><h1 className="mt-7 text-2xl font-bold">Nueva contraseña</h1>
    {loading ? <p role="status" className="mt-4">Validando enlace…</p> : done ? <p role="status" className="mt-4">Contraseña actualizada. Ya puedes iniciar sesión.</p> : !ready ? <p role="alert" className="mt-4">El enlace caducó o no es válido. Solicita uno nuevo desde Iniciar sesión → Olvidé mi contraseña.</p> : <form onSubmit={(event) => void save(event)} className="mt-5 space-y-4">
      <label className="block text-sm">Contraseña<input required type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border p-3" /></label>
      <label className="block text-sm">Confirmar contraseña<input required type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="mt-2 w-full rounded-xl border p-3" /></label>
      <button disabled={busy} className="w-full rounded-xl bg-teal-600 p-3 font-semibold text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
    </form>}
    {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}<a href="/login" className="mt-5 inline-block text-sm text-teal-700">Ir a iniciar sesión</a>
  </section></main>;
}
