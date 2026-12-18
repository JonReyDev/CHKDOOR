export type AttendanceDocumentHeader = {
  legalName: string;
  rfc: string;
  imssEmployerRegistration: string;
  workCenterName: string;
  workCenterAddress: string;
  startDate: string;
  endDate: string;
};

const detailHeadings = [
  "Fecha (AAAA-MM-DD)",
  "Nombre completo",
  "Identificador único",
  "CURP",
  "Puesto",
  "Área / cuadrilla",
  "Entrada",
  "Salida",
  "Inicio descanso",
  "Fin descanso",
  "Tipo de jornada",
  "Horas de jornada",
  "Horas efectivas",
  "Incidencia",
  "Observaciones del sistema",
  "Evidencia del registro",
  "Correcciones: anterior -> nuevo; quién; cuándo",
];

export function buildAttendanceDocumentRows(header: AttendanceDocumentHeader, details: string[][]) {
  return [
    ["REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO"],
    ["Razón social", header.legalName],
    ["RFC del patrón", header.rfc],
    ["Registro patronal ante el IMSS", header.imssEmployerRegistration],
    ["Centro de trabajo", header.workCenterName],
    ["Domicilio del centro", header.workCenterAddress],
    ["Periodo", `Del ${header.startDate} al ${header.endDate}`],
    ["Evidencia electrónica", "Se identifica el origen y el ID del mensaje o la persona que hizo la captura manual; no es una firma electrónica certificada."],
    [],
    detailHeadings,
    ...details,
  ];
}

export function isMexicanRfc(value: string) {
  return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(value.trim().toUpperCase());
}

export function attendanceIncidentCode(types: string[], hasAttendance: boolean, late: boolean, scheduled: boolean) {
  const catalogCode = types.find((type) => /^(HE[1-5]|TRAB|PCS|PSS|ATRB|ATRY|ENFG|INC|MAT|VAC|FINJ|CAST|RET|L140|DFT)$/.test(type));
  if (catalogCode) return catalogCode;
  if (types.includes("vacation")) return "VACACIONES";
  if (types.includes("sick_leave")) return "INCAPACIDAD";
  if (types.includes("permission")) return "PERMISO";
  if (types.some((type) => ["missing_check_in", "missing_check_out", "early_departure"].includes(type))) return "FALTA";
  if (types.includes("late_arrival") || late) return "RETARDO";
  if (types.includes("other")) return "OTRA";
  if (hasAttendance || types.length) return "ASISTENCIA";
  return scheduled ? "FALTA" : "DESCANSO";
}

export function formatReportTime(value: string | null | undefined, timeZone: string) {
  if (!value) return "Sin registro";
  return new Intl.DateTimeFormat("es-MX", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}

export type BreakPunch = { type: "break_start" | "break_end"; timestamp: string };

export function formatBreakSpans(punches: BreakPunch[], timeZone: string) {
  const spans: Array<{ start: string; end: string }> = [];
  let openStart: string | undefined;
  for (const punch of [...punches].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))) {
    if (punch.type === "break_start") {
      if (openStart) spans.push({ start: formatReportTime(openStart, timeZone), end: "Sin registro" });
      openStart = punch.timestamp;
    } else if (openStart) {
      spans.push({ start: formatReportTime(openStart, timeZone), end: formatReportTime(punch.timestamp, timeZone) });
      openStart = undefined;
    }
  }
  if (openStart) spans.push({ start: formatReportTime(openStart, timeZone), end: "Sin registro" });
  return {
    starts: spans.map((span) => span.start).join("; ") || "No aplica",
    ends: spans.map((span) => span.end).join("; ") || "No aplica",
  };
}

