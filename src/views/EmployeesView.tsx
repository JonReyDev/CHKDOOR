import { allRows } from '@/lib/query';
import CompanyWhatsAppCode from "@/components/CompanyWhatsAppCode";
import AnimatedModal from "@/components/AnimatedModal";
import { explainDeliveryFailure, immediateDeliveryRetryAllowed } from "@/lib/whatsapp-delivery";
import { useCallback, useEffect, useState } from "react";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { getFunctionErrorMessage, supabase, type Employee } from "@/lib/supabase";
import { formatPhone, isValidMexicanPhone, normalizePhoneNumber } from "@/lib/utils";
import EmployeeFormWithTabs from "@/views/EmployeeForm";
import { UserPlus, UserMinus, Search, Phone, Pencil, Trash2, X, AlertTriangle, MessageCircle, Upload, LoaderCircle, Users, UserRoundCheck, UserRoundX, SlidersHorizontal, ArrowUpRight, BriefcaseBusiness } from "lucide-react";

type EmployeeFlow = "alta" | "baja" | null;
type ImportRow = { name: string; role: string; phone: string; pin: string; active: boolean; row: number; error: string };

function normalizeHeader(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"' && quoted && input[i + 1] === '"') { field += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(field); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field); if (row.some((cell) => cell.trim())) rows.push(row); row = []; field = "";
    } else field += char;
  }
  row.push(field); if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function parseXlsxFirstSheet(files: Record<string, Uint8Array>): string[][] {
  const parse = (path: string) => {
    const data = files[path];
    if (!data) throw new Error(`No se encontró ${path} en el libro.`);
    const xml = new DOMParser().parseFromString(strFromU8(data), "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("El libro de Excel está dañado o tiene un formato no compatible.");
    return xml;
  };
  const workbook = parse("xl/workbook.xml");
  const rels = parse("xl/_rels/workbook.xml.rels");
  const relationId = workbook.querySelector("sheets sheet")?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const target = [...rels.querySelectorAll("Relationship")].find((rel) => rel.getAttribute("Id") === relationId)?.getAttribute("Target");
  if (!target) throw new Error("El libro no contiene una hoja inicial.");
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const parts: string[] = [];
  for (const part of path.split("/")) { if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part); }
  const sheet = parse(parts.join("/"));
  const shared = files["xl/sharedStrings.xml"] ? parse("xl/sharedStrings.xml") : null;
  const strings = shared ? [...shared.querySelectorAll("si")].map((si) => [...si.querySelectorAll("t")].map((t) => t.textContent ?? "").join("")) : [];
  const colIndex = (reference: string) => [...(reference.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "A")].reduce((n, char) => n * 26 + char.charCodeAt(0) - 64, 0) - 1;
  return [...sheet.querySelectorAll("sheetData row")].map((tr) => {
    const row: string[] = [];
    for (const cell of tr.querySelectorAll("c")) {
      const idx = colIndex(cell.getAttribute("r") ?? "A");
      const type = cell.getAttribute("t");
      let value = type === "inlineStr" ? [...cell.querySelectorAll("is t")].map((t) => t.textContent ?? "").join("") : cell.querySelector("v")?.textContent ?? "";
      if (type === "s") value = strings[Number(value)] ?? "";
      row[idx] = value;
    }
    return row.map((value) => value ?? "");
  });
}

