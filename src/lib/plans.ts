export const INCLUDED_EMPLOYEES = 10;
export const MONTHLY_BASE_PRICE = 249;
export const ADDITIONAL_EMPLOYEE_PRICE = 29;

export function monthlyPrice(employeeCount: number): number {
  const count = Math.max(0, Math.floor(Number.isFinite(employeeCount) ? employeeCount : 0));
  return MONTHLY_BASE_PRICE + Math.max(0, count - INCLUDED_EMPLOYEES) * ADDITIONAL_EMPLOYEE_PRICE;
}

export const PLANS = [
  {
    id: "empresa",
    name: "CHKDor",
    price: "$249",
    note: "MXN al mes · IVA incluido · hasta 10 colaboradores",
    items: [
      "Control de asistencia por WhatsApp y checador",
      "Horarios, turnos y centros de trabajo",
      "Incidencias, vacaciones y horas extra",
      "Reportes, exportación e historial de correcciones",
      "Colaboradores adicionales por $29 MXN al mes cada uno",
    ],
    featured: true,
  },
];
