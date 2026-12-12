import { useState, useEffect, useCallback } from "react";
import { FlaskConical, Package } from "lucide-react";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "../components/common/FeedbackBanner";
import Tests from "../components/Tests";
import PackagesTab from "../components/tests/PackagesTab";
import { fetchTestCatalog, fetchPackages, fetchStatuses } from "../services/api";
import { setCachedTestCatalog } from "../utils/limsCache";

export default function TestsPage({ route = { sub: "tests" }, navigateTo, user }) {
  const activeTab = route.sub === "packages" ? "packages" : "tests";
  const [tests, setTests] = useState([]);
  const [packages, setPackages] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const { feedback, setFeedback, clearFeedback } = useFeedback();

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [testData, pkgData, statusData] = await Promise.all([
        fetchTestCatalog(true),
        fetchPackages(true).catch(() => []),
        fetchStatuses(),
      ]);
      const validTests = Array.isArray(testData) ? testData : [];
      setTests(validTests);
      setPackages(Array.isArray(pkgData) ? pkgData : []);
      setStatuses(Array.isArray(statusData) ? statusData : []);
      setCachedTestCatalog(validTests.filter((t) => (t.ht_status || "").toLowerCase() === "active"));
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Could not load tests and packages.",
      });
    } finally {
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
      <div className="border-b border-slate-200 bg-white rounded-t-xl px-2 flex items-center gap-2 shadow-2xs">
        <button
          type="button"
          onClick={() => navigateTo?.("/tests")}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer ${
            activeTab === "tests"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          <FlaskConical size={18} />
          <span>Tests</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 font-mono font-bold">
            {tests.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo?.("/tests/packages")}
          className={`flex items-center gap-2.5 border-b-2 px-5 py-3.5 text-sm sm:text-base font-bold transition cursor-pointer ${
            activeTab === "packages"
              ? "border-teal-600 text-teal-700 bg-teal-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
          }`}
        >
          <Package size={18} />
          <span>Packages</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 font-mono font-bold">
            {packages.length}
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
          onReload={loadAll}
          setFeedback={setFeedback}
        />
      ) : (
        <Tests
          user={user}
          externalTests={tests}
          externalStatuses={statuses}
          onExternalReload={loadAll}
        />
      )}
    </div>
  );
}