export default function EmployeesView({ organizationId, employeeFlow = null }: { organizationId: string; employeeFlow?: EmployeeFlow }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todos" | "activos" | "inactivos">("todos");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Employee | null>(null);
  const [loadError, setLoadError] = useState("");
  const [formIntent, setFormIntent] = useState<EmployeeFlow>("alta");
  const [showImport, setShowImport] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const [sendingWelcome, setSendingWelcome] = useState<string | null>(null);
  const [welcomeFeedback, setWelcomeFeedback] = useState<{
    employeeId: string;
    message: string;
    success: boolean;
    messageId?: string;
    deliveryStatus?: string;
    deliveryErrors?: unknown;
    trackingError?: string;
  } | null>(null);

  useEffect(() => {
    if (employeeFlow === "alta") { setEditing(null); setFormIntent("alta"); setShowForm(true); }
  }, [employeeFlow]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [employees, profiles] = await Promise.all([
        allRows<Employee>((from,to)=>supabase.from("employees").select("id,organization_id,name,phone,pin,active,role,employee_number,department,work_center_id,created_at").eq("organization_id",organizationId).order("name").order("id").range(from,to)),
        allRows<{employee_id:string;details:{laboral?:{departamento?:string}}|null}>((from,to)=>supabase.from("employee_profiles").select("employee_id,details").eq("organization_id",organizationId).order("employee_id").range(from,to)),
      ]);
      const departments = new Map(profiles.map(profile=>[profile.employee_id,profile.details?.laboral?.departamento?.trim()??""]));
      setEmployees(employees.map(employee=>({...employee,department:departments.get(employee.id)||employee.department||""})));
    } catch (cause) {
      setEmployees([]);
      setLoadError(cause instanceof Error ? cause.message : "No se pudieron cargar todos los empleados.");
    } finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void loadEmployees(); }, [loadEmployees]);

  useEffect(() => {
    const messageId = welcomeFeedback?.messageId;
    if (!messageId || welcomeFeedback.trackingError || !["accepted", "sent"].includes(welcomeFeedback.deliveryStatus ?? "")) return;

    let cancelled = false;
    let attempts = 0;
    let timer: number;
    const checkDelivery = async () => {
      attempts += 1;
      const { data, error } = await supabase.from("whatsapp_outbound_messages")
        .select("status,errors")
        .eq("message_id", messageId)
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setWelcomeFeedback((current) => current?.messageId === messageId
          ? { ...current, trackingError: "No se pudo consultar el estado de entrega." }
          : current);
        return;
      }
      if (data?.status) {
        setWelcomeFeedback((current) => current?.messageId === messageId
          ? { ...current, deliveryStatus: data.status, deliveryErrors: data.errors, success: data.status !== "failed" }
          : current);
        if (!["accepted", "sent"].includes(data.status)) return;
      }
      if (attempts < 12) timer = window.setTimeout(checkDelivery, 5000);
    };
    timer = window.setTimeout(checkDelivery, 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [organizationId, welcomeFeedback?.deliveryStatus, welcomeFeedback?.messageId, welcomeFeedback?.trackingError]);

  const activeCount = employees.filter((employee) => employee.active).length;
  const inactiveCount = employees.length - activeCount;
  const filtered = employees.filter((e) => {
    const matchesSearch = e.name.toLowerCase().includes(search.toLowerCase()) || e.phone.includes(search) || e.role.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "todos" || (statusFilter === "activos" ? e.active : !e.active);
    return matchesSearch && matchesStatus;
  });

  async function sendWelcome(employee: Employee) {
    setSendingWelcome(employee.id);
    setWelcomeFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke("whatsapp-send-welcome", {
        body: { employeeId: employee.id, organizationId },
      });
      const message = error
        ? await getFunctionErrorMessage(error)
        : data?.error ?? (data?.sent === true ? "" : "No se pudo enviar la bienvenida.");
      setWelcomeFeedback({
        employeeId: employee.id,
        message,
        success: !error && data?.sent === true,
        messageId: data?.messageId,
        deliveryStatus: data?.sent === true ? "accepted" : undefined,
        trackingError: data?.trackingError,
      });
    } catch (error) {
      setWelcomeFeedback({
        employeeId: employee.id,
        message: await getFunctionErrorMessage(error),
        success: false,
      });
    } finally {
      setSendingWelcome(null);
    }
  }

  function deliveryMessage() {
    if (!welcomeFeedback) return "";
    if (welcomeFeedback.trackingError) return `Meta aceptó la solicitud, pero no se puede confirmar la entrega: ${welcomeFeedback.trackingError}`;
    switch (welcomeFeedback.deliveryStatus) {
      case "accepted": return "Meta aceptó la solicitud; esperando confirmación de entrega.";
      case "sent": return "WhatsApp envió el mensaje; esperando confirmación del destinatario.";
      case "delivered": return "WhatsApp confirmó la entrega al destinatario.";
      case "read": return "WhatsApp confirmó que el destinatario leyó el mensaje.";
      case "failed": return explainDeliveryFailure(welcomeFeedback.deliveryErrors);
      default: return "";
    }
  }

  function exportEmployees() {
    if (loading || loadError) return;
    const csvCell = (value: unknown) => `"${String(value ?? "").replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [
      ["Nombre", "Puesto", "WhatsApp", "Estado"],
      ...filtered.map((employee) => [employee.name, employee.role, employee.phone, employee.active ? "Activo" : "Baja"]),
    ];
    const file = new Blob(["\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `reporte-empleados-${new Date().toLocaleDateString("sv-SE")}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportEmployeeWorkbook() {
    if (loading || loadError) return;
    const xmlEscape = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const headers = ["Nombre", "Puesto", "WhatsApp", "Estado"];
    const rows: unknown[][] = [headers, ...filtered.map((employee) => [employee.name, employee.role, employee.phone, employee.active ? "Activo" : "Baja"])];
    const columnName = (index: number) => { let value = index + 1, name = ""; while (value) { const remainder = (value - 1) % 26; name = String.fromCharCode(65 + remainder) + name; value = Math.floor((value - 1) / 26); } return name; };
    const sheetRows = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join("")}</row>`).join("");
    const files = {
      "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
      "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
      "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Empleados" sheetId="1" r:id="rId1"/></sheets></workbook>`),
      "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
      "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:D${rows.length}"/></worksheet>`),
    };
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([zipSync(files) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    link.download = `reporte-empleados-${new Date().toLocaleDateString("sv-SE")}.xlsx`;
    link.click(); URL.revokeObjectURL(link.href);
  }

  async function readSpreadsheet(file: File) {
    setImportError(""); setImportRows([]);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("El archivo supera el límite de 10 MB.");
      if (!/\.(xlsx|xlsm|csv)$/i.test(file.name)) throw new Error("Formato no compatible. Usa un archivo .xlsx, .xlsm o .csv.");
      let matrix: string[][];
      if (file.name.toLowerCase().endsWith(".csv")) {
        const csv = await file.text();
        matrix = parseCsv(csv);
      } else {
        const zip = unzipSync(new Uint8Array(await file.arrayBuffer()));
        matrix = parseXlsxFirstSheet(zip);
      }
      if (!matrix.length) throw new Error("El archivo no contiene filas.");
      const headers = matrix[0].map(normalizeHeader);
      const index = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));
      const nameIndex = index(["nombre", "name", "nombrecompleto"]);
      const roleIndex = index(["puesto", "role", "cargo"]);
      const phoneIndex = index(["telefono", "phone", "whatsapp"]);
      const pinIndex = index(["pin"]);
      const activeIndex = index(["activo", "active", "estado"]);
      if ([nameIndex, roleIndex, phoneIndex].some((i) => i < 0)) {
        throw new Error("Faltan columnas obligatorias: Nombre, Puesto y WhatsApp. Descarga la  para ver el formato.");
      }
      const seen = new Set<string>();
      const parsed = matrix.slice(1).map((row, i): ImportRow => {
        const name = String(row[nameIndex] ?? "").trim();
        const role = String(row[roleIndex] ?? "").trim();
        const phone = normalizePhoneNumber(String(row[phoneIndex] ?? ""));
        const pin = String(row[pinIndex] ?? "0000").trim() || "0000";
        const rawActive = activeIndex < 0 ? "activo" : normalizeHeader(String(row[activeIndex] ?? "activo"));
        const active = !["baja", "inactivo", "inactiva", "false", "0", "no"].includes(rawActive);
        const errors = [];
        if (!name) errors.push("Falta nombre");
        if (!role) errors.push("Falta puesto");
        if (!isValidMexicanPhone(phone)) errors.push("Teléfono inválido");
        if (!/^\d{4}$/.test(pin)) errors.push("PIN debe tener 4 dígitos");
        if (phone && seen.has(phone)) errors.push("Teléfono repetido en el archivo");
        if (phone) seen.add(phone);
        return { name, role, phone, pin, active, row: i + 2, error: errors.join(" · ") };
      }).filter((row) => row.name || row.role || row.phone || row.error);
      if (parsed.length > 500) throw new Error("El archivo supera el límite de 500 empleados por importación.");
      if (!parsed.length) throw new Error("No encontré empleados debajo de los encabezados.");
      setImportRows(parsed);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "No se pudo leer el archivo.");
    }
  }

  async function importEmployees() {
    setImporting(true); setImportError("");
    const existing = new Set(employees.map((employee) => normalizePhoneNumber(employee.phone)));
    const ready = importRows.filter((row) => !row.error && !existing.has(row.phone));
    const duplicates = importRows.filter((row) => !row.error && existing.has(row.phone));
    if (duplicates.length) {
      setImportRows((rows) => rows.map((row) => existing.has(row.phone) && !row.error ? { ...row, error: "El teléfono ya existe en esta empresa" } : row));
      setImportError(`${duplicates.length} fila(s) tienen teléfonos ya registrados. Corrige o elimina esos registros y vuelve a cargar el archivo.`);
      setImporting(false); return;
    }
    if (!ready.length) { setImportError("No hay filas válidas para importar."); setImporting(false); return; }
    const { error } = await supabase.from("employees").insert(ready.map(({ name, role, phone, pin, active }) => ({ organization_id: organizationId, name, role, phone, pin, active })));
    if (error) { setImportError(`No se importaron los empleados: ${error.message}`); setImporting(false); return; }
    setShowImport(false); setImportRows([]); setImporting(false); await loadEmployees();
  }

  function downloadTemplate() {
    const content = "Nombre,Puesto,WhatsApp,PIN,Estado\r\nAna López,Auxiliar,5215512345678,1234,Activo\r\n";
    const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" })); link.download = "-empleados.csv"; link.click(); URL.revokeObjectURL(link.href);
  }

  return (
    <div className="employee-hub space-y-6">
      <div className="flex items-start justify-between gap-4 max-sm:flex-col">
        <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-[#275F98]"><Users className="h-4 w-4" />Personas</div><h1 className="text-3xl font-bold tracking-tight text-gray-900">Equipo</h1><p className="mt-1.5 text-sm text-gray-500">Administra colaboradores, puestos y acceso al registro de asistencia.</p></div>
        <div className="flex flex-wrap gap-2"><button onClick={exportEmployeeWorkbook} disabled={loading || Boolean(loadError) || !filtered.length} className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm font-medium text-gray-700 transition hover:border-[#275F98]/30 hover:bg-[#eef2ff] disabled:opacity-50">Excel</button><button onClick={exportEmployees} disabled={loading || Boolean(loadError) || !filtered.length} className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm font-medium text-gray-700 transition hover:border-[#275F98]/30 hover:bg-[#eef2ff] disabled:opacity-50">CSV</button><button onClick={() => { setImportError(""); setImportRows([]); setShowImport(true); }} className="inline-flex items-center gap-2 rounded-xl border border-[#d9e1f0] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#18359A] transition hover:bg-[#eef2ff]"><Upload className="h-4 w-4" />Importar</button><button onClick={() => { setEditing(null); setFormIntent("alta"); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-xl bg-[#18359A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#142d86]"><UserPlus className="h-4 w-4" />Agregar persona</button></div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <article className="employee-stat-card"><span className="employee-stat-icon bg-[#eef2ff] text-[#18359A]"><Users className="h-5 w-5" /></span><div><p>Total del equipo</p><strong>{loading ? "—" : employees.length}</strong></div><ArrowUpRight className="ml-auto h-4 w-4 text-[#7d8eae]" /></article>
        <article className="employee-stat-card"><span className="employee-stat-icon bg-[#f6f9e8] text-[#647811]"><UserRoundCheck className="h-5 w-5" /></span><div><p>Activos</p><strong>{loading ? "—" : activeCount}</strong></div><span className="ml-auto rounded-full bg-[#f6f9e8] px-2.5 py-1 text-xs font-semibold text-[#51620d]">En plantilla</span></article>
        <article className="employee-stat-card"><span className="employee-stat-icon bg-[#fff5ee] text-[#a84014]"><UserRoundX className="h-5 w-5" /></span><div><p>Inactivos</p><strong>{loading ? "—" : inactiveCount}</strong></div><span className="ml-auto text-xs text-gray-500">Con historial</span></article>
      </div>

      <CompanyWhatsAppCode organizationId={organizationId} />

      {employeeFlow === "baja" && <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><UserMinus className="h-4 w-4 shrink-0" />Elige un empleado activo y pulsa <strong>Dar de baja</strong>. Se conserva el historial; las jornadas abiertas deben cerrarse antes.</div>}

      {loadError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">No se pudo cargar el equipo: {loadError}</div>}

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm shadow-[#18359A]/[.03]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 px-5 py-4"><div><h2 className="font-semibold text-gray-900">Directorio</h2><p className="mt-0.5 text-xs text-gray-500">{loading ? "Cargando colaboradores…" : `${filtered.length} ${filtered.length === 1 ? "persona" : "personas"} en la vista`}</p></div>
          <div className="flex flex-wrap items-center gap-2"><label className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre, puesto o teléfono" className="w-64 max-w-full rounded-xl border border-gray-200 bg-[#f9faff] py-2.5 pl-9 pr-3 text-sm text-gray-900 placeholder-gray-400 outline-none transition focus:border-[#275F98] focus:ring-2 focus:ring-[#275F98]/10" /></label>
            <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-600"><SlidersHorizontal className="h-4 w-4 text-[#275F98]" /><span className="sr-only">Filtrar por estado</span><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="bg-transparent outline-none"><option value="todos">Todo el equipo</option><option value="activos">Activos</option><option value="inactivos">Inactivos</option></select></label>
          </div>
        </div>

      {/* Table */}
      <div className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-teal-600" /></div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eef2ff]">
              <Users className="h-6 w-6 text-[#275F98]" />
            </div>
            <p className="text-sm font-medium text-gray-900">{employees.length === 0 ? "No hay empleados" : "Sin resultados"}</p>
            <p className="text-xs text-gray-500 mt-1">
              {employees.length === 0 ? "Agrega tu primer empleado para empezar" : "Prueba con otra búsqueda"}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((emp, index) => (
              <article key={emp.id} className="group relative overflow-hidden rounded-2xl border border-gray-200 bg-white p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#275F98]/30 hover:shadow-lg hover:shadow-[#18359A]/[.06]">
                <div className={`absolute inset-x-0 top-0 h-1 ${index % 3 === 1 ? "bg-[#CC531B]" : index % 3 === 2 ? "bg-[#A8C61F]" : "bg-[#275F98]"}`} />
                <div className="flex items-start gap-3 pt-1">
                  <div className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-lg font-bold text-white ${index % 3 === 1 ? "bg-[#CC531B]" : index % 3 === 2 ? "bg-[#275F98]" : "bg-[#18359A]"}`}>
                    {emp.name.charAt(0).toUpperCase()}
                    <span className={`absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-white ${emp.active ? "bg-[#A8C61F]" : "bg-gray-300"}`} />
                  </div>
                  <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-gray-900">{emp.name}</h3><p className="mt-1 truncate text-xs text-gray-500">{emp.role || "Colaborador"}</p></div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${emp.active ? "bg-[#f6f9e8] text-[#51620d]" : "bg-gray-100 text-gray-500"}`}>{emp.active ? "Activo" : "Inactivo"}</span>
                </div>
                <div className="mt-4 space-y-2 border-t border-gray-100 pt-3 text-xs text-gray-600">
                  <p className="flex items-center gap-2"><BriefcaseBusiness className="h-3.5 w-3.5 text-[#275F98]" /><span className="truncate">{(emp as Employee & { department?: string }).department || "Sin departamento"}</span></p>
                  <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-[#275F98]" />{formatPhone(emp.phone)}</p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2">
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => void sendWelcome(emp)} disabled={!emp.active || sendingWelcome === emp.id} aria-label={`Enviar bienvenida por WhatsApp a ${emp.name}`} title="Enviar bienvenida por WhatsApp" className={`rounded-lg p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${emp.active ? "text-[#51620d] hover:bg-[#f6f9e8]" : "text-gray-300"}`}>
                      {sendingWelcome === emp.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
                    </button>
                    <button type="button" onClick={() => { setEditing(emp); setFormIntent(null); setShowForm(true); }} aria-label={`Editar a ${emp.name}`} className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-[#eef2ff] hover:text-[#18359A]"><Pencil className="h-4 w-4" /></button>
                    {emp.active && <button type="button" title={`Dar de baja a ${emp.name}`} aria-label={`Dar de baja a ${emp.name}`} onClick={() => { setEditing(emp); setFormIntent("baja"); setShowForm(true); }} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium text-[#a84014] transition-colors hover:bg-[#fff5ee]"><UserMinus className="h-4 w-4" />Baja</button>}
                  </div>
                  <button type="button" onClick={() => setConfirmDelete(emp)} aria-label={`Eliminar a ${emp.name}`} className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      </section>

      {sendingWelcome && <div role="status" className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        Enviando bienvenida por WhatsApp a {employees.find((employee) => employee.id === sendingWelcome)?.name ?? "el empleado"}…
      </div>}
      {welcomeFeedback && <div role={welcomeFeedback.success ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${welcomeFeedback.success ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        <div className="flex items-start justify-between gap-3"><span><strong>{welcomeFeedback.success ? "Solicitud aceptada por Meta." : "No se pudo entregar la bienvenida."}</strong> {employees.find((employee) => employee.id === welcomeFeedback.employeeId)?.name}: {welcomeFeedback.message}{deliveryMessage() && <span className="mt-1 block">{deliveryMessage()}</span>}</span>{!welcomeFeedback.success && immediateDeliveryRetryAllowed(welcomeFeedback.deliveryErrors) && <button type="button" onClick={() => { const employee = employees.find((item) => item.id === welcomeFeedback.employeeId); if (employee) void sendWelcome(employee); }} className="shrink-0 font-semibold underline">Reintentar</button>}</div>
      </div>}

      <AnimatedModal open={showForm} onClose={() => setShowForm(false)} label="Formulario de empleado">{showForm && (
        <EmployeeFormWithTabs
          key={`${editing?.id ?? "new"}:${formIntent}`}
          organizationId={organizationId}
          employee={editing}
          deactivate={formIntent === "baja"}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); loadEmployees(); }}
        />
      )}</AnimatedModal>

      <AnimatedModal open={showImport} onClose={() => setShowImport(false)} label="Importar empleados" dismissible={!importing}><section className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-semibold text-gray-900">Importar empleados desde Excel</h2><p className="mt-1 text-sm text-gray-500">Sube un archivo .xlsx, .xlsm o .csv. Requerimos Nombre, Puesto y WhatsApp.</p></div><button type="button" onClick={() => setShowImport(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100" aria-label="Cerrar"><X className="h-5 w-5" /></button></div>
        <div className="mt-4 flex flex-wrap items-center gap-3"><input type="file" accept=".xlsx,.xlsm,.csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readSpreadsheet(file); }} className="max-w-full rounded-xl border border-gray-200 p-2 text-sm" /><button type="button" onClick={downloadTemplate} className="text-sm font-medium text-teal-700">Descargar  CSV</button></div>
        <p className="mt-2 text-xs text-gray-500">PIN es opcional y por ahora usa 0000 si no se incluye. La importación crea empleados nuevos; no sobrescribe registros.</p>
        {importError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{importError}</p>}
        {importRows.length > 0 && <><div className="mt-4 flex items-center justify-between"><p className="text-sm font-medium text-gray-800">Vista previa: {importRows.length} filas, {importRows.filter((row) => !row.error).length} listas</p><button type="button" disabled={importing || importRows.some((row) => row.error)} onClick={() => void importEmployees()} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{importing ? "Importando…" : "Importar empleados"}</button></div><div className="mt-3 max-h-72 overflow-auto rounded-xl border border-gray-100"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-gray-50"><tr>{["Fila", "Nombre", "Puesto", "WhatsApp", "Estado"].map((label) => <th key={label} className="px-3 py-2 font-semibold text-gray-500">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{importRows.map((row) => <tr key={row.row} className={row.error ? "bg-red-50" : ""}><td className="px-3 py-2">{row.row}</td><td className="px-3 py-2">{row.name || row.error}</td><td className="px-3 py-2">{row.role}</td><td className="px-3 py-2">{row.phone}</td><td className="px-3 py-2">{row.error || (row.active ? "Activo" : "Baja")}</td></tr>)}</tbody></table></div></>}
      </section></AnimatedModal>

      {confirmDelete && (
        <DeleteConfirm
          organizationId={organizationId}
          employee={confirmDelete}
          onClose={() => setConfirmDelete(null)}
          onDeleted={() => { setConfirmDelete(null); loadEmployees(); }}
        />
      )}
    </div>
  );
}

function DeleteConfirm({
  employee, organizationId, onClose, onDeleted,
}: {
  employee: Employee;
  organizationId: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    await supabase.from("employees").delete().eq("id", employee.id).eq("organization_id", organizationId);
    setDeleting(false);
    onDeleted();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="p-6">
          <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900">Eliminar empleado</h3>
          <p className="text-sm text-gray-500 mt-1.5">
            ¿Seguro que quieres eliminar a <span className="font-medium text-gray-700">{employee.name}</span>? Se borrarán también todos sus registros de checado. Esta acción no se puede deshacer.
          </p>
          <div className="flex gap-3 mt-6">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl transition-colors"
            >
              {deleting ? "Eliminando..." : "Eliminar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
