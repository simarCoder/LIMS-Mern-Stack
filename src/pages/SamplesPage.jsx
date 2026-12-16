import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlaskConical,
  RefreshCw,
  Search,
  Check,
  Clock,
  TestTube2,
  FileText,
  X,
  Barcode,
} from "lucide-react";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "../components/common/FeedbackBanner";
import {
  fetchSamplesPaginated,
  updateOrderSpecimens,
} from "../services/api";
import {
  BATCH_LIMIT,
  buildBatchKey,
  getCachedPageFromBatch,
  getSavedViewState,
  getTodayRange,
  invalidateDomainCache,
  saveViewState,
  setCachedBatch,
} from "../utils/limsCache";
import DateFilterBar from "../components/common/DateFilterBar";
import PaginationBar from "../components/common/PaginationBar";
import SampleCollectionModal from "../components/specimens/SampleCollectionModal";
import PrintBarcodeLabels from "../components/specimens/PrintBarcodeLabels";
import { ensureSpecimensHaveBarcodes, mapTestsToSpecimens } from "../components/specimens/tubeTypes";

export default function SamplesPage({ navigateTo }) {
  const initialView = getSavedViewState("samples", {
    dateRange: getTodayRange(),
    search: "",
    statusTab: "all",
    page: 1,
  });

  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, collected: 0 });
  const [dateRange, setDateRange] = useState(initialView.dateRange || getTodayRange());
  const [search, setSearch] = useState(initialView.search || "");
  const [statusTab, setStatusTab] = useState(initialView.statusTab || "all");
  const [page, setPage] = useState(initialView.page || 1);
  const [totalCount, setTotalCount] = useState(0);
  const [bufferedCount, setBufferedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const { feedback, setFeedback, clearFeedback } = useFeedback();
  const [modalState, setModalState] = useState({
    isOpen: false,
    order: null,
    patient: null,
    initialSpecimens: [],
  });
  const [barcodeModalState, setBarcodeModalState] = useState({
    isOpen: false,
    order: null,
    patient: null,
    specimens: [],
  });

  const searchDebounceRef = useRef(null);

  useEffect(() => {
    saveViewState("samples", { dateRange, search, statusTab, page });
  }, [dateRange, search, statusTab, page]);

  const loadSamples = useCallback(
    async ({
      searchQuery = search,
      status = statusTab,
      range = dateRange,
      targetPage = page,
      forceRefresh = false,
    } = {}) => {
      const filterParts = {
        q: (searchQuery || "").trim(),
        status: status || "all",
        type: range?.type || "today",
        from: range?.fromDate || "",
        to: range?.toDate || "",
      };

      if (!forceRefresh) {
        const cached = getCachedPageFromBatch("samples", filterParts, targetPage);
        if (cached) {
          setOrders(cached.items);
          setTotalCount(cached.total);
          setBufferedCount(cached.bufferedCount);
          if (cached.counts) setCounts(cached.counts);
          setLoading(false);
          return;
        }
      } else {
        invalidateDomainCache("samples");
      }

      setLoading(true);
      try {
        const { backendPage } = buildBatchKey("samples", filterParts, targetPage);
        const res = await fetchSamplesPaginated({
          q: filterParts.q,
          status: filterParts.status,
          dateRange: range,
          page: backendPage,
          limit: BATCH_LIMIT,
        });
        setCachedBatch("samples", filterParts, targetPage, res);
        const slice = getCachedPageFromBatch("samples", filterParts, targetPage);
        if (slice) {
          setOrders(slice.items);
          setTotalCount(slice.total);
          setBufferedCount(slice.bufferedCount);
          if (slice.counts) setCounts(slice.counts);
        } else {
          setOrders(Array.isArray(res?.items) ? res.items : []);
          setTotalCount(Number(res?.total || 0));
          setBufferedCount(Array.isArray(res?.items) ? res.items.length : 0);
          if (res?.counts) setCounts(res.counts);
        }
      } catch (err) {
        setFeedback({
          type: "error",
          message: err.message || "Failed to load sample collection queue.",
        });
      } finally {
        setLoading(false);
      }
    },
    [search, statusTab, dateRange, page]
  );

  useEffect(() => {
    void loadSamples({
      searchQuery: search,
      status: statusTab,
      range: dateRange,
      targetPage: page,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearchChange(val) {
    setSearch(val);
    setPage(1);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      void loadSamples({ searchQuery: val, status: statusTab, range: dateRange, targetPage: 1 });
    }, 250);
  }

  function handleStatusChange(nextStatus) {
    setStatusTab(nextStatus);
    setPage(1);
    void loadSamples({ searchQuery: search, status: nextStatus, range: dateRange, targetPage: 1 });
  }

  function handleDateRangeChange(nextRange) {
    setDateRange(nextRange);
    setPage(1);
    void loadSamples({ searchQuery: search, status: statusTab, range: nextRange, targetPage: 1 });
  }

  function handlePageChange(nextPage) {
    setPage(nextPage);
    void loadSamples({ searchQuery: search, status: statusTab, range: dateRange, targetPage: nextPage });
  }

  function openTubeModal(order) {
    const raw =
      order.specimens && order.specimens.length > 0
        ? order.specimens
        : mapTestsToSpecimens(order.items || [], order);
    const initialSpecimens = ensureSpecimensHaveBarcodes(raw, order);
    setModalState({
      isOpen: true,
      order,
      patient: order.patient || null,
      initialSpecimens,
    });
  }

  function openBarcodeModal(order) {
    const raw =
      order.specimens && order.specimens.length > 0
        ? order.specimens
        : mapTestsToSpecimens(order.items || [], order);
    const specimens = ensureSpecimensHaveBarcodes(raw, order);
    setBarcodeModalState({
      isOpen: true,
      order,
      patient: order.patient || null,
      specimens,
    });
  }

  async function handleSaveSpecimens(savedSpecimens) {
    const order = modalState.order;
    if (!order) return;
    const allCollected =
      savedSpecimens.length > 0 && savedSpecimens.every((s) => Boolean(s.collected));
    const anyCollected = savedSpecimens.some((s) => Boolean(s.collected));
    const nextCollected = allCollected || anyCollected;
    const wasCollected = Boolean(order.sample_collected);

    try {
      const res = await updateOrderSpecimens(
        order.id,
        {
          specimens: savedSpecimens,
          sample_collected: nextCollected,
        },
        { lite: true }
      );
      invalidateDomainCache("samples");
      invalidateDomainCache("patients");
      invalidateDomainCache("diagnosis");
      setModalState({ isOpen: false, order: null, patient: null, initialSpecimens: [] });
      setFeedback({
        type: "success",
        message: `Sample tubes updated for ${order.order_no} (${order.patient?.patient_name || ""}).`,
      });

      if (wasCollected !== nextCollected) {
        setCounts((prev) => ({
          ...prev,
          pending: Math.max(0, prev.pending + (nextCollected ? -1 : 1)),
          collected: Math.max(0, prev.collected + (nextCollected ? 1 : -1)),
        }));
      }

      const updatedOrder = res?.order || {
        ...order,
        specimens: savedSpecimens,
        sample_collected: nextCollected,
      };
      const removedByFilter =
        (statusTab === "pending" && nextCollected) ||
        (statusTab === "collected" && !nextCollected);

      if (removedByFilter) {
        setOrders((prev) => prev.filter((o) => o.id !== order.id));
        setTotalCount((prev) => Math.max(0, prev - 1));
      } else {
        setOrders((prev) =>
          prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
        );
      }
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to update sample tubes." });
    }
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-600 text-white shadow-xs">
            <FlaskConical size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Sample & Tube Collection Queue
            </h1>
            <p className="text-xs text-slate-500">
              Track color-coded tubes, confirm collection status, and manage sample intake by date.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            void loadSamples({
              searchQuery: search,
              status: statusTab,
              range: dateRange,
              targetPage: page,
              forceRefresh: true,
            })
          }
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-teal-600" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Feedback Banner */}
      <FeedbackBanner feedback={feedback} onDismiss={clearFeedback} compact />

      {/* Filter Bar */}
      <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: "all", label: "All Samples", count: counts.all },
              { id: "pending", label: "Pending Collection", count: counts.pending },
              { id: "collected", label: "Collected", count: counts.collected },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleStatusChange(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer shrink-0 ${
                  statusTab === tab.id
                    ? "bg-teal-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                    statusTab === tab.id ? "bg-teal-800 text-white" : "bg-white text-slate-700"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-shortcut-search="true"
              placeholder="Search receipt, patient, ID... (/)"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-xs text-slate-900 outline-none focus:border-teal-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-2.5">
          <DateFilterBar
            range={dateRange}
            onRangeChange={handleDateRangeChange}
            totalCount={totalCount}
          />
        </div>
      </div>

      {/* Samples Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-teal-700 flex items-center justify-center gap-2">
            <RefreshCw size={15} className="animate-spin" />
            <span>Loading sample queue...</span>
          </div>
        ) : orders.length > 0 ? (
          <>
            {/* Mobile Sample Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-200">
              {orders.map((order) => {
                const p = order.patient || {};
                const tubes =
                  order.specimens && order.specimens.length > 0
                    ? order.specimens
                    : mapTestsToSpecimens(order.items || [], order);
                return (
                  <div key={order.id} className="p-3.5 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5">
                            {order.order_no}
                          </span>
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {p.patient_name || "—"}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {p.patientId || `P${p.id || ""}`} · {p.patient_gender || "—"}
                        </div>
                      </div>
                      {order.sample_collected ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                          <Check size={11} strokeWidth={3} />
                          <span>Collected</span>
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                          <Clock size={11} />
                          <span>Pending</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {tubes.map((t, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-800"
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: t.tubeDef?.capColor || "#0d9488" }}
                          />
                          <span>{t.specimenName || t.tubeDef?.name}</span>
                          {t.quantity > 1 && <strong className="font-mono">x{t.quantity}</strong>}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openTubeModal(order)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                      >
                        <TestTube2 size={13} />
                        <span>{order.sample_collected ? "Edit Tubes" : "Collect Tubes"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openBarcodeModal(order)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <Barcode size={13} />
                        <span>Barcodes</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Order / Receipt</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Tests</th>
                    <th className="px-4 py-3">Required Tubes</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date / Time</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const p = order.patient || {};
                    const tubes =
                      order.specimens && order.specimens.length > 0
                        ? order.specimens
                        : mapTestsToSpecimens(order.items || [], order);

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {order.order_no}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{p.patient_name || "—"}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {p.patientId || `P${p.id || ""}`} · {p.patient_gender || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-44">
                            {(order.items || []).map((it) => (
                              <span
                                key={it.id}
                                className="rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800"
                              >
                                {it.ht_code}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5 max-w-xs">
                            {tubes.map((t, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-800"
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: t.tubeDef?.capColor || "#0d9488" }}
                                />
                                <span>{t.specimenName || t.tubeDef?.name}</span>
                                {t.quantity > 1 && <strong className="font-mono">x{t.quantity}</strong>}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {order.sample_collected ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              <Check size={12} strokeWidth={3} />
                              <span>Collected</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              <Clock size={12} />
                              <span>Pending</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {order.created_at
                            ? new Date(order.created_at).toLocaleString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openTubeModal(order)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700 transition cursor-pointer"
                            >
                              <TestTube2 size={13} />
                              <span>{order.sample_collected ? "Edit Tubes" : "Collect Tubes"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openBarcodeModal(order)}
                              title="Print Sample Barcodes"
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 transition cursor-pointer"
                            >
                              <Barcode size={13} />
                              <span>Barcodes</span>
                            </button>
                            {p.id && (
                              <button
                                type="button"
                                onClick={() => navigateTo?.(`/patients/${p.id}/receipt`)}
                                title="View Receipt"
                                className="grid h-7 w-7 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <FileText size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              total={totalCount}
              currentCount={orders.length}
              onPageChange={handlePageChange}
              isLoading={loading}
              bufferedCount={bufferedCount}
            />
          </>
        ) : (
          <div className="p-12 text-center text-xs font-semibold text-slate-400">
            No sample collection orders found for the selected filter.
          </div>
        )}
      </div>

      {/* Tube Collection Modal */}
      {modalState.isOpen && (
        <SampleCollectionModal
          key={`samples_${modalState.order?.id || "modal"}`}
          isOpen={modalState.isOpen}
          initialSpecimens={modalState.initialSpecimens}
          patient={modalState.patient}
          order={modalState.order}
          onSave={handleSaveSpecimens}
          onClose={() =>
            setModalState({ isOpen: false, order: null, patient: null, initialSpecimens: [] })
          }
        />
      )}

      {/* Separate Barcode Label Print Modal */}
      {barcodeModalState.isOpen && (
        <PrintBarcodeLabels
          key={`barcodes_${barcodeModalState.order?.id || "modal"}`}
          isOpen={barcodeModalState.isOpen}
          order={barcodeModalState.order}
          patient={barcodeModalState.patient}
          specimens={barcodeModalState.specimens}
          onClose={() =>
            setBarcodeModalState({ isOpen: false, order: null, patient: null, specimens: [] })
          }
        />
      )}
    </div>
  );
}
