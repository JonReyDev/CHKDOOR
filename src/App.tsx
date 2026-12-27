import { useReveal } from "@/hooks/useReveal";
import PremiumGate from "@/components/PremiumGate";
import BrandLogo from "@/components/BrandLogo";
import LiveClock from "@/components/LiveClock";
import PlanMenuCard from "@/components/PlanMenuCard";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  LayoutDashboard, Users, Clock, FileText, Building2,
  Menu, X, LogOut, Plus, AlertTriangle, Settings,
} from "lucide-react";
const PlatformAdminView = lazy(() => import("@/views/PlatformAdminView"));
const DashboardView = lazy(() => import("@/views/DashboardView"));
const EmployeesView = lazy(() => import("@/views/EmployeesView"));
const RecordsView = lazy(() => import("@/views/RecordsView"));
const IncidentsView = lazy(() => import("@/views/IncidentsView"));
const ReportsView = lazy(() => import("@/views/ReportsView"));
const SchedulesView = lazy(() => import("@/views/SchedulesView"));
const CompanySettingsView = lazy(() => import("@/views/CompanySettingsView"));
import AuthView from "@/views/AuthView";
import LandingView from "@/views/LandingView";
import OrganizationSetupView, { type Organization } from "@/views/OrganizationSetupView";
import { hasSupabaseClientConfig, supabase } from "@/lib/supabase";

type Tab = "dashboard" | "attendance" | "employees" | "schedules" | "incidents" | "reports" | "company";

// /superuser is Jony's door; /plataforma keeps working as the same panel.
const PLATFORM_PATHS = ["/plataforma", "/superuser"];
type SupportSession = { organizationId: string; organizationName: string; expiresAt: string };

const navItems: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Resumen", icon: LayoutDashboard },
  { id: "attendance", label: "Registros", icon: FileText },
  { id: "incidents", label: "Incidencias", icon: AlertTriangle },
  { id: "schedules", label: "Horarios", icon: Clock },
  { id: "reports", label: "Reportes", icon: FileText },
  { id: "employees", label: "Empleados", icon: Users },
  { id: "company", label: "Configuración", icon: Settings },
];

