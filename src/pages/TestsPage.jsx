import { useState, useEffect, useCallback, useRef } from "react";
import { FlaskConical, Package } from "lucide-react";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "../components/common/FeedbackBanner";
import Tests from "../components/Tests";
import PackagesTab from "../components/tests/PackagesTab";
import { fetchTestCatalog, fetchPackages, fetchStatuses } from "../services/api";
import {
  getCachedFullTestCatalog,
  setCachedFullTestCatalog,
  getCachedPackages,
  setCachedPackages,
  setCachedTestCatalog,
} from "../utils/limsCache";

const MIN_SKELETON_MS = 300;

export default function TestsPage({ route = { sub: "tests" }, navigateTo, user }) {
  const activeTab = route.sub === "packages" ? "packages" : "tests";

  const initialCachedTests = getCachedFullTestCatalog();
  const initialCachedPackages = getCachedPackages();

  const [tests, setTests] = useState(() =>
    Array.isArray(initialCachedTests) ? initialCachedTests : [],
  );
  const [packages, setPackages] = useState(() =>
    Array.isArray(initialCachedPackages) ? initialCachedPackages : [],
  );
  const [statuses, setStatuses] = useState([]);
  // Only block with skeleton on cold load (no cache); cached data renders instantly while refreshing in background
  const [isLoading, setIsLoading] = useState(() => !Array.isArray(initialCachedTests));
  const [loadError, setLoadError] = useState("");
  const hasLoadedOnceRef = useRef(Array.isArray(initialCachedTests));
  const { feedback, setFeedback, clearFeedback } = useFeedback();

  const loadAll = useCallback(async ({ showSkeleton = !hasLoadedOnceRef.current } = {}) => {
    const startedAt = Date.now();
    if (showSkeleton) {
      setIsLoading(true);
    }
    setLoadError("");
    try {
      const [testData, pkgData, statusData] = await Promise.all([
        fetchTestCatalog(true),
        fetchPackages(true).catch(() => []),
        fetchStatuses(),
      ]);
      const validTests = Array.isArray(testData) ? testData : [];
      const validPackages = Array.isArray(pkgData) ? pkgData : [];
      setTests(validTests);
      setPackages(validPackages);
      setStatuses(Array.isArray(statusData) ? statusData : []);

      setCachedFullTestCatalog(validTests);
      setCachedPackages(validPackages);
      setCachedTestCatalog(validTests.filter((t) => (t.ht_status || "").toLowerCase() === "active"));
      hasLoadedOnceRef.current = true;
    } catch (err) {
      const msg = err.message || "Could not load tests and packages.";
      setLoadError(msg);
      setFeedback({ type: "error", message: msg });
    } finally {
      if (showSkeleton) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < MIN_SKELETON_MS) {
          await new Promise((resolve) => setTimeout(resolve, MIN_SKELETON_MS - elapsed));
        }
      }
      setIsLoading(false);
    }
  }, [setFeedback]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="w-full max-w-[1600px] space-y-4">
      {/* Top Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tests &amp; Packages
          </h1>
        </div>
      </div>

      {/* Upper Sub-Navigation Tabs matching Patient Section */}
      <div className="border-b border-slate-200 bg-white rounded-t-xl px-2 flex items-center gap-2 shadow-2xs overflow-x-auto">
        <button
          type="button"
          onClick={() => navigateTo?.("/tests")}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer shrink-0 ${
            activeTab === "tests"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          <FlaskConical size={18} />
          <span>Tests</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 font-mono font-bold">
            {isLoading && tests.length === 0 ? "…" : tests.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo?.("/tests/packages")}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer shrink-0 ${
            activeTab === "packages"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          <Package size={18} />
          <span>Packages</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 font-mono font-bold">
            {isLoading && packages.length === 0 ? "…" : packages.length}
          </span>
        </button>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={clearFeedback} compact />

      {activeTab === "packages" ? (
        <PackagesTab
          packages={packages}
          tests={tests}
          statuses={statuses}
          isLoading={isLoading}
          loadError={loadError}
          onReload={() => loadAll({ showSkeleton: true })}
          setFeedback={setFeedback}
        />
      ) : (
        <Tests
          user={user}
          externalTests={tests}
          externalStatuses={statuses}
          externalLoading={isLoading}
          externalError={loadError}
          onExternalReload={() => loadAll({ showSkeleton: true })}
        />
      )}
    </div>
  );
}
