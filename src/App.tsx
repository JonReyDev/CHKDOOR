import { useReveal } from "@/hooks/useReveal";
import PremiumGate from "@/components/PremiumGate";
import BrandLogo from "@/components/BrandLogo";
import LiveClock from "@/components/LiveClock";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  LayoutDashboard, Users,
  Menu, X, LogOut, Plus, AlertTriangle, Settings, Search, ChevronRight,
  CalendarDays, ClipboardCheck, Timer, BarChart3, MessageSquareText, ShieldAlert, FileClock, TriangleAlert,
} from "lucide-react";
const PlatformAdminView = lazy(() => import("@/views/PlatformAdminView"));
const DashboardView = lazy(() => import("@/views/DashboardView"));
const EmployeesView = lazy(() => import("@/views/EmployeesView"));
const RecordsView = lazy(() => import("@/views/RecordsView"));
const IncidentsView = lazy(() => import("@/views/IncidentsView"));
const ReportsView = lazy(() => import("@/views/ReportsView"));
const SchedulesView = lazy(() => import("@/views/SchedulesView"));
const CompanySettingsView = lazy(() => import("@/views/CompanySettingsView"));
const CompanyAudit = lazy(() => import("@/views/CompanyAudit"));
import AuthView from "@/views/AuthView";
import LandingView from "@/views/LandingView";
import OrganizationSetupView, { type Organization } from "@/views/OrganizationSetupView";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";

type Tab = "dashboard" | "attendance" | "employees" | "schedules" | "incidents" | "overtime" | "reports" | "audit" | "company";
type EmployeeFlow = "alta" | "baja" | null;

const navItems: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Asistencias", icon: LayoutDashboard },
  { id: "attendance", label: "Registros", icon: FileClock },
  { id: "incidents", label: "Incidencias", icon: TriangleAlert },
  { id: "schedules", label: "Horarios", icon: CalendarDays },
  { id: "overtime", label: "Horas extras", icon: Timer },
  { id: "reports", label: "Reportes", icon: BarChart3 },
  { id: "audit", label: "Aclaraciones", icon: MessageSquareText },
  { id: "attendance", label: "Registros irregulares", icon: ShieldAlert },
  { id: "employees", label: "Empleados", icon: Users },
  { id: "company", label: "Configuración", icon: Settings },
];

