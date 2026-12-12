import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import NavBar from "./pages/NavBar.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ShortcutHelpModal from "./components/common/ShortcutHelpModal.jsx";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import { clearAllLimsCache } from "./utils/limsCache.js";
import { fetchLabSettings } from "./services/api.js";
import { saveReportConfig, normalizeReportConfig } from "./components/settings/reportConfig.js";
import { saveReceiptConfig, normalizeReceiptConfig } from "./components/patients/receiptConfig.js";
import { useRouting } from "./hooks/useRouting.js";
import { useAuth } from "./hooks/useAuth.js";
import { useKeepAlive } from "./hooks/useKeepAlive.js";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts.js";
import { Microscope } from "lucide-react";

const DashboardUI = lazy(() => import("./pages/DashboardUI.jsx"));
const PatientsPage = lazy(() => import("./pages/PatientsPage.jsx"));
const TestsPage = lazy(() => import("./pages/TestsPage.jsx"));
const Diagnosis = lazy(() => import("./components/Diagnosis.jsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.jsx"));
const CollectionPage = lazy(() => import("./pages/CollectionPage.jsx"));
const SamplesPage = lazy(() => import("./pages/SamplesPage.jsx"));
const DoctorsPage = lazy(() => import("./pages/DoctorsPage.jsx"));

export default function App() {
  const { route, navigateTo, page } = useRouting();
  const { user, isAuthenticated, loading: authLoading, login, logout, authError } = useAuth();
  // Keep Render backend alive every 13 minutes whenever app is open (especially once logged in)
  useKeepAlive(!authLoading);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [patients, setPatients] = useState([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useKeyboardShortcuts({
    enabled: isAuthenticated,
    navigateTo,
    onToggleHelp: setShortcutsOpen,
    helpOpen: shortcutsOpen,
  });

  // Ensure unauthenticated users are directed to /login in the browser URL bar
  useEffect(() => {
    if (!authLoading && !isAuthenticated && window.location.pathname !== "/login") {
      navigateTo("/login", true);
    }
  }, [authLoading, isAuthenticated, navigateTo]);

  // If user is authenticated and visits /login, automatically direct them to Dashboard (/)
  useEffect(() => {
    if (!authLoading && isAuthenticated && (window.location.pathname === "/login" || route.path === "/login")) {
      navigateTo("/", true);
    }
  }, [authLoading, isAuthenticated, route.path, navigateTo]);

  // Sync report & receipt configurations from PostgreSQL once authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetchLabSettings()
      .then((res) => {
        if (!active || !res) return;
        if (res.report_config) {
          saveReportConfig(normalizeReportConfig(res.report_config));
        }
        if (res.receipt_config) {
          saveReceiptConfig(normalizeReceiptConfig(res.receipt_config));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.lab_id]);
  // Clean logout action that clears session & browser cache and redirects to /login
  const handleLogout = useCallback(async () => {
    clearAllLimsCache();
    await logout();
    navigateTo("/login", true);
  }, [logout, navigateTo]);

  // Handle Dashboard navigation bridging paths or (page, sub)
  function handleDashboardNavigate(target, sub = "list") {
    if (typeof target === "string" && target.startsWith("/")) {
      navigateTo(target);
    } else if (target === "Patients") {
      if (sub === "new") {
        navigateTo("/patients/new");
      } else {
        navigateTo("/patients");
      }
    } else {
      navigateTo("/");
    }
  }

  // 1. Initial Authentication Check Loader
  if (authLoading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#07080a] text-zinc-200">
        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-teal-500 text-white shadow-xl shadow-teal-500/20 animate-pulse border border-teal-400/30">
          <Microscope size={36} />
        </div>
        <p className="mt-4 text-xs font-bold tracking-widest uppercase text-zinc-500">
          Loading Laboratory Workspace...
        </p>
      </div>
    );
  }

  // 2. Unauthenticated -> Show Login Screen
  if (!isAuthenticated) {
    return (
      <LoginPage
        onLoginSuccess={async (labCode, username, password) => {
          await login(labCode, username, password);
          navigateTo("/", true);
        }}
        authError={authError}
      />
    );
  }

  // 3. Authenticated -> Render Full Application with Routing & Navigation
  function renderRoutedPage() {
    switch (page) {
      case "Dashboard":
      case "Login":
        return <DashboardUI patients={patients} onNavigate={handleDashboardNavigate} />;
      case "Patients":
        return (
          <PatientsPage
            patients={patients}
            setPatients={setPatients}
            route={route}
            navigateTo={navigateTo}
          />
        );
      case "Tests":
        return <TestsPage route={route} navigateTo={navigateTo} user={user} />;
      case "Diagnosis":
        return <Diagnosis route={route} navigateTo={navigateTo} user={user} />;
      case "Settings":
        return <SettingsPage user={user} onNavigate={navigateTo} />;
      case "Samples":
        return <SamplesPage navigateTo={navigateTo} />;
      case "Collection":
        return <CollectionPage navigateTo={navigateTo} />;
      case "Doctors":
        return <DoctorsPage user={user} />;
      default:
        return (
          <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs">
            <h2 className="text-lg font-bold text-slate-800">
              Module: {page}
            </h2>
            <button
              type="button"
              onClick={() => navigateTo("/")}
              className="mt-4 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 transition"
            >
              Dashboard
            </button>
          </div>
        );
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-800 font-sans print:block print:min-h-0 print:bg-white">
      <NavBar
        activePage={page === "Login" ? "Dashboard" : page}
        navigateTo={navigateTo}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
        user={user}
        onLogout={handleLogout}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <main className="ml-18 flex-1 p-3 md:p-4 overflow-x-hidden transition-all print:ml-0 print:p-0 print:overflow-visible">
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center text-xs font-semibold text-teal-700">
                Loading module...
              </div>
            }
          >
            {renderRoutedPage()}
          </Suspense>
        </ErrorBoundary>
      </main>
      <ShortcutHelpModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
