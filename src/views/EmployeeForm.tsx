import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertTriangle, Check, ChevronLeft, ChevronRight, FilePlus2, LoaderCircle,
  Plus, Trash2, UserMinus, UserPlus, X,
} from "lucide-react";
import { getFunctionErrorMessage, supabase, type Employee } from "@/lib/supabase";
import { isValidCurp, isValidMexicanPhone, normalizeCurp, normalizePhoneNumber } from "@/lib/utils";

type Contact = { nombre: string; parentesco: string; telefono: string; correo: string };
type Asset = {
  tipo: string;
  marca: string;
  serie: string;
  fecha: string;
  fechaRecepcion?: string;
  observacionesEntrega?: string;
  observacionesRecepcion?: string;
};
type CustomField = { nombre: string; tipo: "Texto" | "Número" | "Fecha"; valor: string };
type WorkCenterOption = { id: string; name: string; active: boolean };

interface EmployeeFormDetails {
  personal: {
    nombre: string;
    segundoNombre: string;
    apPaterno: string;
    apMaterno: string;
    preferido: string;
    correoPersonal: string;
    lada: string;
    telefono: string;
    linkedin: string;
    estadoCivil: string;
    tieneHijos: boolean;
    numHijos: string;
    genero: string;
    nacimiento: string;
    curp: string;
  };
  laboral: {
    numEmpleado: string;
    departamento: string;
    jefe: string;
    contrato: string;
    jornada: string;
    ingreso: string;
    correoLaboral: string;
    modalidad: string;
    sucursal: string;
  };
  contactosEmergencia: Contact[];
  activos: Asset[];
  camposPersonalizados: CustomField[];
  legalAcknowledgements?: {
    employeePrivacyNotice?: { documentVersion: string; confirmedAt: string; confirmedBy: string };
  };
}

const TAB_NAMES = [
  "Información personal",
  "Información laboral",
  "Contactos de emergencia",
  "Activos",
  "Campos personalizados",
] as const;

const COUNTRY_CODES = [
  ["+52", "México (+52)"],
  ["+1", "Estados Unidos (+1)"],
  ["+57", "Colombia (+57)"],
  ["+54", "Argentina (+54)"],
  ["+56", "Chile (+56)"],
  ["+34", "España (+34)"],
  ["+51", "Perú (+51)"],
] as const;

function createDefaultDetails(): EmployeeFormDetails {
  return {
    personal: {
      nombre: "", segundoNombre: "", apPaterno: "", apMaterno: "", preferido: "",
      correoPersonal: "", lada: "+52", telefono: "", linkedin: "", estadoCivil: "",
      tieneHijos: false, numHijos: "", genero: "", nacimiento: "", curp: "",
    },
    laboral: {
      numEmpleado: "", departamento: "", jefe: "", contrato: "", jornada: "",
      ingreso: "", correoLaboral: "", modalidad: "", sucursal: "",
    },
    contactosEmergencia: [],
    activos: [],
    camposPersonalizados: [],
  };
}

function mergeDetails(value: unknown, profile: Record<string, unknown> | null, fallbackDepartment = ""): EmployeeFormDetails {
  const defaults = createDefaultDetails();
  const saved = value && typeof value === "object" ? { ...(value as Partial<EmployeeFormDetails>) } : {};
  delete (saved as Record<string, unknown>).salarial;
  delete (saved as Record<string, unknown>).bancaria;
  if (saved.laboral) {
    saved.laboral = { ...saved.laboral };
    delete (saved.laboral as Record<string, unknown>).rfc;
    delete (saved.laboral as Record<string, unknown>).nss;
    delete (saved.laboral as Record<string, unknown>).employmentType;
  }
  return {
    ...defaults,
    ...saved,
    personal: { ...defaults.personal, ...saved.personal },
    laboral: {
      ...defaults.laboral,
      ...saved.laboral,
      departamento: typeof saved.laboral?.departamento === "string" && saved.laboral.departamento.trim()
        ? saved.laboral.departamento
        : fallbackDepartment,
      ingreso: typeof profile?.hire_date === "string" ? profile.hire_date : saved.laboral?.ingreso ?? defaults.laboral.ingreso,
    },
    contactosEmergencia: Array.isArray(saved.contactosEmergencia) ? saved.contactosEmergencia : [],
    activos: Array.isArray(saved.activos) ? saved.activos : [],
    camposPersonalizados: Array.isArray(saved.camposPersonalizados) ? saved.camposPersonalizados : [],
  };
}

