import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { monthlyPrice, PLANS } from "@/lib/plans";

type Registration = { plan_id: string; employee_count: number; status: string };
export default function RegistrationSummary({ organizationId }: { organizationId: string }) {
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void supabase.from("organization_registrations").select("plan_id,employee_count,status").eq("organization_id", organizationId).maybeSingle().then(({ data, error: queryError }) => {
      if (cancelled) return;
      if (queryError) setError("No se pudo consultar la contratación. Intenta recargar la página.");
      else { setRegistration(data); setError(""); }
    });
    return () => { cancelled = true; };
  }, [organizationId]);
  if (error) return <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{error}</p>;
  if (!registration) return null;
  return <section className="rounded-2xl border border-teal-100 bg-teal-50 p-5 sm:p-6">
    <h2 className="font-semibold text-gray-900">Prueba gratuita de 7 días · {PLANS.find((plan) => plan.id === registration.plan_id)?.name}</h2>
    <p className="mt-2 text-sm text-gray-700">{registration.employee_count} colaboradores · La prueba empieza al registrar la empresa.</p>
    <p className="mt-2 text-sm leading-6 text-gray-600">No necesitas registrar una tarjeta y no habrá cargos durante la prueba. Al terminar, no se cobrará automáticamente: el propietario decide si continúa y autoriza el pago mensual de ${monthlyPrice(registration.employee_count).toLocaleString("es-MX")} MXN en Suscripción y pagos.</p>
    <p className="mt-3 text-sm text-gray-600">Siguientes pasos: configura la zona horaria, agrega a tus colaboradores en Empleados y define sus jornadas en Horarios.</p>
  </section>;
}
