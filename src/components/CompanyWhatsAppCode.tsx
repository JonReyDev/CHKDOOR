import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
export default function CompanyWhatsAppCode({ organizationId }: { organizationId: string }) {
 const [code,setCode]=useState(''); const [error,setError]=useState(false);
 useEffect(()=>{
  let cancelled=false;setCode('');setError(false);
  void supabase.from('organizations').select('whatsapp_code').eq('id',organizationId).single().then(({data,error:queryError})=>{
   if(!cancelled){setError(Boolean(queryError));setCode(data?.whatsapp_code??'');}
  });
  return ()=>{cancelled=true;};
 },[organizationId]);
 if(error)return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No se pudo consultar el código de WhatsApp de la empresa. Recarga para volver a intentar.</p>;
 if(!code)return null;
 return <section className="rounded-2xl border border-teal-100 bg-teal-50 p-4"><h2 className="text-sm font-semibold text-teal-900">Código de esta empresa: <code className="select-all">#{code}</code></h2><p className="mt-2 text-sm leading-6 text-teal-900">Una persona puede usar el mismo teléfono en distintas empresas. Si está activa en varias, debe indicar el código en cada movimiento: <code className="select-all font-semibold">ENTRADA #{code}</code> o <code className="select-all font-semibold">SALIDA #{code}</code>. También aplica a PAUSA, PAUSA LIBRE y REANUDAR. Para solicitar vacaciones envía VACACIONES con el código y agrégalo también a tus respuestas con fechas. Si está activa en una sola empresa, puede seguir enviando los mensajes sin código.</p></section>;
}
