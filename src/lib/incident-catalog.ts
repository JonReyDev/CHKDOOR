export type CatalogIncidentCode =
  | "HE1" | "HE2" | "HE3" | "HE4" | "HE5" | "TRAB" | "PCS" | "PSS"
  | "ATRB" | "ATRY" | "ENFG" | "INC" | "MAT" | "VAC" | "FINJ" | "CAST" | "RET" | "L140" | "DFT";

export type IncidentCatalogEntry = {
  code: CatalogIncidentCode;
  description: string;
  unit: "Horas" | "Días";
  imssType: "Ausencia" | "Incapacidad" | "Vacaciones" | null;
  salaryPercent: number;
  deductsSeventhDay: boolean;
};

// Informational payroll attributes supplied by the customer. They do not
// calculate wages, IMSS contributions, or statutory entitlements.
export const INCIDENT_CATALOG: IncidentCatalogEntry[] = [
  ...([1, 2, 3, 4, 5] as const).map((n) => ({ code: `HE${n}` as CatalogIncidentCode, description: `Horas extras ${n}`, unit: "Horas" as const, imssType: null, salaryPercent: 0, deductsSeventhDay: false })),
  { code: "TRAB", description: "Días trabajados", unit: "Días", imssType: null, salaryPercent: 100, deductsSeventhDay: true },
  { code: "PCS", description: "Permiso con goce de sueldo", unit: "Días", imssType: null, salaryPercent: 100, deductsSeventhDay: true },
  { code: "PSS", description: "Permiso sin goce de sueldo", unit: "Días", imssType: "Ausencia", salaryPercent: 0, deductsSeventhDay: false },
  { code: "ATRB", description: "Accidente de trabajo", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "ATRY", description: "Accidente de trayecto", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "ENFG", description: "Enfermedad general / accidente fuera del trabajo", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "INC", description: "Incapacidad pagada por la empresa", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "MAT", description: "Incapacidad por maternidad", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "VAC", description: "Vacaciones a pagar", unit: "Días", imssType: "Vacaciones", salaryPercent: 0, deductsSeventhDay: false },
  { code: "FINJ", description: "Falta injustificada", unit: "Días", imssType: "Ausencia", salaryPercent: 0, deductsSeventhDay: true },
  { code: "CAST", description: "Día de castigo", unit: "Días", imssType: "Ausencia", salaryPercent: 0, deductsSeventhDay: true },
  { code: "RET", description: "Retardo", unit: "Horas", imssType: null, salaryPercent: 0, deductsSeventhDay: false },
  { code: "L140", description: "Licencia 140 Bis", unit: "Días", imssType: "Incapacidad", salaryPercent: 0, deductsSeventhDay: false },
  { code: "DFT", description: "Día festivo trabajado", unit: "Días", imssType: null, salaryPercent: 100, deductsSeventhDay: true },
];

export const INCIDENT_CATALOG_BY_CODE = Object.fromEntries(INCIDENT_CATALOG.map((entry) => [entry.code, entry])) as Record<CatalogIncidentCode, IncidentCatalogEntry>;
