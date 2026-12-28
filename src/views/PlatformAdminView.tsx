import { useEffect, useState } from 'react';
import { Building2, Users, CreditCard, ShieldCheck, Search, LogOut, ArrowLeft, MessageCircle } from 'lucide-react';
import { getFunctionErrorMessage, supabase } from '@/lib/supabase';

type Access = { active: boolean; premium: boolean; status: string; plan_id?: string; seats: number; paid_until?: string };
type TrialSummary = { starts_at: string; ends_at: string } | null;
type LatestSubscription = { status: string; payment_method: string; created_at: string; monthly_amount: number } | null;
type LatestPayment = { status: string; amount: number; period_end: string; provider_updated_at: string } | null;
type Company = { id: string; name: string; owner_email: string; contact_email?: string; active_employees: number; entitlement: Access; archived_at?: string; created_at: string; registration_status?: string; requested_plan?: string; trial: TrialSummary; latest_subscription: LatestSubscription; latest_payment: LatestPayment };
type Overview = { total: number; summary: { companies: number; employees: number; paid: number; trialing: number; converted: number; suspended: number }; companies: Company[] };
type Detail = {
 organization: { id: string; name: string; time_zone: string };
 entitlement: Access;
 registration: { plan_id: string; employee_count: number; status: string; contact_email: string; contact_phone?: string } | null;
 members: { email: string; role: string }[];
 subscriptions: { id: string; plan_id: string; seats: number; monthly_amount: number; payment_method?: string; status: string; created_at: string }[];
 payments: { provider_payment_id: string; amount: number; status: string; period_end: string }[];
 audit: { id: string; action: string; reason: string; created_at: string; actor_email?: string }[];
};
const labels: Record<string,string> = { confirm_spei:'Pago manual confirmado (histórico)',cancel_spei_request:'Solicitud de pago manual cancelada (histórica)',support_enter:'Entrada en modo soporte',support_exit:'Salida de modo soporte',paid:'Pagado',trial:'Prueba gratis',trial_expired:'Prueba finalizada',manual:'Acceso de cortesía',legacy:'Acceso anterior',unpaid:'Sin periodo vigente',suspended:'Suspendido',grant_access:'Otorgar cortesía',revoke_access:'Revocar cortesía',suspend:'Suspender servicio',restore:'Restaurar servicio',confirm_registration:'Confirmar solicitud comercial',pending:'Pendiente',confirmed:'Confirmada',authorized:'Renovación autorizada',paused:'Pausada',cancelled:'Cancelada',creating:'Creación pendiente',failed:'Fallida',approved:'Aprobado',refunded:'Reembolsado',charged_back:'Contracargo',owner:'Propietario',admin:'Administrador',manager:'Responsable',viewer:'Consulta' };
const date = (value?: string) => value ? new Date(value).toLocaleString('es-MX') : '—';
function trialSummary(trial: TrialSummary) {
 if(!trial)return 'Sin prueba registrada';
 const duration=Math.max(0,Math.round((Date.parse(trial.ends_at)-Date.parse(trial.starts_at))/86_400_000));
 const remaining=Math.ceil((Date.parse(trial.ends_at)-Date.now())/86_400_000);
 return remaining>0?`${duration} días · quedan ${remaining} · vence ${date(trial.ends_at)}`:`${duration} días · terminó ${date(trial.ends_at)}`;
}
function purchaseSummary(company: Company) {
 if(company.entitlement.status==='paid')return 'Pago vigente';
 if(company.latest_payment?.status==='approved')return 'Pagó · periodo vencido';
 if(company.latest_payment?.status==='pending')return 'Cobro pendiente';
 if(company.latest_payment?.status==='rejected')return 'Cobro rechazado';
 switch(company.latest_subscription?.status){
  case 'creating':case 'pending':return 'Contratación iniciada · pendiente';
  case 'authorized':return 'Renovación autorizada';
  case 'paused':return 'Suscripción pausada';
  case 'cancelled':return 'Contratación cancelada';
  case 'failed':return 'Contratación fallida';
  default:return 'Sin contratación registrada';
 }
}
const money = (value: number) => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value);
const field = 'mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm';
export default function PlatformAdminView({ email, onSignOut, onEnterSupport }: { email?: string; onSignOut: () => Promise<void>; onEnterSupport: (session: { organizationId: string; organizationName: string; expiresAt: string }) => void }) {
 useEffect(() => { const previous = document.title; document.title = 'Administración · CHKDOOR'; return () => { document.title = previous; }; }, []);
 const [overview,setOverview] = useState<Overview|null>(null);
 const [query,setQuery] = useState(''); const [search,setSearch] = useState(''); const [filter,setFilter] = useState(''); const [page,setPage] = useState(0);
 const [selected,setSelected] = useState(''); const [detail,setDetail] = useState<Detail|null>(null);
 const [loading,setLoading] = useState(true); const [error,setError] = useState(''); const [detailError,setDetailError] = useState(''); const [revision,setRevision] = useState(0);
 const [action,setAction] = useState('grant_access'); const [reason,setReason] = useState(''); const plan='empresa'; const [seats,setSeats] = useState(25); const [ends,setEnds] = useState('');
 const [confirm,setConfirm] = useState(false); const [busy,setBusy] = useState(false); const [notice,setNotice] = useState('');
 const [supportReason,setSupportReason]=useState(''); const [supportBusy,setSupportBusy]=useState(false); const [supportError,setSupportError]=useState('');
 const [whatsappPin,setWhatsappPin] = useState(''); const [whatsappBusy,setWhatsappBusy] = useState(false); const [whatsappNotice,setWhatsappNotice] = useState('');
 useEffect(() => {
  let cancelled=false; setLoading(true); setError('');
  void supabase.rpc('platform_companies',{search_text:search,access_filter:filter,page_number:page}).then(({data,error:queryError})=>{
   if(cancelled)return;
   if(queryError){setError(queryError.message);setOverview(null);}else setOverview(data);
   setLoading(false);
  });
  return ()=>{cancelled=true;};
 },[search,filter,page,revision]);
 useEffect(() => {
  if(!selected)return;
  let cancelled=false; setDetailError('');
  void supabase.rpc('platform_company_detail',{target_org:selected}).then(({data,error:queryError})=>{
   if(cancelled)return;
   if(queryError){setDetailError(queryError.message);setDetail(null);}else setDetail(data);
  });
  return ()=>{cancelled=true;};
 },[selected,revision]);
 function openCompany(company: Company){setSelected(company.id);setDetail(null);setReason('');setConfirm(false);setNotice('');setSupportReason('');setSupportError('');setSeats(Math.max(company.active_employees,1));}
 async function enterSupport(){
  if(!detail||detail.organization.id!==selected||supportReason.trim().length<5)return;
  setSupportBusy(true);setSupportError('');
  const {data,error:supportRpcError}=await supabase.rpc('platform_start_support',{target_org:selected,support_reason:supportReason.trim()});
  setSupportBusy(false);
  if(supportRpcError||!data){setSupportError(supportRpcError&&/platform_start_support|schema cache/i.test(supportRpcError.message)?'Falta correr el SQL de modo soporte en Supabase (chkdor-sql-modo-soporte.sql).':supportRpcError?.message??'No se pudo entrar en modo soporte.');return;}
  onEnterSupport({organizationId:data.organization_id,organizationName:data.organization_name,expiresAt:data.expires_at});
 }
 async function applyAction(){
  if(!confirm||!detail||detail.organization.id!==selected)return;
  setBusy(true);setNotice('');setDetailError('');
  try{
   const expires=action==='grant_access' ? new Date(ends) : null;
   if(expires&&!Number.isFinite(expires.getTime()))throw new Error('Selecciona una fecha válida.');
   const {error:actionError}=await supabase.rpc('platform_manage_company',{target_org:selected,requested_action:action,action_reason:reason.trim(),requested_plan:action==='grant_access'?plan:null,requested_seats:action==='grant_access'?seats:null,expires_at:expires?.toISOString()??null});
   if(actionError)throw new Error(actionError.message);
   setConfirm(false);setReason('');setNotice('Cambio guardado en el historial de administración.');setRevision(value=>value+1);window.dispatchEvent(new Event('billing-updated'));
  }catch(cause){setDetailError(cause instanceof Error?cause.message:'No se pudo guardar el cambio.');}
  finally{setBusy(false);}
 }
 async function registerWhatsAppSender(){
  if(!/^\d{6}$/.test(whatsappPin))return;
  setWhatsappBusy(true);setWhatsappNotice('');
  try{
   const {data,error:invokeError}=await supabase.functions.invoke('whatsapp-send-welcome',{body:{action:'register',pin:whatsappPin}});
   setWhatsappNotice(invokeError?await getFunctionErrorMessage(invokeError):`${data.message}${data.code?` Código ${data.code}${data.subcode?` / ${data.subcode}`:''}.`:''}`);
  }catch{setWhatsappNotice('No se pudo confirmar el registro. Comprueba el estado del número en Meta antes de volver a intentarlo.');}
  finally{setWhatsappPin('');setWhatsappBusy(false);}
 }
 return <div className="min-h-screen bg-slate-50 text-slate-900">
  <header className="border-b bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5"><div className="flex items-center gap-3"><span className="rounded-2xl bg-teal-50 p-3 text-teal-700"><ShieldCheck className="h-7 w-7"/></span><div><p className="text-xs font-bold uppercase tracking-widest text-teal-700">CHKDOOR</p><h1 className="text-xl font-bold">Administración de la plataforma</h1></div></div><div className="flex flex-wrap items-center gap-4 text-sm"><span className="text-gray-500">{email}</span><a href="/login?empresa=1" className="inline-flex items-center gap-1 text-teal-700"><ArrowLeft className="h-4 w-4"/>Mi empresa</a><button onClick={()=>void onSignOut()} className="inline-flex items-center gap-1"><LogOut className="h-4 w-4"/>Salir</button></div></div></header>
  <main className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6">
   <p className="text-sm text-gray-600">Administra clientes, contratación y acceso al servicio. Las cortesías se registran por separado de los pagos reales.</p>
   <section className="rounded-2xl border bg-white p-5 sm:p-6">
    <div className="flex items-start gap-3"><MessageCircle className="mt-1 h-5 w-5 shrink-0 text-teal-700"/><div className="min-w-0 flex-1">
     <h2 className="font-semibold">Registrar el remitente compartido de WhatsApp</h2>
     <p className="mt-1 text-sm text-gray-600">Operación global protegida por el rol de administrador de plataforma. Ingresa el PIN de verificación en dos pasos de seis dígitos; no se guarda en CHKDor.</p>
     <form className="mt-3 flex flex-wrap gap-2" onSubmit={event=>{event.preventDefault();void registerWhatsAppSender();}}>
      <input aria-label="PIN de registro de WhatsApp" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required value={whatsappPin} onChange={event=>setWhatsappPin(event.target.value.replace(/\D/g,''))} placeholder="PIN de 6 dígitos" className="rounded-xl border border-gray-200 px-3 py-2"/>
      <button type="submit" disabled={whatsappBusy||whatsappPin.length!==6} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{whatsappBusy?'Registrando…':'Registrar en Meta'}</button>
     </form>
     {whatsappNotice&&<p role="status" className="mt-3 text-sm text-gray-700">{whatsappNotice}</p>}
    </div></div>
   </section>
   {overview&&<div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">{[[Building2,'Empresas',overview.summary.companies],[Users,'Colaboradores activos',overview.summary.employees],[CreditCard,'Pagos vigentes',overview.summary.paid],[CreditCard,'En prueba',overview.summary.trialing],[CreditCard,'Compra aprobada',overview.summary.converted],[ShieldCheck,'Suspendidas',overview.summary.suspended]].map(([Icon,label,value])=>{const MetricIcon=Icon as typeof Building2;return <div key={String(label)} className="rounded-2xl border bg-white p-5"><MetricIcon className="mb-3 h-5 w-5 text-teal-700"/><p className="text-3xl font-bold">{String(value)}</p><p className="mt-1 text-xs text-gray-500">{String(label)}</p></div>;})}</div>}
   <section className="rounded-2xl border bg-white p-4 sm:p-6"><div className="mb-5 flex flex-wrap items-end justify-between gap-4"><form onSubmit={event=>{event.preventDefault();setSearch(query.trim());setPage(0);}} className="flex min-w-0 flex-1 items-end gap-2"><label className="min-w-0 flex-1 text-sm">Buscar empresa o correo<input className={field} value={query} onChange={event=>setQuery(event.target.value)} maxLength={120} placeholder="Nombre de empresa o correo"/></label><button aria-label="Buscar empresas" className="rounded-xl bg-teal-700 p-3 text-white"><Search className="h-5 w-5"/></button></form><label className="text-sm">Acceso<select className={field} value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}><option value="">Todos</option>{['paid','trial','trial_expired','manual','legacy','unpaid','suspended'].map(status=><option key={status} value={status}>{labels[status]}</option>)}</select></label><button onClick={()=>setRevision(value=>value+1)} disabled={loading} className="rounded-xl border px-4 py-2.5 text-sm">Actualizar</button></div>
    {error&&<p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
    {loading?<p role="status" className="py-8 text-sm text-gray-500">Cargando empresas…</p>:<><div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="border-b text-xs text-gray-500"><tr>{['Empresa','Alta','Propietario','Colaboradores','Prueba','Compra / acceso',''].map((label,index)=><th className="px-3 py-3" key={index}>{label}</th>)}</tr></thead><tbody>{overview?.companies.map(company=><tr key={company.id} className={`border-b last:border-0 ${selected===company.id?'bg-teal-50':''}`}><td className="px-3 py-4 font-semibold">{company.name}{company.archived_at&&<span className="mt-1 block text-xs font-normal text-gray-500">Archivada</span>}</td><td className="px-3 py-4 text-gray-600">{date(company.created_at)}</td><td className="px-3 py-4 text-gray-600">{company.owner_email}</td><td className="px-3 py-4">{company.active_employees}</td><td className="px-3 py-4 text-xs text-gray-600">{trialSummary(company.trial)}</td><td className="px-3 py-4"><span className={`rounded-full px-2.5 py-1 text-xs ${company.entitlement.status==='paid'?'bg-teal-50 text-teal-800':company.latest_payment?.status==='rejected'?'bg-red-50 text-red-700':'bg-amber-50 text-amber-800'}`}>{purchaseSummary(company)}</span><span className="mt-1 block text-xs text-gray-500">{labels[company.entitlement.status]??company.entitlement.status}{company.latest_subscription?.payment_method==='mercadopago'?' · Mercado Pago':''}</span></td><td className="px-3 py-4"><button disabled={busy} onClick={()=>openCompany(company)} className="font-semibold text-teal-700">Administrar</button></td></tr>)}</tbody></table></div>{overview?.companies.length===0&&<p className="py-8 text-center text-sm text-gray-500">No hay empresas con esos criterios.</p>}<div className="mt-4 flex items-center justify-between gap-3 text-sm"><p>{overview?.total??0} empresas · Página {page+1}</p><div className="flex gap-3"><button disabled={page===0} onClick={()=>setPage(value=>value-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Anterior</button><button disabled={(page+1)*25>=(overview?.total??0)} onClick={()=>setPage(value=>value+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Siguiente</button></div></div></>}
   </section>
   {selected&&<section className="rounded-2xl border bg-white p-5 sm:p-6" aria-label="Detalle de empresa">
    {!detail&&!detailError&&<p role="status">Cargando detalle…</p>}
    {detail&&<><h2 className="text-xl font-bold">{detail.organization.name}</h2><p className="mt-2 text-sm text-gray-600">{labels[detail.entitlement.status]} · {detail.entitlement.plan_id??'Paquete anterior'} · {detail.entitlement.status==='legacy'?'Sin cupo contratado':`${detail.entitlement.seats} colaboradores de cupo`}{detail.entitlement.paid_until?` · Vigente hasta ${date(detail.entitlement.paid_until)}`:''}</p><p className="mt-1 text-sm text-gray-600">Prueba inicial: {trialSummary(overview?.companies.find((company)=>company.id===selected)?.trial??null)}</p>
     {detail.registration&&<p className="mt-3 text-sm text-gray-600">Solicitud: {detail.registration.plan_id} · {detail.registration.employee_count} colaboradores · {labels[detail.registration.status]??detail.registration.status}. Contacto: {detail.registration.contact_email}{detail.registration.contact_phone?` · ${detail.registration.contact_phone}`:''}</p>}
     <form onSubmit={event=>{event.preventDefault();void enterSupport();}} className="mt-6 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h3 className="font-semibold">Entrar en modo soporte</h3>
      <p className="text-sm text-gray-600">Abre la app de esta empresa como su administrador para solucionar problemas. Dura 2 horas, se ve un aviso amarillo mientras estés dentro y la entrada y la salida quedan en el historial. No te vuelves miembro de la empresa.</p>
      <label className="block text-sm">Motivo del soporte<textarea required minLength={5} maxLength={1000} disabled={supportBusy} className={field} value={supportReason} onChange={event=>setSupportReason(event.target.value)} placeholder="Qué problema vas a solucionar"/></label>
      <button disabled={supportBusy||supportReason.trim().length<5} className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-amber-950 disabled:opacity-50">{supportBusy?'Entrando…':'Entrar a esta empresa'}</button>
      {supportError&&<p role="alert" className="text-sm text-red-700">{supportError}</p>}
     </form>
     <div className="mt-6 grid gap-6 lg:grid-cols-2"><div><h3 className="font-semibold">Accesos de la empresa</h3><ul className="mt-2 space-y-2 text-sm text-gray-600">{detail.members.map(member=><li key={member.email}>{member.email} · {labels[member.role]??member.role}</li>)}</ul><h3 className="mt-6 font-semibold">Contrataciones</h3>{detail.subscriptions.length===0?<p className="mt-2 text-sm text-gray-500">Sin contrataciones registradas.</p>:detail.subscriptions.map(subscription=><p key={subscription.id} className="mt-2 text-sm text-gray-600">{subscription.plan_id} · {subscription.seats} colaboradores · {money(subscription.monthly_amount)}/mes · {subscription.payment_method==='spei'?'Histórico · pago manual':`${subscription.payment_method==='mercadopago'?'Mercado Pago · ':''}${labels[subscription.status]??subscription.status}`}</p>)}<h3 className="mt-6 font-semibold">Últimos pagos</h3>{detail.payments.length===0?<p className="mt-2 text-sm text-gray-500">Sin pagos registrados. Una cortesía o solicitud confirmada no acredita un cobro.</p>:<ul className="mt-2 space-y-2 text-sm text-gray-600">{detail.payments.map(payment=><li key={payment.provider_payment_id}>{money(payment.amount)} · {labels[payment.status]??payment.status} · Periodo hasta {date(payment.period_end)}</li>)}</ul>}</div>
     <div><form onSubmit={event=>{event.preventDefault();setConfirm(true);}} className="space-y-4 rounded-2xl bg-slate-50 p-5"><h3 className="font-semibold">Administrar servicio</h3><label className="block text-sm">Acción<select disabled={busy||confirm} className={field} value={action} onChange={event=>setAction(event.target.value)}>{['grant_access','revoke_access','suspend','restore','confirm_registration'].map(value=><option key={value} value={value}>{labels[value]}</option>)}</select></label>
      {action==='grant_access'&&<><label className="block text-sm">Plan<select disabled className={field} value="empresa"><option value="empresa">CHKDor · todas las funciones</option></select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Colaboradores<input required disabled={busy||confirm} className={field} type="number" min={1} max={100000} value={seats} onChange={event=>setSeats(Number(event.target.value))}/></label><label className="text-sm">Finaliza (hora local)<input required disabled={busy||confirm} className={field} type="datetime-local" value={ends} onChange={event=>setEnds(event.target.value)}/></label></div><p className="text-xs text-gray-500">La cortesía no genera pagos ni facturas y no sustituye un periodo ya pagado. Máximo un año.</p></>}
      {action==='suspend'&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Bloquea nuevas entradas y funciones del paquete. Se pueden terminar jornadas abiertas y consultar el historial. Los periodos pagados permanecen en el historial.</p>}
      {action==='revoke_access'&&<p className="text-xs text-gray-500">Retira solo la cortesía. Un periodo pagado o el acceso anterior pueden seguir vigentes; suspende el servicio para bloquearlo.</p>}
      {action==='confirm_registration'&&<p className="text-xs text-gray-500">Actualiza el seguimiento comercial. No acredita un pago ni activa el servicio.</p>}
      <label className="block text-sm">Motivo<textarea required minLength={5} maxLength={1000} disabled={busy||confirm} className={field} value={reason} onChange={event=>setReason(event.target.value)} placeholder="Motivo del cambio para el historial"/></label>
      {!confirm?<button className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">Revisar cambio</button>:<div className="rounded-xl border border-teal-200 bg-white p-4 text-sm"><p>Confirmar <strong>{labels[action]}</strong> para <strong>{detail.organization.name}</strong>{action==='grant_access'?` · ${plan}, ${seats} colaboradores, hasta ${date(new Date(ends).toISOString())}`:''}.</p><p className="mt-2 break-words text-gray-600">{reason}</p><div className="mt-3 flex gap-3"><button type="button" onClick={()=>void applyAction()} disabled={busy} className="rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white disabled:opacity-50">{busy?'Guardando…':'Confirmar cambio'}</button><button type="button" disabled={busy} onClick={()=>setConfirm(false)}>Volver</button></div></div>}
     </form></div></div>
     <h3 className="mt-7 font-semibold">Historial de administración</h3>{detail.audit.length===0?<p className="mt-2 text-sm text-gray-500">Sin cambios administrativos registrados.</p>:<ul className="mt-3 space-y-3">{detail.audit.map(entry=><li key={entry.id} className="rounded-xl border p-3 text-sm"><p className="font-medium">{labels[entry.action]??entry.action} · {date(entry.created_at)}</p><p className="mt-1 break-words text-gray-600">{entry.reason}</p><p className="mt-1 text-xs text-gray-500">{entry.actor_email??'Administrador'}</p></li>)}</ul>}
    </>}
    {detailError&&<p role="alert" className="mt-4 text-sm text-red-700">{detailError}</p>}{notice&&<p role="status" className="mt-4 text-sm text-teal-700">{notice}</p>}
   </section>}
  </main>
 </div>;
}
