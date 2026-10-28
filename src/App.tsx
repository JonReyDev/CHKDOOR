import AnimatedModal from "@/components/AnimatedModal";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Users, Clock, FileText,
  Menu, X, Building2, LogOut, Plus, AlertTriangle, Settings,
} from "lucide-react";
import WorkerJourneyView from "@/views/WorkerJourneyView";
import DashboardView from "@/views/DashboardView";
import EmployeesView from "@/views/EmployeesView";
import RecordsView from "@/views/RecordsView";
import IncidentsView from "@/views/IncidentsView";
import ReportsView from "@/views/ReportsView";
import SchedulesView from "@/views/SchedulesView";
import CompanySettingsView from "@/views/CompanySettingsView";
import AuthView from "@/views/AuthView";
import LandingView from "@/views/LandingView";
import OrganizationSetupView, { type Organization } from "@/views/OrganizationSetupView";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";

type Tab = "dashboard" | "attendance" | "employees" | "schedules" | "incidents" | "overtime" | "reports" | "company";
type EmployeeFlow = "alta" | "baja" | null;

const navItems: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "attendance", label: "Asistencia", icon: Clock },
  { id: "employees", label: "Empleados", icon: Users },
  { id: "schedules", label: "Horarios", icon: Clock },
  { id: "incidents", label: "Incidencias", icon: AlertTriangle },
  { id: "overtime", label: "Horas extras", icon: Clock },
  { id: "reports", label: "Reportes", icon: FileText },
  { id: "company", label: "Configuración", icon: Settings },
];