function App() {
  const [active, setActive] = useState<Tab>("dashboard");
  const [activeSection, setActiveSection] = useState("Asistencias");
  const [globalSearch, setGlobalSearch] = useState("");
  const [employeeFlow] = useState<EmployeeFlow>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<{ id: string; email?: string; companyName?: string; fullName?: string; requestedPlan?: string } | null>(null);
  const [showLogin, setShowLogin] = useState(() => ["/login", "/plataforma"].includes(window.location.pathname));
  const [platformAccess, setPlatformAccess] = useState<{ userId: string; allowed: boolean; error: boolean } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationsLoading, setOrganizationsLoading] = useState(false);
  const [organizationId, setOrganizationId] = useState("");
  const [showCreateOrganization, setShowCreateOrganization] = useState(false);
  const [organizationLoadError, setOrganizationLoadError] = useState("");
  const sessionUserId = sessionUser?.id;
  const panelMotion = useReveal(".admin-main > .space-y-8, .admin-main > .space-y-6", Boolean(sessionUserId && organizationId), `${active}-${organizationId}`);

  useEffect(() => {
    if (window.location.pathname === "/mi-jornada") window.history.replaceState(null, "", "/");
    const handleNavigation = () => setShowLogin(["/login", "/plataforma"].includes(window.location.pathname));
    window.addEventListener("popstate", handleNavigation);
    return () => window.removeEventListener("popstate", handleNavigation);
  }, []);

  useEffect(() => {
    if (!showLogin) return;
    const title = document.title;
    document.title = "Iniciar sesión · CHKDor";
    return () => { document.title = title; };
  }, [showLogin]);

  useEffect(() => {
    if (!hasSupabaseClientConfig) { setAuthLoading(false); return; }
    void supabase.auth.getSession().then(({ data }) => {
      setSessionUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email, fullName: data.session.user.user_metadata.full_name, requestedPlan: data.session.user.user_metadata.requested_plan, companyName: typeof data.session.user.user_metadata.company_name === "string" ? data.session.user.user_metadata.company_name : "" } : null);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user ? { id: session.user.id, email: session.user.email, fullName: session.user.user_metadata.full_name, requestedPlan: session.user.user_metadata.requested_plan, companyName: typeof session.user.user_metadata.company_name === "string" ? session.user.user_metadata.company_name : "" } : null);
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
    void supabase.from("organizations").select("id,name,time_zone,archived_at").order("name").then(({ data, error }) => {
      if (cancelled) return;
      if (error) setOrganizationLoadError(error.message);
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

  useEffect(() => {
    if (!sessionUserId) { setPlatformAccess(null); return; }
    let cancelled = false;
    void supabase.rpc("is_platform_admin").then(({ data, error }) => {
      if (!cancelled) setPlatformAccess({ userId: sessionUserId, allowed: !error && data === true, error: Boolean(error) });
    });
    return () => { cancelled = true; };
  }, [sessionUserId]);

  async function signOut() {
    await supabase.auth.signOut();
  }

  const platformReady = platformAccess?.userId === sessionUserId;
  const wantsPlatform = window.location.pathname === "/plataforma" || (platformAccess?.allowed && window.location.pathname === "/login" && new URLSearchParams(window.location.search).get("empresa") !== "1");
  if (authLoading || (sessionUser && !platformReady) || (sessionUser && organizationsLoading && !wantsPlatform)) {
    return <div className="flex min-h-screen items-center justify-center bg-gray-50"><div className="h-10 w-10 animate-spin rounded-full border-b-2 border-teal-600" /></div>;
  }
  if (!sessionUser) return showLogin ? <AuthView /> : <LandingView />;
  if (wantsPlatform) {
    if (!platformAccess?.allowed) return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6"><section className="max-w-md rounded-2xl border bg-white p-6"><h1 className="text-xl font-semibold">{platformAccess?.error ? "No se pudo verificar el acceso" : "Acceso restringido"}</h1><p className="mt-3 text-sm text-gray-600">Este panel es exclusivo del administrador de CHKDOOR.</p><a href="/login?empresa=1" className="mt-4 inline-block text-sm font-semibold text-teal-700">Volver a mi empresa</a><button onClick={signOut} className="ml-4 text-sm text-gray-500">Cerrar sesión</button></section></main>;
    return <Suspense fallback={<p role="status" className="p-8">Cargando administración…</p>}><PlatformAdminView email={sessionUser.email} onSignOut={signOut} /></Suspense>;
  }
  if (organizationLoadError) return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4"><section className="max-w-md rounded-2xl border border-red-100 bg-white p-6 shadow-sm"><h1 className="text-lg font-semibold text-gray-900">No se pudieron cargar tus empresas</h1><p className="mt-2 text-sm text-gray-600">{organizationLoadError}</p><button onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white">Volver a intentar</button><button onClick={signOut} className="ml-3 text-sm text-gray-500">Cerrar sesión</button></section></main>;
  if (organizations.length === 0 || showCreateOrganization) return <OrganizationSetupView
    initialCompanyName={organizations.length === 0 ? sessionUser.companyName : ""}
    initialPlan={sessionUser.requestedPlan} contactEmail={sessionUser.email}
    onCancel={organizations.length > 0 ? () => setShowCreateOrganization(false) : undefined}
    onCreated={(organization) => {
      setOrganizations((current) => [...current, organization].sort((a, b) => a.name.localeCompare(b.name)));
      setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id);
      setShowCreateOrganization(false); setActive("company");
    }} onSignOut={signOut} />;
  if (!organizationId) return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Selecciona una empresa para continuar.</div>;

  const companyView = (organizationId: string) => {
    const premium = (content: React.ReactNode) => <PremiumGate organizationId={organizationId} onConfigure={() => { setActive("company"); setActiveSection("Configuración"); }}>{content}</PremiumGate>;
    switch (active) {
      case "dashboard": return <DashboardView onViewOvertime={() => { setOrganizationId(organizationId); localStorage.setItem("chkdoor-selected-organization-v1", organizationId); setActive("overtime"); setActiveSection("Horas extras"); }} userId={sessionUser.id} onViewRecords={() => { setActive("attendance"); setActiveSection("Registros"); }} key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />;
      case "attendance": return null;
      case "employees": return <EmployeesView key={organizationId} organizationId={organizationId} employeeFlow={employeeFlow} />;
      case "schedules": return <SchedulesView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} />;
      case "incidents": return premium(<IncidentsView key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />);
      case "overtime": return premium(<ReportsView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} overtimeOnly />);
      case "reports": return premium(<ReportsView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} />);
      case "audit": return premium(<CompanyAudit key={organizationId} organizationId={organizationId} />);
      case "company": return <CompanySettingsView key={organizationId} organizationId={organizationId} organizationName={organizations.find((org) => org.id === organizationId)?.name ?? ""} archived={Boolean(organizations.find((org) => org.id === organizationId)?.archived_at)} onLifecycleChanged={(action) => { setOrganizations((current) => action === "delete" ? current.filter((org) => org.id !== organizationId) : current.map((org) => org.id === organizationId ? { ...org, archived_at: action === "archive" ? new Date().toISOString() : null } : org)); setOrganizationId("all"); localStorage.setItem("chkdoor-selected-organization-v1", "all"); }} onOrganizationUpdated={(updated) => setOrganizations((current) => current.map((org) => org.id === updated.id ? { ...org, ...updated } : org))} />;
    }
  };

  const currentView = () => {
    if (active === "attendance") return <RecordsView irregularOnly={activeSection === "Registros irregulares"} organizations={organizations.filter((org) => !org.archived_at || org.id === organizationId)} selectedCompany={organizationId} onCompanyChange={(id) => { setOrganizationId(id); localStorage.setItem("chkdoor-selected-organization-v1", id); }} />;
    const visible = organizationId === "all" ? organizations.filter((organization) => !organization.archived_at) : organizations.filter((organization) => organization.id === organizationId);
    return <div className="space-y-8">
      {active === "company" && <button type="button" onClick={() => { setShowCreateOrganization(true); }} className="inline-flex items-center gap-2 rounded-xl border border-teal-100 bg-white px-4 py-2.5 text-sm font-medium text-teal-700 hover:bg-teal-50"><Plus className="h-4 w-4" />Agregar empresa</button>}
      {visible.map((organization) => <section key={organization.id} className="space-y-5">
        {organizationId === "all" && <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3"><h2 className="text-xl font-bold text-gray-900">{organization.name}</h2><button type="button" onClick={() => { setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id); }} className="text-sm font-semibold text-teal-700">Ver empresa →</button></header>}
        {companyView(organization.id)}
      </section>)}
    </div>;
  };

  const searchMatches = navItems.filter((item) => globalSearch.trim() && item.label.toLowerCase().includes(globalSearch.trim().toLowerCase()));

  return (
    <div className="admin-panel min-h-screen flex">
      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-gray-100 flex flex-col transition-transform duration-300 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-5 h-[76px] border-b border-gray-100">
          <BrandLogo live timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />
          <button
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar navegación"
            className="lg:hidden ml-auto p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto admin-side-nav">
          <p className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[.14em] text-gray-400">Espacio de trabajo</p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.label;
            return (
              <div key={item.label}>
                {item.id === "company" && <p className="px-3 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-[.14em] text-gray-400">General</p>}
                <button
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => { setActive(item.id); setActiveSection(item.label); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-teal-50 text-teal-700"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? "text-teal-600" : "text-gray-400"}`} />
                  {item.label}
                </button>
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100">
          {platformAccess?.allowed && <a href="/plataforma" className="mb-3 block rounded-lg bg-teal-50 px-2 py-2 text-sm font-semibold text-teal-700">Administrar plataforma</a>}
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
        <header className="panel-topbar hidden h-[76px] shrink-0 items-center justify-between gap-5 border border-gray-100 bg-white px-7 lg:flex">
          <div className="relative w-full max-w-[470px]">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input aria-label="Buscar secciones" value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setGlobalSearch(""); if (event.key === "Enter" && searchMatches[0]) { setActive(searchMatches[0].id); setActiveSection(searchMatches[0].label); setGlobalSearch(""); } }} placeholder="Buscar una sección" className="h-12 w-full rounded-full border-0 bg-gray-50 pl-11 pr-4 text-sm text-gray-800 outline-none ring-1 ring-transparent transition placeholder:text-gray-400 focus:bg-white focus:ring-[#275F98]/30" />
            {searchMatches.length > 0 && <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-gray-100 bg-white p-1.5 shadow-xl">{searchMatches.map((match) => { const Icon = match.icon; return <button key={match.id} type="button" onClick={() => { setActive(match.id); setActiveSection(match.label); setGlobalSearch(""); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50"><Icon className="h-4 w-4 text-[#275F98]" />{match.label}<ChevronRight className="ml-auto h-4 w-4 text-gray-400" /></button>; })}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <select aria-label="Empresa" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="max-w-52 rounded-full border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}{organization.archived_at ? " (Archivada)" : ""}</option>)}</select>
            <LiveClock timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[#dfe7fd] font-bold text-[#18359A]">{(sessionUser.fullName || sessionUser.email || "A").charAt(0).toUpperCase()}</span>
            <div className="max-w-48"><p className="truncate text-sm font-semibold text-gray-900">{sessionUser.fullName || sessionUser.email}</p><p className="text-xs text-gray-500">Administración</p></div>
          </div>
        </header>

        {/* Mobile header */}
        <header className="lg:hidden flex items-center gap-3 h-16 px-4 bg-white border-b border-gray-100 sticky top-0 z-20">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir navegación"
            aria-expanded={sidebarOpen}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandLogo live timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />
          <select aria-label="Empresa" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="ml-auto max-w-40 rounded-lg border border-gray-200 px-2 py-1.5 text-xs"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}{organization.archived_at ? " (Archivada)" : ""}</option>)}</select>
        </header>

        {/* Content */}
        <main ref={panelMotion} className="admin-main flex-1 p-4 sm:p-6 lg:p-7 max-w-[1780px] mx-auto w-full">
          <Suspense fallback={<p role="status" className="p-8 text-gray-500">Cargando sección…</p>}>{currentView()}</Suspense>
        </main>
      </div>

    </div>
  );
}

export default App;
