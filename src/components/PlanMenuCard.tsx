import { useEffect, useState } from "react";
import { ArrowRight, CreditCard, Sparkles } from "lucide-react";
import { PLANS } from "@/lib/plans";
import { supabase } from "@/lib/supabase";

type Entitlement = {
  active: boolean;
  legacy?: boolean;
  manual?: boolean;
  status?: string;
  plan_id?: string;
  seats: number;
  paid_until?: string;
};

export default function PlanMenuCard({
  organizationId,
  onOpenPayments,
}: {
  organizationId: string;
  onOpenPayments: () => void;
}) {
  const [access, setAccess] = useState<Entitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (organizationId === "all") {
        setAccess(null);
        setError(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      const { data, error: queryError } = await supabase.rpc("my_billing_entitlement", { target_org: organizationId });
      if (cancelled) return;
      setAccess(data);
      setError(Boolean(queryError));
      setLoading(false);
    };
    void load();
    window.addEventListener("billing-updated", load);
    return () => {
      cancelled = true;
      window.removeEventListener("billing-updated", load);
    };
  }, [organizationId]);

  const planName = PLANS.find((plan) => plan.id === access?.plan_id)?.name ?? "CHKDor";
  const daysLeft = access?.paid_until
    ? Math.max(0, Math.ceil((Date.parse(access.paid_until) - Date.now()) / 86_400_000))
    : null;
  const trial = access?.manual === true;
  const paid = access?.active === true && !trial && !access.legacy;

  return (
    <section aria-label="Plan contratado" className="mb-4 rounded-2xl border border-teal-100 bg-teal-50/70 p-3.5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-100 text-teal-700">
          {trial ? <Sparkles className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-teal-800">Plan contratado</p>
          {loading ? (
            <p role="status" className="mt-1 text-sm text-gray-500">Consultando…</p>
          ) : error ? (
            <p role="alert" className="mt-1 text-sm text-red-700">No se pudo consultar el plan.</p>
          ) : organizationId === "all" ? (
            <p className="mt-1 text-sm text-gray-600">Selecciona una empresa para ver su plan.</p>
          ) : trial ? (
            <>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">Prueba {planName}</p>
              <p className="mt-1 text-xs text-gray-600">
                {daysLeft === null ? "Vigencia de prueba no disponible." : `Te quedan ${daysLeft} ${daysLeft === 1 ? "día" : "días"} de prueba.`}
              </p>
            </>
          ) : paid ? (
            <>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">Plan {planName}</p>
              <p className="mt-1 text-xs text-gray-600">
                {access.seats} colaboradores{daysLeft === null ? "" : ` · ${daysLeft === 0 ? "Vence hoy" : `Vence en ${daysLeft} ${daysLeft === 1 ? "día" : "días"}`}`}
              </p>
            </>
          ) : access?.legacy ? (
            <>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">Plan anterior</p>
              <p className="mt-1 text-xs text-gray-600">Acceso conservado.</p>
            </>
          ) : access?.status === "suspended" ? (
            <>
              <p className="mt-1 text-sm font-semibold text-gray-900">Servicio suspendido</p>
              <p className="mt-1 text-xs text-gray-600">Contacta a administración.</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm font-semibold text-gray-900">Sin plan activo</p>
              <p className="mt-1 text-xs text-gray-600">Consulta las opciones de pago.</p>
            </>
          )}
        </div>
      </div>
      {!loading && !error && organizationId !== "all" && !access?.legacy && access?.status !== "suspended" && (
        <button
          type="button"
          onClick={onOpenPayments}
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800 hover:text-teal-900 focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          {trial || !paid ? "Hacer pago" : "Ver plan y pagos"} <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </section>
  );
}