function App() {
  const [active, setActive] = useState<Tab>("dashboard");
  const [employeeFlow] = useState<EmployeeFlow>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<{ id: string; email?: string; companyName?: string; fullName?: string } | null>(null);
  const [showLogin, setShowLogin] = useState(() => ["/login", "/mi-jornada"].includes(window.location.pathname));
  const [authLoading, setAuthLoading] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationsLoading, setOrganizationsLoading] = useState(false);
  const [organizationId, setOrganizationId] = useState("");
  const [showCreateOrganization, setShowCreateOrganization] = useState(false);
  const [newOrganizationName, setNewOrganizationName] = useState("");
  const [organizationError, setOrganizationError] = useState("");
  const [organizationLoadError, setOrganizationLoadError] = useState("");
  const [creatingOrganization, setCreatingOrganization] = useState(false);
  const sessionUserId = sessionUser?.id;

  useEffect(() => {
    const handleNavigation = () => setShowLogin(["/login", "/mi-jornada"].includes(window.location.pathname));
    window.addEventListener("popstate", handleNavigation);
    return () => window.removeEventListener("popstate", handleNavigation);
  }, []);

  useEffect(() => {
    if (!showLogin) return;
    const title = document.title;
    document.title = "Iniciar sesión · CHKDOOR";
    return () => { document.title = title; };
  }, [showLogin]);

  useEffect(() => {
    if (!hasSupabaseClientConfig) { setAuthLoading(false); return; }
    void supabase.auth.getSession().then(({ data }) => {
      setSessionUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email, fullName: data.session.user.user_metadata.full_name, companyName: typeof data.session.user.user_metadata.company_name === "string" ? data.session.user.user_metadata.company_name : "" } : null);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user ? { id: session.user.id, email: session.user.email, fullName: session.user.user_metadata.full_name, companyName: typeof session.user.user_metadata.company_name === "string" ? session.user.user_metadata.company_name : "" } : null);
      if (!session) {
        setOrganizations([]);
        setOrganizationId("");
        localStorage.removeItem("chkdoor-selected-organization-v1");
      }
      setAuthLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!sessionUserId) { setOrganizations([]); setOrganizationsLoading(false); return; }
    let cancelled = false;
    setOrganizationsLoading(true);
    setOrganizationLoadError("");
    void supabase.from("organizations").select("id,name,time_zone").order("name").then(({ data, error }) => {
      if (cancelled) return;
      if (error) setOrganizationLoadError(error.message);
      else setOrganizationError("");
      const rows = (data ?? []) as Organization[];
      setOrganizations(rows);
      const remembered = localStorage.getItem("chkdoor-selected-organization-v1");
      const selectedId = remembered === "all" || rows.some((org) => org.id === remembered) ? remembered! : "all";
      setOrganizationId(selectedId);
      if (selectedId) localStorage.setItem("chkdoor-selected-organization-v1", selectedId);
      setOrganizationsLoading(false);
    });
    return () => { cancelled = true; };
  }, [sessionUserId]);

  async function signOut() {
    await supabase.auth.signOut();
  }

  async function createOrganization(event: React.FormEvent) {
    event.preventDefault();
    if (!sessionUser) return;
    setCreatingOrganization(true);
    setOrganizationError("");
    const { data, error } = await supabase.from("organizations").insert({
      name: newOrganizationName.trim(), created_by: sessionUser.id, time_zone: "America/Mexico_City",
    }).select("id,name,time_zone").single();
    if (error || !data) {
      setOrganizationError(error?.message ?? "No se pudo crear la empresa.");
      setCreatingOrganization(false);
      return;
    }
    const { error: memberError } = await supabase.from("organization_members").insert({
      organization_id: data.id, user_id: sessionUser.id, role: "owner",
    });
    if (memberError) {
      setOrganizationError(`La empresa se creó, pero no se pudo registrar tu acceso: ${memberError.message}`);
      setCreatingOrganization(false);
      return;
    }
    const organization = data as Organization;
    setOrganizations((current) => [...current, organization].sort((a, b) => a.name.localeCompare(b.name)));
    setOrganizationId(organization.id);
    localStorage.setItem("chkdoor-selected-organization-v1", organization.id);
    setNewOrganizationName("");
    setShowCreateOrganization(false);
    setCreatingOrganization(false);
  }

  if (authLoading || (sessionUser && organizationsLoading)) {
    return <div className="flex min-h-screen items-center justify-center bg-gray-50"><div className="h-10 w-10 animate-spin rounded-full border-b-2 border-teal-600" /></div>;
  }
  if (!sessionUser) return showLogin ? <AuthView worker={window.location.pathname === "/mi-jornada"} /> : <LandingView />;
  if (window.location.pathname === "/mi-jornada") return <WorkerJourneyView />;
  if (organizationLoadError) return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4"><section className="max-w-md rounded-2xl border border-red-100 bg-white p-6 shadow-sm"><h1 className="text-lg font-semibold text-gray-900">No se pudieron cargar tus empresas</h1><p className="mt-2 text-sm text-gray-600">{organizationLoadError}</p><button onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white">Volver a intentar</button><button onClick={signOut} className="ml-3 text-sm text-gray-500">Cerrar sesión</button></section></main>;
  if (organizations.length === 0) return <OrganizationSetupView initialCompanyName={sessionUser.companyName} userId={sessionUser.id} onCreated={(organization) => {
    setOrganizations([organization]); setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id);
  }} onSignOut={signOut} />;
  if (!organizationId) return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Selecciona una empresa para continuar.</div>;

  const companyView = (organizationId: string) => {
    switch (active) {
      case "dashboard": return <DashboardView userId={sessionUser.id} onViewRecords={() => setActive("attendance")} key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />;
      case "attendance": return null;
      case "employees": return <EmployeesView key={organizationId} organizationId={organizationId} employeeFlow={employeeFlow} />;
      case "schedules": return <SchedulesView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} />;
      case "incidents": return <IncidentsView key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />;
      case "overtime": return <ReportsView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} overtimeOnly />;
      case "reports": return <ReportsView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} />;
      case "company": return <CompanySettingsView key={organizationId} organizationId={organizationId} organizationName={organizations.find((org) => org.id === organizationId)?.name ?? ""} onOrganizationUpdated={(updated) => setOrganizations((current) => current.map((org) => org.id === updated.id ? updated : org))} />;
    }
  };

  const currentView = () => {
    if (active === "attendance") return <RecordsView organizations={organizations} selectedCompany={organizationId} onCompanyChange={(id) => { setOrganizationId(id); localStorage.setItem("chkdoor-selected-organization-v1", id); }} />;
    const visible = organizationId === "all" ? organizations : organizations.filter((organization) => organization.id === organizationId);
    return <div className="space-y-8">
      {active === "company" && <button type="button" onClick={() => { setOrganizationError(""); setShowCreateOrganization(true); }} className="inline-flex items-center gap-2 rounded-xl border border-teal-100 bg-white px-4 py-2.5 text-sm font-medium text-teal-700 hover:bg-teal-50"><Plus className="h-4 w-4" />Agregar empresa</button>}
      {visible.map((organization) => <section key={organization.id} className="space-y-5">
        {organizationId === "all" && <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3"><h2 className="text-xl font-bold text-gray-900">{organization.name}</h2><button type="button" onClick={() => { setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id); }} className="text-sm font-semibold text-teal-700">Ver empresa →</button></header>}
        {companyView(organization.id)}
      </section>)}
    </div>;
  };

  return (
    <div className="admin-panel min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-gray-100 flex flex-col transition-transform duration-300 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-5 h-16 border-b border-gray-100">
          <img src="/brand/chkdor-logo.png" alt="CHKDor · Tu jornada comienza aquí" className="h-auto w-44 rounded-lg object-contain" />
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden ml-auto p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                aria-current={isActive ? "page" : undefined}
                onClick={() => { setActive(item.id); setSidebarOpen(false); }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-teal-50 text-teal-700"
                    : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? "text-teal-600" : "text-gray-400"}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100">
          <a href="/mi-jornada" className="mb-3 block px-2 text-sm text-teal-700">Mi jornada</a>
          <div className="mb-3 truncate text-xs text-gray-500" title={sessionUser.email}>{sessionUser.email}</div>
          <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs text-gray-500 hover:bg-gray-50 hover:text-gray-800"><LogOut className="h-4 w-4" />Cerrar sesión</button>
          <div className="mt-3 flex items-center gap-2 text-xs text-gray-400">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            Sesión segura · {organizationId === "all" ? "Todas las empresas" : organizations.find((org) => org.id === organizationId)?.name}
          </div>
        </div>
      </aside>

      {/* Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="panel-topbar hidden h-20 shrink-0 items-center justify-between border-b border-gray-100 bg-white px-8 lg:flex">
          <span className="text-sm text-gray-500">Control de asistencia</span>
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-blue-50 font-bold text-blue-700">{(sessionUser.fullName || sessionUser.email || "A").charAt(0).toUpperCase()}</span><div><p className="text-sm font-semibold text-gray-900">{sessionUser.fullName || sessionUser.email}</p><p className="text-xs text-gray-500">Administración</p></div></div>
        </header>

        {/* Mobile header */}
        <header className="lg:hidden flex items-center gap-3 h-16 px-4 bg-white border-b border-gray-100 sticky top-0 z-20">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src="/brand/chkdor-logo.png" alt="CHKDor" className="h-auto w-28 shrink-0 rounded-md object-contain" />
          <select aria-label="Empresa" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="ml-auto max-w-40 rounded-lg border border-gray-200 px-2 py-1.5 text-xs"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>
        </header>

        {/* Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          <div className="mb-5 hidden items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm lg:flex">
            <label className="flex items-center gap-3 text-sm font-medium text-gray-600"><Building2 className="h-4 w-4 text-teal-600" /><span>Empresas</span><select aria-label="Empresas" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>
          </div>
          {organizationError && !showCreateOrganization && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{organizationError}</div>}
          {currentView()}
        </main>
      </div>
      <AnimatedModal open={showCreateOrganization} onClose={() => setShowCreateOrganization(false)} label="Agregar empresa" dismissible={!creatingOrganization}><section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><h2 className="text-lg font-semibold text-gray-900">Agregar empresa</h2><p className="mt-1 text-sm text-gray-500">Cada empresa tendrá sus propios empleados, horarios y registros.</p><form onSubmit={createOrganization} className="mt-5 space-y-4"><label className="block text-sm font-medium text-gray-700">Nombre<input required autoFocus maxLength={120} value={newOrganizationName} onChange={(event) => setNewOrganizationName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 outline-none focus:ring-2 focus:ring-teal-500" /></label>{organizationError && <p role="alert" className="text-sm text-red-700">{organizationError}</p>}<div className="flex gap-3"><button type="button" onClick={() => setShowCreateOrganization(false)} className="flex-1 rounded-xl bg-gray-100 px-4 py-3 text-sm font-medium text-gray-700">Cancelar</button><button disabled={creatingOrganization} className="flex-1 rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{creatingOrganization ? "Creando…" : "Crear empresa"}</button></div></form></section></AnimatedModal>
    </div>
  );
}

export default App;
