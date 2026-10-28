import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { calculateJourneys, type Punch, type Schedule, type Assignment } from '@/lib/jornada';
import { formatHours } from '@/lib/utils';
type Review = { id: string; fingerprint: string; decision: string; note: string; created_at: string };
type Bundle = { fingerprint: string; payload: { time_zone: string; entries: Punch[]; schedules: Schedule[]; assignments: Assignment[] }; reviews: Review[] };
export default function JourneyReviewPanel({ employeeId,date,admin=false }: { employeeId:string;date:string;admin?:boolean }) {
  const [bundle,setBundle]=useState<Bundle|null>(null);
  const [error,setError]=useState(''); const [note,setNote]=useState(''); const [busy,setBusy]=useState(false); const [message,setMessage]=useState('');
  const load=useCallback(async()=>{
    setBundle(null);setError('');setMessage('');
    const {data,error}=await supabase.rpc('journey_bundle',{target_employee:employeeId,target_date:date});
    if(error)setError(error.message); else setBundle(data as Bundle);
  },[employeeId,date]);
  useEffect(()=>{void load();},[load]);
  const journeys=bundle?calculateJourneys(bundle.payload.entries,bundle.payload.schedules,bundle.payload.assignments,bundle.payload.time_zone).filter((j)=>j.employeeId===employeeId&&j.date===date):[];
  const current=bundle?.reviews.find((r)=>r.fingerprint===bundle.fingerprint);
  async function respond(answer:'accepted'|'disputed') {
    if(!bundle)return;setBusy(true);setError('');
    const {error}=await supabase.rpc('review_my_journey',{target_employee:employeeId,target_date:date,expected_fingerprint:bundle.fingerprint,answer,reason:note});
    if(error)setError(error.message);else {await load();setMessage('Tu respuesta quedó registrada con la versión de la jornada que revisaste.');setNote('');}setBusy(false);
  }
  const time=(v:string)=>v?new Date(v).toLocaleString('es-MX',{timeZone:bundle?.payload.time_zone}):'—';
  return <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-gray-900">Conformidad de jornada · {date}</h2><p className="mt-1 text-xs text-gray-500">El trabajador revisa sus registros y acepta o señala una diferencia. La aceptación no impide correcciones posteriores ni sustituye el pago de horas trabajadas.</p></div><button onClick={()=>void load()} className="text-sm text-teal-700">Actualizar</button></div>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{message&&<p role="status" className="text-sm text-teal-700">{message}</p>}
    {bundle&&<><p className="text-sm text-gray-600">Estado: <strong>{current?(current.decision==='accepted'?'Aceptada por el trabajador':'Disputada por el trabajador'):bundle.reviews.length?'Pendiente: la jornada cambió después de la respuesta anterior':'Pendiente de revisión'}</strong></p>
    {journeys.map((j)=><div key={j.id} className="rounded-xl bg-gray-50 p-4 text-sm"><p>Entrada: {time(j.checkIn)} · Salida: {time(j.checkOut)}</p><p className="mt-2">Efectivas: {j.worked===null?'Por completar':formatHours(j.worked)} · Pausas no computables: {formatHours(j.breakHours)} · Extra: {formatHours(j.overtime)}</p>{j.warnings.map((w)=><p key={w} className="mt-1 text-amber-700">{w}</p>)}</div>)}
    {!journeys.length&&<p className="text-sm text-gray-500">No hay jornadas registradas en esta fecha.</p>}
    {!admin&&!current&&journeys.length>0&&<><label className="block text-sm text-gray-600">Observaciones<textarea maxLength={1000} value={note} onChange={(e)=>setNote(e.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 p-3" placeholder="Si hay una diferencia, explica qué debe revisarse." /></label><div className="flex flex-wrap gap-3"><button disabled={busy||journeys.some((j)=>j.worked===null)} onClick={()=>void respond('accepted')} className="rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-40">Estoy de acuerdo</button><button disabled={busy||note.trim().length<3} onClick={()=>void respond('disputed')} className="rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 disabled:opacity-40">Reportar diferencia</button></div></>}
    <details><summary className="cursor-pointer text-sm font-semibold text-gray-600">Historial de respuestas ({bundle.reviews.length})</summary><ul className="mt-3 space-y-3">{bundle.reviews.map((r)=><li key={r.id} className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600"><p>{time(r.created_at)} · {r.decision==='accepted'?'Aceptada':'Disputada'} · {r.fingerprint===bundle.fingerprint?'Versión actual':'Versión anterior'}</p><p className="mt-1">{r.note}</p><code className="mt-1 block break-all">{r.fingerprint}</code></li>)}</ul></details></>}
  </section>;
}
