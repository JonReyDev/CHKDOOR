import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { PLANS } from "@/lib/plans";

type Registration = { plan_id: string; employee_count: number; status: string; contact_email: string };
export default function RegistrationSummary({ organizationId }: { organizationId: string }) {
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void supabase.from("organization_registrations").select("plan_id,employee_count,status,contact_email").eq("organization_id", organizationId).maybeSingle().then(({ data, error: queryError }) => {
      if (cancelled) return;
      if (queryError) setError("No se pudo consultar la contratación. Intenta recargar la página.");
      else { setRegistration(data); setError(""); }
    });
    return () => { cancelled = true; };
  }, [organizationId]);
  if (error) return <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{error}</p>;
  if (!registration) return null;
  return <section className="rounded-2xl border border-teal-100 bg-teal-50 p-5 sm:p-6">
    <h2 className="font-semibold text-gray-900">Tu paquete · {PLANS.find((plan) => plan.id === registration.plan_id)?.name}</h2>
    <p className="mt-2 text-sm text-gray-700">{registration.employee_count} colaboradores · {registration.status === "confirmed" ? "Contratación confirmada" : registration.status === "cancelled" ? "Solicitud cancelada" : "Solicitud registrada"}</p>
    {registration.status === "pending" && <p className="mt-2 text-sm leading-6 text-gray-600">Recibimos tu solicitud. Consulta Suscripción y pagos para contratar tu paquete o revisar su vigencia. Corporativo requiere cotización; te contactaremos en {registration.contact_email}.</p>}
    <p className="mt-3 text-sm text-gray-600">Siguientes pasos: configura la zona horaria, agrega a tus colaboradores en Empleados y define sus jornadas en Horarios.</p>
  </section>;
}
