export const PLANS = [
  {
    id: "basico",
    name: "Básico",
    price: "$29",
    note: "MXN por colaborador / mes",
    items: ["Checada por WhatsApp", "Bitácora de asistencia", "Hasta 25 colaboradores"],
    featured: false,
  },
  {
    id: "empresa",
    name: "Empresa",
    price: "$45",
    note: "MXN por colaborador / mes",
    items: [
      "Todo lo de Básico",
      "Horas extra LFT y reporte ISR",
      "Buzón de solicitudes",
      "Exportación CSV, Excel y PDF",
    ],
    featured: true,
  },
  {
    id: "corporativo",
    name: "Corporativo",
    price: "A medida",
    note: "Más de 250 colaboradores",
    items: ["Múltiples sedes", "Soporte prioritario", "Integración con tu nómina"],
    featured: false,
  },
];

