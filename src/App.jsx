import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import NavBar from "./pages/NavBar.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ShortcutHelpModal from "./components/common/ShortcutHelpModal.jsx";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import SnowflakeLoaderOverlay from "./components/common/SnowflakeLoaderOverlay.jsx";
import { clearAllLimsCache } from "./utils/limsCache.js";
import { fetchLabSettings } from "./services/api.js";
import {
  saveReportConfig,
  normalizeReportConfig,
} from "./components/settings/reportConfig.js";
import {
  saveReceiptConfig,
  normalizeReceiptConfig,
} from "./components/patients/receiptConfig.js";
import { useRouting } from "./hooks/useRouting.js";
import { useAuth } from "./hooks/useAuth.js";
import { useKeepAlive } from "./hooks/useKeepAlive.js";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts.js";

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
  const {
    user,
    isAuthenticated,
    loading: authLoading,
    login,
    logout,
    authError,
  } = useAuth();
  // Keep Render backend alive every 13 minutes whenever app is open (especially once logged in)
  useKeepAlive(!authLoading);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [patients, setPatients] = useState([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [networkSlow, setNetworkSlow] = useState(false);

  useEffect(() => {
    function handleNetworkActivity(e) {
      setNetworkSlow(Boolean(e?.detail?.slow));
    }
    window.addEventListener("lims:network-activity", handleNetworkActivity);
    return () =>
      window.removeEventListener(
        "lims:network-activity",
        handleNetworkActivity,
      );
  }, []);

  useKeyboardShortcuts({
    enabled: isAuthenticated,
    navigateTo,
    onToggleHelp: setShortcutsOpen,
    helpOpen: shortcutsOpen,
  });

  // Ensure unauthenticated users are directed to /login in the browser URL bar
  useEffect(() => {
    if (
      !authLoading &&
      !isAuthenticated &&
      window.location.pathname !== "/login"
    ) {
      navigateTo("/login", true);
    }
  }, [authLoading, isAuthenticated, navigateTo]);

  // If user is authenticated and visits /login, automatically direct them to Dashboard (/)
  useEffect(() => {
    if (
      !authLoading &&
      isAuthenticated &&
      (window.location.pathname === "/login" || route.path === "/login")
    ) {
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
      <div className="login-light-grid min-h-screen w-full">
        <SnowflakeLoaderOverlay
          visible
          blocking
          label="Loading Labora+ LIMS"
          sublabel="Preparing laboratory workspace..."
        />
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
        return (
          <DashboardUI
            patients={patients}
            onNavigate={handleDashboardNavigate}
          />
        );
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
        if ((user?.role || "").toLowerCase() !== "developer") {
          return (
            <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
              <h2 className="text-lg font-bold text-slate-900">
                Developer Access Only
              </h2>
              <p className="mt-1 text-xs text-slate-500 max-w-md">
                System Settings, Report Canvas, and User Passwords are
                restricted to Developer accounts.
              </p>
              <button
                type="button"
                onClick={() => navigateTo("/")}
                className="mt-4 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 transition cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          );
        }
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
            <h2 className="text-lg font-bold text-slate-800">Module: {page}</h2>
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
      {/* Global Snowflake Screen Overlay for Slow Requests (> 900ms) */}
      <SnowflakeLoaderOverlay
        visible={networkSlow}
        label="Loading..."
        sublabel="Syncing with lab server"
      />
      {networkSlow && (
        <div className="fixed top-0 inset-x-0 z-[70] h-1 bg-sky-100 overflow-hidden print:hidden">
          <div className="h-full w-1/3 bg-teal-500 animate-[pulse_1s_ease-in-out_infinite] rounded-r-full" />
        </div>
      )}

      <NavBar
        activePage={page === "Login" ? "Dashboard" : page}
        navigateTo={navigateTo}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
        user={user}
        onLogout={handleLogout}
      />
      <main className="ml-0 md:ml-18 min-w-0 flex-1 px-3 pt-17 pb-20 md:p-4 md:pt-4 md:pb-4 overflow-x-hidden transition-all print:ml-0 print:p-0 print:overflow-visible">
        <ErrorBoundary>
          <Suspense
            fallback={
              <SnowflakeLoaderOverlay
                visible
                label="Loading Module"
                sublabel="Preparing view..."
              />
            }
          >
            {renderRoutedPage()}
          </Suspense>
        </ErrorBoundary>
      </main>
      {/* <ShortcutHelpModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      /> */}
    </div>
  );
}