function getLocalPhone(storedPhone: string) {
  const digits = storedPhone.replace(/\D/g, "");
  if (/^521\d{10}$/.test(digits)) return { lada: "+52", telefono: digits.slice(3) };
  const country = [...COUNTRY_CODES].sort((a, b) => b[0].length - a[0].length)
    .find(([code]) => digits.startsWith(code.replace(/\D/g, "")));
  if (country) return { lada: country[0], telefono: digits.slice(country[0].replace(/\D/g, "").length) };
  if (digits.startsWith("52")) return { lada: "+52", telefono: digits.slice(2) };
  return { lada: "+52", telefono: digits };
}

function Field({
  label, value, onChange, type = "text", required = false, placeholder, maxLength, min, step,
  inputMode, readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  min?: number;
  step?: number;
  inputMode?: "text" | "numeric" | "decimal" | "email" | "tel" | "url" | "search" | "none";
  readOnly?: boolean;
}) {
  return <label className="block min-w-0 text-sm font-medium text-gray-700">
    <span className="mb-1.5 block">{label}{required && <span className="ml-1 text-red-600">*</span>}</span>
    <input
      type={type}
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      maxLength={maxLength}
      min={min}
      step={step}
      inputMode={inputMode}
      readOnly={readOnly}
      className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 read-only:bg-gray-50"
    />
  </label>;
}