function App() {
  const [active, setActive] = useState<Tab>("dashboard");
  const [activeSection, setActiveSection] = useState("Resumen");
  const [reportsOvertime, setReportsOvertime] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<{ id: string; email?: string; companyName?: string; fullName?: string; requestedPlan?: string } | null>(null);
  const [showLogin, setShowLogin] = useState(() => ["/login", ...PLATFORM_PATHS].includes(window.location.pathname));
  const [support, setSupport] = useState<SupportSession | null>(null);
  const [supportBusy, setSupportBusy] = useState(false);
  const [organizationsRevision, setOrganizationsRevision] = useState(0);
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
    const handleNavigation = () => setShowLogin(["/login", ...PLATFORM_PATHS].includes(window.location.pathname));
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
      const selectedId = support && rows.some((org) => org.id === support.organizationId)
        ? support.organizationId
        : remembered === "all" || rows.some((org) => org.id === remembered) ? remembered! : "all";
      setOrganizationId(selectedId);
      if (selectedId && selectedId !== support?.organizationId) localStorage.setItem("chkdoor-selected-organization-v1", selectedId);
      setOrganizationsLoading(false);
    });
    return () => { cancelled = true; };
  }, [sessionUserId, organizationsRevision, support]);

  useEffect(() => {
    if (!sessionUserId) { setPlatformAccess(null); return; }
    let cancelled = false;
    void supabase.rpc("is_platform_admin").then(({ data, error }) => {
      if (!cancelled) setPlatformAccess({ userId: sessionUserId, allowed: !error && data === true, error: Boolean(error) });
    });
    return () => { cancelled = true; };
  }, [sessionUserId]);

  // Restore an open support session after a reload. If the support SQL has
  // not been applied yet the RPC simply fails and support stays off.
  useEffect(() => {
    if (!sessionUserId || !platformAccess?.allowed) { setSupport(null); return; }
    let cancelled = false;
    void supabase.rpc("platform_current_support").then(({ data, error }) => {
      if (cancelled || error || !data) return;
      setSupport({ organizationId: data.organization_id, organizationName: data.organization_name, expiresAt: data.expires_at });
      setOrganizationsRevision((value) => value + 1);
    });
    return () => { cancelled = true; };
  }, [sessionUserId, platformAccess?.allowed]);

  function enterSupport(session: SupportSession) {
    setSupport(session);
    setOrganizationId(session.organizationId);
    setActive("dashboard"); setActiveSection("Resumen"); setReportsOvertime(false);
    setOrganizationsRevision((value) => value + 1);
    window.history.pushState(null, "", "/login?empresa=1");
    setShowLogin(true);
  }

  async function exitSupport() {
    setSupportBusy(true);
    try {
      await supabase.rpc("platform_end_support");
    } finally {
      setSupport(null);
      setSupportBusy(false);
      setOrganizationsRevision((value) => value + 1);
      window.history.pushState(null, "", "/superuser");
      setShowLogin(true);
    }
  }

  async function signOut() {
    if (support) await supabase.rpc("platform_end_support");
    await supabase.auth.signOut();
  }

  const platformReady = platformAccess?.userId === sessionUserId;
  const wantsPlatform = PLATFORM_PATHS.includes(window.location.pathname) || (platformAccess?.allowed && window.location.pathname === "/login" && new URLSearchParams(window.location.search).get("empresa") !== "1");
  if (authLoading || (sessionUser && !platformReady) || (sessionUser && organizationsLoading && !wantsPlatform)) {
    return <div className="flex min-h-screen items-center justify-center bg-gray-50"><div className="h-10 w-10 animate-spin rounded-full border-b-2 border-teal-600" /></div>;
  }
  if (!sessionUser) return showLogin ? <AuthView /> : <LandingView />;
  if (wantsPlatform) {
    if (!platformAccess?.allowed) return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6"><section className="max-w-md rounded-2xl border bg-white p-6"><h1 className="text-xl font-semibold">{platformAccess?.error ? "No se pudo verificar el acceso" : "Acceso restringido"}</h1><p className="mt-3 text-sm text-gray-600">Este panel es exclusivo del administrador de CHKDOOR.</p><a href="/login?empresa=1" className="mt-4 inline-block text-sm font-semibold text-teal-700">Volver a mi empresa</a><button onClick={signOut} className="ml-4 text-sm text-gray-500">Cerrar sesión</button></section></main>;
    return <Suspense fallback={<p role="status" className="p-8">Cargando administración…</p>}><PlatformAdminView email={sessionUser.email} onSignOut={signOut} onEnterSupport={enterSupport} /></Suspense>;
  }
  if (organizationLoadError) return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4"><section className="max-w-md rounded-2xl border border-red-100 bg-white p-6 shadow-sm"><h1 className="text-lg font-semibold text-gray-900">No se pudieron cargar tus empresas</h1><p className="mt-2 text-sm text-gray-600">{organizationLoadError}</p><button onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white">Volver a intentar</button><button onClick={signOut} className="ml-3 text-sm text-gray-500">Cerrar sesión</button></section></main>;
  if (organizations.length === 0 || showCreateOrganization) return <OrganizationSetupView
    initialCompanyName={organizations.length === 0 ? sessionUser.companyName : ""}
    contactEmail={sessionUser.email}
    onCancel={organizations.length > 0 ? () => setShowCreateOrganization(false) : undefined}
    onCreated={(organization) => {
      setOrganizations((current) => [...current, organization].sort((a, b) => a.name.localeCompare(b.name)));
      setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id);
      setShowCreateOrganization(false); setActive("company");
    }} onSignOut={signOut} />;
  if (!organizationId) return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Selecciona una empresa para continuar.</div>;

  const companyView = (organizationId: string) => {
    const premium = (content: React.ReactNode) => support?.organizationId === organizationId ? content : <PremiumGate organizationId={organizationId} onConfigure={() => { setActive("company"); setActiveSection("Configuración"); }}>{content}</PremiumGate>;
    switch (active) {
      case "dashboard": return <DashboardView onViewOvertime={() => { setOrganizationId(organizationId); if (!support) localStorage.setItem("chkdoor-selected-organization-v1", organizationId); setReportsOvertime(true); setActive("reports"); setActiveSection("Reportes"); }} onViewRecords={() => { setActive("attendance"); setActiveSection("Registros"); }} key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />;
      case "attendance": return null;
      case "employees": return <EmployeesView key={organizationId} organizationId={organizationId} />;
      case "schedules": return <SchedulesView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} />;
      case "incidents": return premium(<IncidentsView key={organizationId} organizationId={organizationId} timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} />);
      case "reports": return premium(<ReportsView timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} key={organizationId} organizationId={organizationId} overtimeOnly={reportsOvertime} />);
      case "company": return <CompanySettingsView key={organizationId} organizationId={organizationId} organizationName={organizations.find((org) => org.id === organizationId)?.name ?? ""} archived={Boolean(organizations.find((org) => org.id === organizationId)?.archived_at)} onLifecycleChanged={(action) => { setOrganizations((current) => action === "delete" ? current.filter((org) => org.id !== organizationId) : current.map((org) => org.id === organizationId ? { ...org, archived_at: action === "archive" ? new Date().toISOString() : null } : org)); setOrganizationId("all"); localStorage.setItem("chkdoor-selected-organization-v1", "all"); }} onOrganizationUpdated={(updated) => setOrganizations((current) => current.map((org) => org.id === updated.id ? { ...org, ...updated } : org))} />;
    }
  };

  const currentView = () => {
    if (active === "attendance") return <RecordsView userId={sessionUser.id} organizations={organizations.filter((org) => !org.archived_at || org.id === organizationId)} selectedCompany={organizationId} />;
    const visible = organizationId === "all" ? organizations.filter((organization) => !organization.archived_at) : organizations.filter((organization) => organization.id === organizationId);
    return <div className="space-y-8">
      {active === "company" && !support && <button type="button" onClick={() => { setShowCreateOrganization(true); }} className="inline-flex items-center gap-2 rounded-xl border border-teal-100 bg-white px-4 py-2.5 text-sm font-medium text-teal-700 hover:bg-teal-50"><Plus className="h-4 w-4" />Agregar empresa</button>}
      {visible.map((organization) => <section key={organization.id} className="space-y-5">
        {organizationId === "all" && <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3"><h2 className="text-xl font-bold text-gray-900">{organization.name}</h2><button type="button" onClick={() => { setOrganizationId(organization.id); localStorage.setItem("chkdoor-selected-organization-v1", organization.id); }} className="text-sm font-semibold text-teal-700">Ver empresa →</button></header>}
        {companyView(organization.id)}
      </section>)}
    </div>;
  };

  return (
    <div className="min-h-screen">
      {support && <div role="alert" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-amber-400 px-4 py-2.5 text-center text-sm font-semibold text-amber-950">
        <span>Modo soporte: {support.organizationName} — estás dentro de la empresa del cliente. Vence {new Date(support.expiresAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}.</span>
        <button type="button" disabled={supportBusy} onClick={() => void exitSupport()} className="rounded-lg bg-amber-950 px-3 py-1 text-amber-50 disabled:opacity-50">{supportBusy ? "Saliendo…" : "Salir del modo soporte"}</button>
      </div>}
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
                  onClick={() => { setActive(item.id); if (item.id === "reports") setReportsOvertime(false); setActiveSection(item.label); setSidebarOpen(false); }}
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
          <PlanMenuCard
            organizationId={organizationId === "all" && organizations.length === 1 ? organizations[0].id : organizationId}
            onOpenPayments={() => { setActive("company"); setActiveSection("Configuración"); setSidebarOpen(false); }}
          />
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
        <header className="panel-topbar hidden min-h-20 shrink-0 items-center justify-between gap-6 border-b border-gray-100 bg-white px-8 py-3 lg:flex">
          <label className="flex min-w-0 items-center gap-3 text-sm font-medium text-gray-600"><Building2 className="h-4 w-4 shrink-0 text-teal-600" /><span className="sr-only">Empresa activa</span><select aria-label="Empresa activa" disabled={Boolean(support)} title={support ? "Modo soporte: empresa fija hasta salir" : undefined} value={support?.organizationId ?? organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="max-w-72 truncate rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}{organization.archived_at ? " (Archivada)" : ""}</option>)}</select><span className="hidden text-sm font-semibold text-gray-900 xl:inline">Reloj checador · CHKDor</span></label>
          <div className="flex shrink-0 items-center gap-5"><LiveClock timeZone={organizations.find((org) => org.id === organizationId)?.time_zone ?? "America/Mexico_City"} /><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-blue-50 font-bold text-blue-700">{(sessionUser.fullName || sessionUser.email || "A").charAt(0).toUpperCase()}</span><div><p className="text-sm font-semibold text-gray-900">{sessionUser.fullName || sessionUser.email}</p><p className="text-xs text-gray-500">Administración</p></div></div></div>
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
          <select aria-label="Empresa" disabled={Boolean(support)} value={support?.organizationId ?? organizationId} onChange={(event) => { setOrganizationId(event.target.value); localStorage.setItem("chkdoor-selected-organization-v1", event.target.value); }} className="ml-auto max-w-40 rounded-lg border border-gray-200 px-2 py-1.5 text-xs"><option value="all">Todas las empresas</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}{organization.archived_at ? " (Archivada)" : ""}</option>)}</select>
        </header>

        {/* Content */}
        <main ref={panelMotion} className="admin-main flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto w-full">
          <div className="mb-5 flex justify-end lg:hidden"><LiveClock timeZone={organizations.find((organization) => organization.id === organizationId)?.time_zone ?? "America/Mexico_City"} /></div>
          <Suspense fallback={<p role="status" className="p-8 text-gray-500">Cargando sección…</p>}>{currentView()}</Suspense>
        </main>
      </div>

    </div>
    </div>
  );
}

export default App;