export function csvCell(value: unknown) {
  return `"${String(value ?? "").replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
}

export const attendanceDocumentHeadings = detailHeadings;

const detailKeys = [
  "fecha",
  "nombreCompleto",
  "identificadorUnico",
  "curp",
  "puesto",
  "areaCuadrilla",
  "entrada",
  "salida",
  "inicioDescanso",
  "finDescanso",
  "tipoJornada",
  "horasJornada",
  "horasEfectivas",
  "incidencia",
  "observacionesSistema",
  "evidenciaRegistro",
  "correcciones",
] as const;

const evidenceNote =
  "Se identifica el origen y el ID del mensaje o la persona que hizo la captura manual; no es una firma electrónica certificada.";

// Mismo documento formal que el CSV por centro, en JSON estructurado para
// entregar a la Autoridad (Disposición Séptima V, DOF 16/12/2026).
export function buildAttendanceDocumentJson(
  header: AttendanceDocumentHeader,
  details: string[][],
  generatedAt: string = new Date().toISOString(),
) {
  return {
    documento: "REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO",
    fundamento: "Registro Electrónico de la Jornada Laboral (DOF 16/12/2026, nota 5807804)",
    generadoEn: generatedAt,
    patron: {
      razonSocial: header.legalName,
      rfc: header.rfc,
      registroPatronalImss: header.imssEmployerRegistration,
    },
    centroDeTrabajo: {
      nombre: header.workCenterName,
      domicilio: header.workCenterAddress,
    },
    periodo: {
      desde: header.startDate,
      hasta: header.endDate,
    },
    evidenciaElectronica: evidenceNote,
    columnas: [...detailHeadings],
    totalRegistros: details.length,
    registros: details.map((detail) =>
      Object.fromEntries(detailKeys.map((key, index) => [key, detail[index] ?? ""])),
    ),
  };
}

export function serializeAttendanceDocumentJson(
  header: AttendanceDocumentHeader,
  details: string[][],
  generatedAt?: string,
) {
  return JSON.stringify(buildAttendanceDocumentJson(header, details, generatedAt), null, 2);
}

// --- PDF formal del mismo documento, sin dependencias nuevas ---
// Oficio horizontal (14 x 8.5 in) para que las 17 columnas del registro
// quepan legibles; el texto largo (evidencia, correcciones) se ajusta y
// las filas pueden continuar en la página siguiente sin truncarse.

const pdfColumnWidths = [54, 88, 46, 84, 56, 48, 36, 36, 42, 42, 42, 40, 40, 54, 70, 92, 66];
const pdfPageWidth = 1008;
const pdfPageHeight = 612;
const pdfMargin = 36;
const pdfLineHeight = 7.5;
const pdfBottomLimit = 48;

function wrapPdfText(value: string, width: number, fontSize: number, bold = false) {
  const maxChars = Math.max(4, Math.floor((width - 4) / (fontSize * (bold ? 0.56 : 0.53))));
  const lines: string[] = [];
  for (const paragraph of String(value ?? "").split(/\r?\n/)) {
    let current = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const chunks: string[] = [];
      for (let index = 0; index < word.length; index += maxChars) {
        chunks.push(word.slice(index, index + maxChars));
      }
      for (const chunk of chunks) {
        if (!current) current = chunk;
        else if (`${current} ${chunk}`.length <= maxChars) current = `${current} ${chunk}`;
        else {
          lines.push(current);
          current = chunk;
        }
      }
    }
    lines.push(current);
  }
  return lines.length ? lines : [""];
}

const winAnsiExtra: Record<string, number> = {
  "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94,
  "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99,
};

function pdfEscape(value: string) {
  let escaped = "";
  for (const char of String(value ?? "")) {
    const code = winAnsiExtra[char] ?? char.codePointAt(0) ?? 63;
    if (char === "(" || char === ")" || char === "\\") escaped += `\\${char}`;
    else if (code >= 32 && code <= 126) escaped += char;
    else if (code >= 160 && code <= 255) escaped += `\\${code.toString(8).padStart(3, "0")}`;
    else if (code >= 128 && code <= 159) escaped += `\\${code.toString(8).padStart(3, "0")}`;
    else escaped += "?";
  }
  return escaped;
}

export function buildAttendanceDocumentPdf(header: AttendanceDocumentHeader, details: string[][]) {
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = pdfPageHeight - pdfMargin;

  const text = (value: string, x: number, baseline: number, size = 8, bold = false) => {
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${baseline.toFixed(1)} Td (${pdfEscape(value)}) Tj ET`);
  };
  const wrappedText = (value: string, x: number, width: number, size = 8, bold = false) => {
    for (const line of wrapPdfText(value, width, size, bold)) {
      y -= size + 2.5;
      text(line, x, y, size, bold);
    }
  };

  const headingLines = detailHeadings.map((heading, index) =>
    wrapPdfText(heading, pdfColumnWidths[index], 6, true),
  );
  const headingHeight = Math.max(...headingLines.map((lines) => lines.length)) * pdfLineHeight + 4;

  const drawTableHeading = () => {
    const top = y;
    ops.push(`0.92 g ${pdfMargin} ${(top - headingHeight).toFixed(1)} ${pdfPageWidth - pdfMargin * 2} ${headingHeight.toFixed(1)} re f 0 g`);
    let x = pdfMargin;
    headingLines.forEach((lines, index) => {
      lines.forEach((line, lineIndex) => {
        text(line, x + 2, top - 8 - lineIndex * pdfLineHeight, 6, true);
      });
      x += pdfColumnWidths[index];
    });
    ops.push(`0.6 G 0.5 w ${pdfMargin} ${(top - headingHeight).toFixed(1)} ${pdfPageWidth - pdfMargin * 2} ${headingHeight.toFixed(1)} re S 0 G`);
    y = top - headingHeight;
  };

  const startContinuationPage = () => {
    pages.push(ops);
    ops = [];
    y = pdfPageHeight - pdfMargin;
    text("REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO (continuación)", pdfMargin, y, 10, true);
    y -= 14;
    text(
      `${header.legalName} · RFC ${header.rfc} · ${header.workCenterName} · Del ${header.startDate} al ${header.endDate}`,
      pdfMargin, y, 8,
    );
    y -= 10;
    drawTableHeading();
  };

  // Portada / encabezado del documento (primera página).
  text("REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO", pdfMargin, y, 14, true);
  y -= 16;
  text("Registro Electrónico de la Jornada Laboral (DOF 16/12/2026, nota 5807804)", pdfMargin, y, 9);
  y -= 8;
  const halfWidth = (pdfPageWidth - pdfMargin * 2) / 2 - 8;
  const headerPairs: Array<[string, string]> = [
    ["Razón social", header.legalName],
    ["RFC del patrón", header.rfc],
    ["Registro patronal ante el IMSS", header.imssEmployerRegistration],
    ["Centro de trabajo", header.workCenterName],
  ];
  for (let index = 0; index < headerPairs.length; index += 2) {
    const rowTop = y;
    const left = wrapPdfText(`${headerPairs[index][0]}: ${headerPairs[index][1]}`, halfWidth, 9);
    const right = headerPairs[index + 1]
      ? wrapPdfText(`${headerPairs[index + 1][0]}: ${headerPairs[index + 1][1]}`, halfWidth, 9)
      : [];
    left.forEach((line, lineIndex) => text(line, pdfMargin, rowTop - 11 - lineIndex * 11, 9));
    right.forEach((line, lineIndex) =>
      text(line, pdfMargin + halfWidth + 16, rowTop - 11 - lineIndex * 11, 9),
    );
    y = rowTop - Math.max(left.length, right.length) * 11;
  }
  wrappedText(`Domicilio del centro: ${header.workCenterAddress}`, pdfMargin, pdfPageWidth - pdfMargin * 2, 9);
  wrappedText(
    `Periodo: Del ${header.startDate} al ${header.endDate} · Total de registros: ${details.length}`,
    pdfMargin, pdfPageWidth - pdfMargin * 2, 9,
  );
  wrappedText(`Evidencia electrónica: ${evidenceNote}`, pdfMargin, pdfPageWidth - pdfMargin * 2, 8);
  y -= 8;
  drawTableHeading();

  details.forEach((detail, rowIndex) => {
    const cellsLines = detailKeys.map((_, index) =>
      wrapPdfText(detail[index] ?? "", pdfColumnWidths[index], 6),
    );
    const totalLines = Math.max(...cellsLines.map((lines) => lines.length));
    let offset = 0;
    while (offset < totalLines) {
      const availableLines = Math.floor((y - pdfBottomLimit - 4) / pdfLineHeight);
      if (availableLines < 1) {
        startContinuationPage();
        continue;
      }
      const sliceLines = Math.min(totalLines - offset, availableLines);
      const rowHeight = sliceLines * pdfLineHeight + 4;
      const top = y;
      if (rowIndex % 2 === 1) {
        ops.push(`0.97 g ${pdfMargin} ${(top - rowHeight).toFixed(1)} ${pdfPageWidth - pdfMargin * 2} ${rowHeight.toFixed(1)} re f 0 g`);
      }
      let x = pdfMargin;
      cellsLines.forEach((lines, index) => {
        lines.slice(offset, offset + sliceLines).forEach((line, lineIndex) => {
          text(line, x + 2, top - 8 - lineIndex * pdfLineHeight, 6);
        });
        x += pdfColumnWidths[index];
      });
      ops.push(`0.75 G 0.4 w ${pdfMargin} ${(top - rowHeight).toFixed(1)} ${pdfPageWidth - pdfMargin * 2} ${rowHeight.toFixed(1)} re S 0 G`);
      y = top - rowHeight;
      offset += sliceLines;
      if (offset < totalLines) startContinuationPage();
    }
  });
  if (!details.length) {
    y -= 14;
    text("Sin registros en el periodo.", pdfMargin, y, 9);
  }
  pages.push(ops);

  pages.forEach((pageOps, index) => {
    pageOps.push(
      `BT /F1 7 Tf ${pdfMargin} 24 Td (${pdfEscape(
        `Registro de asistencia · ${header.workCenterName} · Del ${header.startDate} al ${header.endDate}`,
      )}) Tj ET`,
    );
    pageOps.push(
      `BT /F1 7 Tf ${pdfPageWidth - pdfMargin - 90} 24 Td (${pdfEscape(
        `Página ${index + 1} de ${pages.length}`,
      )}) Tj ET`,
    );
  });

  const objects: string[] = [];
  const addObject = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalogId = addObject("");
  const pagesId = addObject("");
  const fontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const boldFontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const pageOps of pages) {
    const stream = pageOps.join("\n");
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pdfPageWidth} ${pdfPageHeight}] ` +
      `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    ));
  }
  const infoId = addObject(
    `<< /Title (${pdfEscape("Registro de asistencia por centro de trabajo")}) ` +
    `/Subject (${pdfEscape(`${header.legalName} · ${header.workCenterName} · ${header.startDate} a ${header.endDate}`)}) >>`,
  );
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf +=
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;
  return Uint8Array.from(pdf, (char) => char.charCodeAt(0));
}