function SelectField({
  label, value, onChange, options, placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  placeholder?: string;
}) {
  return <label className="block min-w-0 text-sm font-medium text-gray-700">
    <span className="mb-1.5 block">{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>;
}

function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
    <div className="mb-5 border-b border-gray-100 pb-4">
      <h3 className="font-semibold text-gray-900">{title}</h3>
      {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
    </div>
    {children}
  </section>;
}

export default function EmployeeForm({
  employee, organizationId, onClose, onSaved, deactivate = false,
}: {
  employee: Employee | null;
  organizationId: string;
  onClose: () => void;
  onSaved: () => void;
  deactivate?: boolean;
}) {
  const [details, setDetails] = useState(() => {
    const initial = createDefaultDetails();
    if (employee) {
      const [firstName = "", ...lastNames] = employee.name.split(/\s+/);
      const savedPhone = getLocalPhone(employee.phone);
      initial.personal.nombre = firstName;
      initial.personal.apPaterno = lastNames.join(" ");
      initial.personal.lada = savedPhone.lada;
      initial.personal.telefono = savedPhone.telefono;
      initial.laboral.numEmpleado = employee.employee_number ?? "";
      initial.laboral.departamento = employee.department ?? "";
    }
    return initial;
  });
  const [activeTab, setActiveTab] = useState(0);
  const [active, setActive] = useState(deactivate ? false : employee?.active ?? true);
  const [demoEmployee, setDemoEmployee] = useState(employee?.is_demo ?? false);
  const [role, setRole] = useState(employee?.role === "Equipo" ? "" : employee?.role ?? "");
  const [curp, setCurp] = useState(employee?.curp ?? "");
  const [pin, setPin] = useState(employee?.pin ?? "0000");
  const [workCenterId, setWorkCenterId] = useState(employee?.work_center_id ?? "");
  const [workCenters, setWorkCenters] = useState<WorkCenterOption[]>([]);
  const [workCenterLoadError, setWorkCenterLoadError] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(Boolean(employee?.whatsapp_opt_in_at));
  const [whatsappConsentSource, setWhatsappConsentSource] = useState(employee?.whatsapp_opt_in_source ?? "");
  const [loadingProfile, setLoadingProfile] = useState(Boolean(employee && !deactivate));
  const [profileLoadError, setProfileLoadError] = useState("");
  const [savedEmployeeId, setSavedEmployeeId] = useState<string | null>(null);
  const [welcomePending, setWelcomePending] = useState(!employee);
  const [noticeDelivered, setNoticeDelivered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phone = details.personal.telefono;

  useEffect(() => {
    let current = true;
    void supabase.from("work_centers").select("id,name,active")
      .eq("organization_id", organizationId).eq("active", true).order("name")
      .then(({ data, error: loadError }) => {
        if (!current) return;
        if (loadError) setWorkCenterLoadError(`No se pudieron cargar los centros de trabajo. ${loadError.message}`);
        else setWorkCenters(data ?? []);
      });
    return () => { current = false; };
  }, [organizationId]);

  useEffect(() => {
    if (!employee || deactivate) return;
    let current = true;
    void supabase.from("employee_profiles").select("hire_date,details")
      .eq("employee_id", employee.id).eq("organization_id", organizationId).maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!current) return;
        if (loadError) {
          setProfileLoadError(`No se pudo cargar el perfil del empleado. ${loadError.message}`);
        } else if (data) {
          setDetails(mergeDetails(data.details, data as Record<string, unknown>, employee.department ?? ""));
          const savedAcknowledgements = (data.details as EmployeeFormDetails | null)?.legalAcknowledgements;
          setNoticeDelivered(Boolean(savedAcknowledgements?.employeePrivacyNotice));
        }
        setLoadingProfile(false);
      });
    return () => { current = false; };
  }, [employee, organizationId, deactivate]);

  function updateSection<K extends "personal" | "laboral">(
    section: K,
    key: keyof EmployeeFormDetails[K],
    value: EmployeeFormDetails[K][keyof EmployeeFormDetails[K]],
  ) {
    setDetails((current) => ({
      ...current,
      [section]: { ...current[section], [key]: value },
    }));
  }

  function updateItem<K extends "contactosEmergencia" | "activos" | "camposPersonalizados">(
    list: K,
    index: number,
    key: keyof EmployeeFormDetails[K][number],
    value: string,
  ) {
    setDetails((current) => ({
      ...current,
      [list]: current[list].map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item),
    }));
  }

  function updatePhonePart(field: "lada" | "telefono", value: string) {
    const nextLada = field === "lada" ? value : details.personal.lada;
    const nextPhone = field === "telefono" ? value : details.personal.telefono;
    if (employee && normalizePhoneNumber(`${nextLada}${nextPhone}`) !== normalizePhoneNumber(employee.phone)) {
      setWhatsappOptIn(false);
      setWhatsappConsentSource("");
    }
    updateSection("personal", field, value);
  }

  function validate() {
    const personal = details.personal;
    if (!personal.nombre.trim()) return { tab: 0, message: "El nombre es obligatorio." };
    if (!personal.apPaterno.trim()) return { tab: 0, message: "El apellido paterno es obligatorio." };
    if (!isValidMexicanPhone(`${personal.lada}${phone}`)) return { tab: 0, message: "El teléfono debe ser un número mexicano válido de 10 dígitos." };
    if (personal.correoPersonal && !/^\S+@\S+\.\S+$/.test(personal.correoPersonal)) return { tab: 0, message: "El correo personal no es válido." };
    if (personal.curp && !/^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])([0-2]\d|3[01])[HM](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9]\d$/.test(personal.curp.trim().toUpperCase())) return { tab: 0, message: "La CURP debe tener 18 caracteres y un formato válido." };
    if (!details.laboral.numEmpleado.trim()) return { tab: 1, message: "El número de empleado es obligatorio para el registro de asistencia." };
    if (!role.trim()) return { tab: 1, message: "Indica el puesto del empleado." };
    if (!isValidCurp(curp)) return { tab: 1, message: "Indica una CURP válida de 18 caracteres para el registro electrónico de jornada." };
    if (!workCenterId || !workCenters.some((center) => center.id === workCenterId)) return { tab: 1, message: "Asigna un centro de trabajo activo al empleado." };
    if (!details.laboral.ingreso) return { tab: 1, message: "La fecha de ingreso es obligatoria." };
    if (details.laboral.correoLaboral && !/^\S+@\S+\.\S+$/.test(details.laboral.correoLaboral)) return { tab: 1, message: "El correo laboral no es válido." };
    return null;
  }

  async function deactivateEmployee() {
    if (!employee) return;
    const { error: updateError } = await supabase.from("employees").update({ active: false })
      .eq("id", employee.id).eq("organization_id", organizationId);
    if (updateError) throw new Error(updateError.message);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (deactivate && employee) {
        await deactivateEmployee();
        onSaved();
        return;
      }
      if (!employee && !noticeDelivered) {
        setActiveTab(0);
        setError("Confirma que entregaste al trabajador el aviso de privacidad de la empresa antes de registrarlo.");
        return;
      }
      const validation = validate();
      if (validation) {
        setActiveTab(validation.tab);
        setError(validation.message);
        return;
      }

      const personal = details.personal;
      const fullName = [
        personal.nombre, personal.segundoNombre, personal.apPaterno, personal.apMaterno,
      ].filter((part) => part.trim()).join(" ");
      const cleanPhone = normalizePhoneNumber(`${personal.lada}${phone}`);
      const employeePayload = {
        name: fullName,
        phone: cleanPhone,
        pin: pin.trim() || "0000",
        active,
        is_demo: demoEmployee,
        role: role.trim(),
        employee_number: details.laboral.numEmpleado.trim(),
        curp: normalizeCurp(curp),
        department: details.laboral.departamento.trim(),
        work_center_id: workCenterId,
      };
      const existingId = employee?.id ?? savedEmployeeId;
      const result = existingId
        ? await supabase.from("employees").update(employeePayload).eq("id", existingId).eq("organization_id", organizationId).select("id").single()
        : await supabase.from("employees").insert({ ...employeePayload, organization_id: organizationId }).select("id").single();
      if (result.error) throw new Error(result.error.code === "23505" ? "Ya existe un empleado con ese teléfono, número de empleado o CURP en esta empresa. Revisa también los empleados inactivos." : result.error.message);
      const employeeId = result.data.id;
      if (!existingId) setSavedEmployeeId(employeeId);

      const phoneChanged = Boolean(employee && normalizePhoneNumber(employee.phone) !== cleanPhone);
      const previousConsent = Boolean(employee?.whatsapp_opt_in_at) && !phoneChanged;
      const consentChanged = !employee || phoneChanged || previousConsent !== whatsappOptIn ||
        (whatsappOptIn && employee?.whatsapp_opt_in_source !== whatsappConsentSource.trim());
      if (consentChanged) {
        const { error: consentError } = await supabase.rpc("set_whatsapp_employee_consent", {
          target_employee: employeeId,
          target_organization: organizationId,
          has_consent: whatsappOptIn,
          consent_source: whatsappOptIn ? whatsappConsentSource.trim() : null,
        });
        if (consentError) throw new Error(`El empleado se guardó, pero no se pudo guardar su consentimiento de WhatsApp. ${consentError.message}`);
      }

      let legalAcknowledgements = details.legalAcknowledgements ?? {};
      if (!employee) {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) throw new Error("Se creó el empleado, pero no pudimos guardar la constancia de entrega del aviso. Inicia sesión e intenta completar el expediente.");
        legalAcknowledgements = {
          ...legalAcknowledgements,
          employeePrivacyNotice: { documentVersion: "2026-12-03", confirmedAt: new Date().toISOString(), confirmedBy: authData.user.id },
        };
      }

      const profilePayload = {
        employee_id: employeeId,
        organization_id: organizationId,
        hire_date: details.laboral.ingreso,
        details: { ...details, legalAcknowledgements },
        updated_at: new Date().toISOString(),
      };
      const { error: profileError } = await supabase.from("employee_profiles").upsert(profilePayload, { onConflict: "employee_id" });
      if (profileError) throw new Error(`El empleado se guardó, pero no se pudo guardar su expediente completo. ${profileError.message}`);

      if (!employee && welcomePending && active && whatsappOptIn) {
        const { data: welcomeData, error: welcomeError } = await supabase.functions.invoke("whatsapp-send-welcome", {
          body: { employeeId, organizationId },
        });
        if (welcomeError || welcomeData?.sent !== true) {
          const sendMessage = welcomeError
            ? await getFunctionErrorMessage(welcomeError)
            : welcomeData?.error ?? "Intenta reenviar desde la lista de empleados.";
          setError(`El empleado se creó, pero no se envió la bienvenida. ${sendMessage}`);
          return;
        }
        setWelcomePending(false);
      }
      onSaved();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "No se pudo guardar el empleado.");
    } finally {
      setSaving(false);
    }
  }

  function renderPersonal() {
    const personal = details.personal;
    const set = <K extends keyof EmployeeFormDetails["personal"]>(key: K, value: EmployeeFormDetails["personal"][K]) => updateSection("personal", key, value);
    return <SectionCard title="Información personal" subtitle="Datos de identificación y contacto del empleado.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" required value={personal.nombre} onChange={(value) => set("nombre", value)} />
        <Field label="Segundo nombre" value={personal.segundoNombre} onChange={(value) => set("segundoNombre", value)} />
        <Field label="Apellido paterno" required value={personal.apPaterno} onChange={(value) => set("apPaterno", value)} />
        <Field label="Apellido materno" value={personal.apMaterno} onChange={(value) => set("apMaterno", value)} />
        <Field label="Nombre preferido" value={personal.preferido} onChange={(value) => set("preferido", value)} />
        <Field label="CURP" maxLength={18} placeholder="18 caracteres" value={personal.curp} onChange={(value) => set("curp", value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        <Field label="Correo personal" type="email" value={personal.correoPersonal} onChange={(value) => set("correoPersonal", value)} />
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Teléfono</span>
          <div className="flex gap-2">
            <select aria-label="Código de país" value={personal.lada} onChange={(event) => updatePhonePart("lada", event.target.value)} className="w-40 shrink-0 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
              {COUNTRY_CODES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
            <input type="tel" inputMode="numeric" value={phone} onChange={(event) => updatePhonePart("telefono", event.target.value.replace(/\D/g, ""))} placeholder="Ingrese número de teléfono" className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
          </div>
        </div>
        <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50 p-4">
          <label className="flex items-start gap-3 text-sm text-gray-800">
            <input type="checkbox" checked={whatsappOptIn} onChange={(event) => setWhatsappOptIn(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500" />
            <span><strong>Consentimiento de WhatsApp registrado</strong><span className="mt-1 block text-xs text-gray-600">Marca solo si el trabajador ya aceptó explícitamente recibir mensajes por WhatsApp del negocio identificado en el perfil de este número, sobre asistencia, incidencias y avisos operativos. La empresa debe conservar la evidencia del permiso. El trabajador puede enviar BAJA en cualquier momento.</span></span>
          </label>
          {whatsappOptIn && <label className="mt-3 block text-sm font-medium text-gray-700">
            <span className="mb-1.5 block">Origen o referencia de la evidencia</span>
            <input required maxLength={200} value={whatsappConsentSource} onChange={(event) => setWhatsappConsentSource(event.target.value)} placeholder="Ej. formato firmado, fecha y folio del expediente" className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
          </label>}
          {employee?.whatsapp_opt_in_at && <p className="mt-2 text-xs text-gray-500">Consentimiento registrado el {new Date(employee.whatsapp_opt_in_at).toLocaleString("es-MX")}.</p>}
        </div>
        <Field label="Perfil de LinkedIn" type="url" placeholder="https://linkedin.com/in/usuario" value={personal.linkedin} onChange={(value) => set("linkedin", value)} />
        <SelectField label="Estado civil" value={personal.estadoCivil} onChange={(value) => set("estadoCivil", value)} placeholder="Selecciona una opción" options={["Soltero/a", "Casado/a", "Unión libre", "Divorciado/a", "Viudo/a"]} />
        <div className="flex items-center gap-3">
          <input id="employee-has-children" type="checkbox" checked={personal.tieneHijos} onChange={(event) => { set("tieneHijos", event.target.checked); if (!event.target.checked) set("numHijos", ""); }} className="h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500" />
          <label htmlFor="employee-has-children" className="text-sm font-medium text-gray-700">¿Tiene hijos?</label>
          <input type="number" min={1} value={personal.numHijos} disabled={!personal.tieneHijos} onChange={(event) => set("numHijos", event.target.value)} placeholder="Número" aria-label="Número de hijos" className="w-28 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100" />
        </div>
        <SelectField label="Género" value={personal.genero} onChange={(value) => set("genero", value)} placeholder="Selecciona una opción" options={["Femenino", "Masculino", "Otro", "Prefiero no decir"]} />
        <Field label="Fecha de nacimiento" type="date" value={personal.nacimiento} onChange={(value) => set("nacimiento", value)} />
      </div>
    </SectionCard>;
  }

  function renderLaboral() {
    const laboral = details.laboral;
    const set = <K extends keyof EmployeeFormDetails["laboral"]>(key: K, value: EmployeeFormDetails["laboral"][K]) => updateSection("laboral", key, value);
    return <SectionCard title="Información laboral" subtitle="Puesto, contrato y datos de jornada.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Número de empleado" required value={laboral.numEmpleado} onChange={(value) => set("numEmpleado", value)} />
        <Field label="Puesto" required maxLength={100} value={role} onChange={(value) => setRole(value)} />
        <Field label="CURP" required maxLength={18} placeholder="18 caracteres" value={curp} onChange={(value) => setCurp(normalizeCurp(value))} />
        <Field label="Área / cuadrilla (si aplica)" maxLength={100} value={laboral.departamento} onChange={(value) => set("departamento", value)} />
        <label className="block min-w-0 text-sm font-medium text-gray-700">
          <span className="mb-1.5 block">Centro de trabajo<span className="ml-1 text-red-600">*</span></span>
          <select required value={workCenterId} onChange={(event) => setWorkCenterId(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900">
            <option value="">Selecciona un centro de trabajo</option>
            {workCenters.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
          </select>
          {workCenterLoadError ? <span role="alert" className="mt-1 block text-xs text-red-700">{workCenterLoadError}</span>
            : !workCenters.length ? <span className="mt-1 block text-xs font-normal text-amber-700">Agrega primero un centro de trabajo en Configuración.</span>
              : <span className="mt-1 block text-xs font-normal text-gray-500">El centro se registra junto con cada movimiento de asistencia.</span>}
        </label>
        <Field label="Jefe directo" value={laboral.jefe} onChange={(value) => set("jefe", value)} />
        <SelectField label="Tipo de contrato" value={laboral.contrato} onChange={(value) => set("contrato", value)} placeholder="Selecciona una opción" options={["Indeterminado", "Determinado", "Por obra", "Honorarios", "Prácticas"]} />
        <SelectField label="Jornada" value={laboral.jornada} onChange={(value) => set("jornada", value)} placeholder="Selecciona una opción" options={["Tiempo completo", "Medio tiempo", "Por horas"]} />
        <Field label="Fecha de ingreso" required type="date" value={laboral.ingreso} onChange={(value) => set("ingreso", value)} />
        <Field label="Correo laboral" type="email" value={laboral.correoLaboral} onChange={(value) => set("correoLaboral", value)} />
        <SelectField label="Modalidad" value={laboral.modalidad} onChange={(value) => set("modalidad", value)} placeholder="Selecciona una opción" options={["Presencial", "Remoto", "Híbrido"]} />
        <Field label="PIN de checador" inputMode="numeric" maxLength={4} value={pin} onChange={(value) => setPin(value.replace(/\D/g, ""))} />
        <div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-gray-800">Empleado activo</p>
            <p className="mt-0.5 text-xs text-gray-500">Puede registrar sus entradas y salidas.</p>
          </div>
          <button type="button" role="switch" aria-checked={active} aria-label="Empleado activo" onClick={() => setActive(!active)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${active ? "bg-teal-600" : "bg-gray-300"}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${active ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>
        <label className="sm:col-span-2 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <input type="checkbox" checked={demoEmployee} onChange={(event) => setDemoEmployee(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500" />
          <span>
            <span className="block text-sm font-medium text-gray-900">DEMO / QA — Colaborador sintético</span>
            <span className="mt-0.5 block text-xs text-gray-600">Se conserva activo para pruebas, pero no cuenta en los indicadores del panel.</span>
          </span>
        </label>
      </div>
    </SectionCard>;
  }

  function renderRepeatingSection<K extends "contactosEmergencia" | "activos" | "camposPersonalizados">(
    list: K,
    title: string,
    subtitle: string,
    fields: readonly { key: keyof EmployeeFormDetails[K][number]; label: string; type?: string; options?: readonly string[]; placeholder?: string }[],
    emptyText: string,
  ) {
    const items = details[list];
    const labels: Record<"contactosEmergencia" | "activos" | "camposPersonalizados", string> = {
      contactosEmergencia: "Contacto",
      activos: "Activo",
      camposPersonalizados: "Campo",
    };
    const addItem = () => {
      const item = list === "contactosEmergencia" ? { nombre: "", parentesco: "", telefono: "", correo: "" }
        : list === "activos" ? { tipo: "", marca: "", serie: "", fecha: "", fechaRecepcion: "", observacionesEntrega: "", observacionesRecepcion: "" }
          : { nombre: "", tipo: "Texto" as const, valor: "" };
      setDetails((current) => ({ ...current, [list]: [...current[list], item] }));
    };
    const removeItem = (index: number) => setDetails((current) => ({
      ...current,
      [list]: current[list].filter((_, itemIndex) => itemIndex !== index),
    }));

    return <SectionCard title={title} subtitle={subtitle}>
      <div className="space-y-4">
        {items.length === 0 && <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-sm text-gray-500">{emptyText}</p>}
        {items.map((item, index) => <div key={index} className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-gray-800">{labels[list]} {index + 1}</h4>
            <button type="button" onClick={() => removeItem(index)} aria-label={`Quitar ${labels[list].toLowerCase()} ${index + 1}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" />Quitar</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((field) => {
              const value = String((item as Record<string, string>)[String(field.key)] ?? "");
              if (field.type === "textarea") return <label key={String(field.key)} className="block min-w-0 text-sm font-medium text-gray-700 sm:col-span-2">
                <span className="mb-1.5 block">{field.label}</span>
                <textarea rows={3} maxLength={2000} value={value} onChange={(event) => updateItem(list, index, field.key, event.target.value)} placeholder={field.placeholder} className="w-full resize-y rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
                <span className="mt-1 block text-xs font-normal text-gray-500">Opcional · Máximo 2,000 caracteres.</span>
              </label>;
              return field.options
                ? <SelectField key={String(field.key)} label={field.label} value={value} onChange={(next) => updateItem(list, index, field.key, next)} options={field.options} />
                : <Field key={String(field.key)} label={field.label} type={field.type ?? "text"} value={value} onChange={(next) => updateItem(list, index, field.key, next)} />;
            })}
          </div>
        </div>)}
        <button type="button" onClick={addItem} className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-700 transition hover:bg-teal-100"><Plus className="h-4 w-4" />Agregar {labels[list].toLowerCase()}</button>
      </div>
    </SectionCard>;
  }

  function renderTab() {
    switch (activeTab) {
      case 0: return renderPersonal();
      case 1: return renderLaboral();
      case 2: return renderRepeatingSection("contactosEmergencia", "Contactos de emergencia", "Personas a quienes contactar en caso de emergencia.", [
        { key: "nombre", label: "Nombre completo" },
        { key: "parentesco", label: "Parentesco" },
        { key: "telefono", label: "Teléfono", type: "tel" },
        { key: "correo", label: "Correo", type: "email" },
      ], "Aún no hay contactos de emergencia.");
      case 3: return renderRepeatingSection("activos", "Activos asignados", "Registra las condiciones al entregar el equipo al empleado y al recibirlo de vuelta. Deja la recepción pendiente hasta su devolución.", [
        { key: "tipo", label: "Tipo (laptop, celular…)" },
        { key: "marca", label: "Marca / modelo" },
        { key: "serie", label: "Número de serie" },
        { key: "fecha", label: "Fecha de entrega", type: "date" },
        { key: "observacionesEntrega", label: "Condiciones de entrega al empleado", type: "textarea", placeholder: "Ej. Laptop funcionando, rayón en la tapa y cargador incluido." },
        { key: "fechaRecepcion", label: "Fecha de recepción / devolución", type: "date" },
        { key: "observacionesRecepcion", label: "Condiciones de recepción / devolución", type: "textarea", placeholder: "Ej. Se recibe funcionando, con desgaste en el teclado y sin cargador." },
      ], "Aún no hay activos asignados.");
      default: return renderRepeatingSection("camposPersonalizados", "Campos personalizados", "Agrega solo datos necesarios para la operación. No uses estos campos para diagnósticos, expedientes clínicos, datos bancarios ni información sensible.", [
        { key: "nombre", label: "Nombre del campo" },
        { key: "tipo", label: "Tipo", options: ["Texto", "Número", "Fecha"] },
        { key: "valor", label: "Valor" },
      ], "Aún no hay campos personalizados.");
    }
  }

  return (
      <section aria-labelledby="employee-form-title" className="my-auto w-full max-w-5xl overflow-hidden rounded-3xl border border-white/70 bg-[#f3f1ec] shadow-2xl shadow-black/10" onClick={(event) => event.stopPropagation()}>
        <header className="flex items-start justify-between gap-4 border-b border-gray-200/80 bg-white px-6 py-5 sm:px-8">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-teal-50 text-teal-700">
              {deactivate ? <UserMinus className="h-5 w-5" /> : employee ? <FilePlus2 className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
            </span>
            <div>
              <h2 id="employee-form-title" className="text-xl font-bold text-gray-900">{deactivate && employee ? `Dar de baja a ${employee.name}` : employee ? "Editar empleado" : "Agregar empleado"}</h2>
              <p className="mt-1 text-sm text-gray-500">{deactivate ? "Confirma el cambio de estado del empleado." : "Completa el expediente del empleado usando las pestañas."}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar formulario" className="rounded-xl p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </header>

        <form onSubmit={(event) => void handleSubmit(event)} className="p-4 sm:p-7">
          {deactivate ? <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><p>Al confirmar, el empleado quedará inactivo. Se conserva el historial de checadas.</p></div> : <>
            <nav role="tablist" aria-label="Secciones del expediente" className="-mx-4 flex gap-2 overflow-x-auto border-b border-gray-200 px-4 pb-3 sm:mx-0 sm:px-0">
              {TAB_NAMES.map((tab, index) => <button
                key={tab}
                id={`employee-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={activeTab === index}
                aria-controls="employee-tab-panel"
                onClick={() => { setActiveTab(index); setError(null); }}
                className={`shrink-0 rounded-xl px-3 py-2 text-left text-xs font-semibold transition sm:text-sm ${activeTab === index ? "bg-teal-600 text-white shadow-sm" : "bg-white text-gray-600 hover:bg-teal-50 hover:text-teal-700"}`}
              >
                <span className="mr-1.5 opacity-70">{String(index + 1).padStart(2, "0")}</span>{tab}
              </button>)}
            </nav>
            <div id="employee-tab-panel" role="tabpanel" aria-labelledby={`employee-tab-${activeTab}`} className="max-h-[62vh] min-h-[360px] overflow-y-auto py-5">
              {loadingProfile ? <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-sm text-gray-500"><LoaderCircle className="h-5 w-5 animate-spin" />Cargando expediente…</div>
                : profileLoadError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{profileLoadError}</div>
                  : renderTab()}
            </div>
          </>}

          {error && <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}

          {!deactivate && !employee && <label className="mb-4 flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-900"><input type="checkbox" checked={noticeDelivered} onChange={(event) => setNoticeDelivered(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-700 focus:ring-blue-600" /><span>Confirmo que ya entregué a esta persona el aviso de privacidad de <strong>mi empresa</strong> y le expliqué el uso del registro digital de asistencia. Esta constancia registra mi confirmación como administrador; no es una firma del trabajador. <a href="/employee-notice-template/" target="_blank" rel="noreferrer" className="font-semibold underline">Ver plantilla para entregar</a>.</span></label>}

          <footer className="flex flex-col-reverse justify-between gap-3 border-t border-gray-200 pt-4 sm:flex-row">
            {!deactivate && <div className="flex gap-2">
              <button type="button" disabled={activeTab === 0} onClick={() => { setActiveTab((tab) => Math.max(0, tab - 1)); setError(null); }} className="inline-flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 disabled:opacity-40"><ChevronLeft className="h-4 w-4" />Anterior</button>
              <button type="button" disabled={activeTab === TAB_NAMES.length - 1} onClick={() => { setActiveTab((tab) => Math.min(TAB_NAMES.length - 1, tab + 1)); setError(null); }} className="inline-flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 disabled:opacity-40">Siguiente<ChevronRight className="h-4 w-4" /></button>
            </div>}
            <div className="flex flex-col-reverse gap-3 sm:ml-auto sm:flex-row">
              <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">Cancelar</button>
              <button type="submit"               disabled={saving || loadingProfile || Boolean(profileLoadError) || Boolean(workCenterLoadError)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {saving ? "Guardando…" : deactivate ? "Confirmar baja" : employee ? "Guardar cambios" : "Crear empleado"}
              </button>
            </div>
          </footer>
        </form>
      </section>
  );
}
