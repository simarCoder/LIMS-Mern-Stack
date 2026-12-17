 import { useCallback, useEffect, useRef, useState } from "react";
import {
  Wallet,
  Banknote,
  Smartphone,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Search,
  RefreshCw,
  FileText,
  Receipt,
  X,
  CalendarDays,
  Layers,
} from "lucide-react";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "../components/common/FeedbackBanner";
import {
  fetchCollectionsPaginated,
  fetchCollectionPeriods,
  settleOrderPayment,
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
import { toISODate } from "../utils/dateFilter";
import PaginationBar from "../components/common/PaginationBar";

const fmtMoney = (val) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function buildPresetRange(presetType) {
  const now = new Date();
  if (presetType === "all") return { type: "all", fromDate: null, toDate: null };
  if (presetType === "today") {
    const t = toISODate(now);
    return { type: "today", fromDate: t, toDate: t };
  }
  if (presetType === "yesterday") {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    const ys = toISODate(y);
    return { type: "yesterday", fromDate: ys, toDate: ys };
  }
  if (presetType === "this_month") {
    return {
      type: "this_month",
      fromDate: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)),
      toDate: toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  if (presetType === "last_month") {
    return {
      type: "last_month",
      fromDate: toISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      toDate: toISODate(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }
  return getTodayRange();
}

export default function CollectionPage({ navigateTo }) {
  const initialView = getSavedViewState("collection", {
    dateRange: getTodayRange(),
    search: "",
    statusTab: "all",
    modeFilter: "all",
    cardScope: "period",
    showMonthWise: false,
    page: 1,
  });

  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({
    total_orders: 0,
    paid_count: 0,
    due_count: 0,
    total_subtotal: 0,
    total_discount: 0,
    total_billed: 0,
    total_collected: 0,
    total_due: 0,
    cash_collected: 0,
    online_collected: 0,
    card_collected: 0,
  });
  const [dateRange, setDateRange] = useState(initialView.dateRange || getTodayRange());
  const [search, setSearch] = useState(initialView.search || "");
  const [statusTab, setStatusTab] = useState(initialView.statusTab || "all");
  const [modeFilter, setModeFilter] = useState(initialView.modeFilter || "all");
  const [cardScope, setCardScope] = useState(initialView.cardScope || "period");
  const [showMonthWise, setShowMonthWise] = useState(Boolean(initialView.showMonthWise));
  const [monthsBreakdown, setMonthsBreakdown] = useState([]);
  const [periodsMap, setPeriodsMap] = useState(null);
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [page, setPage] = useState(initialView.page || 1);
  const [totalCount, setTotalCount] = useState(0);
  const [bufferedCount, setBufferedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const { feedback, setFeedback, clearFeedback } = useFeedback();

  // Settlement modal state
  const [settleModal, setSettleModal] = useState({
    isOpen: false,
    order: null,
    amount: "",
    paymentMode: "Cash",
    notes: "",
    submitting: false,
  });

  const searchDebounceRef = useRef(null);

  useEffect(() => {
    saveViewState("collection", {
      dateRange,
      search,
      statusTab,
      modeFilter,
      cardScope,
      showMonthWise,
      page,
    });
  }, [dateRange, search, statusTab, modeFilter, cardScope, showMonthWise, page]);

  const loadPeriodBreakdown = useCallback(
    async (searchQuery = search) => {
      setPeriodsLoading(true);
      try {
        const res = await fetchCollectionPeriods({ q: searchQuery });
        setPeriodsMap(res?.periods || null);
        setMonthsBreakdown(Array.isArray(res?.months) ? res.months : []);
      } catch {
        // Non-blocking background breakdown fetch
      } finally {
        setPeriodsLoading(false);
      }
    },
    [search]
  );

  const loadCollections = useCallback(
    async ({
      searchQuery = search,
      status = statusTab,
      mode = modeFilter,
      scope = cardScope,
      range = dateRange,
      targetPage = page,
      forceRefresh = false,
    } = {}) => {
      const filterParts = {
        q: (searchQuery || "").trim(),
        status: status || "all",
        mode: mode || "all",
        scope: scope || "period",
        type: range?.type || "today",
        from: range?.fromDate || "",
        to: range?.toDate || "",
      };

      if (!forceRefresh) {
        const cached = getCachedPageFromBatch("collection", filterParts, targetPage);
        if (cached) {
          setOrders(cached.items);
          setTotalCount(cached.total);
          setBufferedCount(cached.bufferedCount);
          if (cached.summary) setSummary(cached.summary);
          setLoading(false);
          return;
        }
      } else {
        invalidateDomainCache("collection");
      }

      setLoading(true);
      try {
        const { backendPage } = buildBatchKey("collection", filterParts, targetPage);
        const res = await fetchCollectionsPaginated({
          q: filterParts.q,
          status: filterParts.status,
          mode: filterParts.mode,
          cardScope: filterParts.scope,
          dateRange: range,
          page: backendPage,
          limit: BATCH_LIMIT,
        });
        setCachedBatch("collection", filterParts, targetPage, res);
        const slice = getCachedPageFromBatch("collection", filterParts, targetPage);
        if (slice) {
          setOrders(slice.items);
          setTotalCount(slice.total);
          setBufferedCount(slice.bufferedCount);
          if (slice.summary) setSummary(slice.summary);
        } else {
          setOrders(Array.isArray(res?.items) ? res.items : []);
          setTotalCount(Number(res?.total || 0));
          setBufferedCount(Array.isArray(res?.items) ? res.items.length : 0);
          if (res?.summary) setSummary(res.summary);
        }
      } catch (err) {
        setFeedback({
          type: "error",
          message: err.message || "Failed to load collections summary.",
        });
      } finally {
        setLoading(false);
      }
    },
    [search, statusTab, modeFilter, cardScope, dateRange, page]
  );

  useEffect(() => {
    void loadCollections({
      searchQuery: search,
      status: statusTab,
      mode: modeFilter,
      scope: cardScope,
      range: dateRange,
      targetPage: page,
    });
    if (showMonthWise) {
      void loadPeriodBreakdown(search);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSearchChange(val) {
    setSearch(val);
    setPage(1);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      void loadCollections({
        searchQuery: val,
        status: statusTab,
        mode: modeFilter,
        scope: cardScope,
        range: dateRange,
        targetPage: 1,
      });
      if (showMonthWise) void loadPeriodBreakdown(val);
    }, 250);
  }

  function handleDateRangeChange(nextRange) {
    setDateRange(nextRange);
    setPage(1);
    void loadCollections({
      searchQuery: search,
      status: statusTab,
      mode: modeFilter,
      scope: cardScope,
      range: nextRange,
      targetPage: 1,
    });
  }

  function handleQuickTimeChunk(presetType) {
    const nextRange = buildPresetRange(presetType);
    handleDateRangeChange(nextRange);
  }

  function handleToggleCardScope() {
    const nextScope = cardScope === "period" ? "filtered" : "period";
    setCardScope(nextScope);
    void loadCollections({
      searchQuery: search,
      status: statusTab,
      mode: modeFilter,
      scope: nextScope,
      range: dateRange,
      targetPage: page,
    });
  }

  function handleToggleMonthWise() {
    const next = !showMonthWise;
    setShowMonthWise(next);
    if (next) {
      void loadPeriodBreakdown(search);
    }
  }

  function handleSelectMonthChunk(m) {
    const nextRange = {
      type: "custom",
      fromDate: m.fromDate,
      toDate: m.toDate,
      monthLabel: m.label,
    };
    handleDateRangeChange(nextRange);
  }

  function handleStatusChange(nextStatus) {
    setStatusTab(nextStatus);
    setPage(1);
    void loadCollections({
      searchQuery: search,
      status: nextStatus,
      mode: modeFilter,
      scope: cardScope,
      range: dateRange,
      targetPage: 1,
    });
  }

  function handleModeChange(nextMode) {
    setModeFilter(nextMode);
    setPage(1);
    void loadCollections({
      searchQuery: search,
      status: statusTab,
      mode: nextMode,
      scope: cardScope,
      range: dateRange,
      targetPage: 1,
    });
  }

  function handlePageChange(nextPage) {
    setPage(nextPage);
    void loadCollections({
      searchQuery: search,
      status: statusTab,
      mode: modeFilter,
      scope: cardScope,
      range: dateRange,
      targetPage: nextPage,
    });
  }

  function openSettleModal(order) {
    setSettleModal({
      isOpen: true,
      order,
      amount: String(Number(order.due_amount || 0).toFixed(2)),
      paymentMode: "Cash",
      notes: "",
      submitting: false,
    });
  }

  async function handleConfirmSettle(e) {
    e.preventDefault();
    const order = settleModal.order;
    if (!order) return;

    const amt = parseFloat(settleModal.amount);
    if (Number.isNaN(amt) || amt <= 0) {
      setFeedback({ type: "error", message: "Please enter a valid payment amount." });
      return;
    }

    setSettleModal((prev) => ({ ...prev, submitting: true }));
    try {
      await settleOrderPayment(order.id, {
        amount: amt,
        payment_mode: settleModal.paymentMode,
        notes: settleModal.notes || "Balance collection",
      });
      invalidateDomainCache("collection");
      invalidateDomainCache("patients");
      invalidateDomainCache("diagnosis");
      setSettleModal({
        isOpen: false,
        order: null,
        amount: "",
        paymentMode: "Cash",
        notes: "",
        submitting: false,
      });
      setFeedback({
        type: "success",
        message: `Collected ${fmtMoney(amt)} (${settleModal.paymentMode}) for ${order.order_no}.`,
      });
      void loadCollections({
        searchQuery: search,
        status: statusTab,
        mode: modeFilter,
        scope: cardScope,
        range: dateRange,
        targetPage: page,
        forceRefresh: true,
      });
      if (showMonthWise) void loadPeriodBreakdown(search);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Payment collection failed." });
      setSettleModal((prev) => ({ ...prev, submitting: false }));
    }
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-600 text-white shadow-xs">
            <Wallet size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Collections & Balance Ledger
            </h1>
            <p className="text-xs text-slate-500">
              Date-filtered cash, Credit (Online/UPI), card totals, and patient balance due settlements.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadCollections({
              searchQuery: search,
              status: statusTab,
              mode: modeFilter,
              scope: cardScope,
              range: dateRange,
              targetPage: page,
              forceRefresh: true,
            });
            if (showMonthWise) void loadPeriodBreakdown(search);
          }}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-teal-600" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Feedback Banner */}
      <FeedbackBanner feedback={feedback} onDismiss={clearFeedback} compact />

      {/* Money & Balance Summarization Time-Chunk Toggle Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            <CalendarDays size={13} className="text-teal-600" />
            <span>Cards Period:</span>
          </span>
          {[
            { id: "today", label: "Today" },
            { id: "yesterday", label: "Yesterday" },
            { id: "this_month", label: "This Month" },
            { id: "last_month", label: "Last Month" },
            { id: "all", label: "All Time" },
          ].map((chunk) => {
            const active = dateRange?.type === chunk.id;
            const pSummary = periodsMap?.[chunk.id];
            return (
              <button
                key={chunk.id}
                type="button"
                onClick={() => handleQuickTimeChunk(chunk.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "bg-teal-600 text-white shadow-2xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{chunk.label}</span>
                {pSummary && (
                  <span
                    className={`font-mono text-[10px] ${
                      active ? "text-teal-100" : "text-slate-500"
                    }`}
                  >
                    {fmtMoney(pSummary.total_collected)}
                  </span>
                )}
              </button>
            );
          })}
          {dateRange?.type === "custom" && (
            <span className="inline-flex items-center rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-[11px] font-bold text-teal-800">
              {dateRange.monthLabel ||
                `${dateRange.fromDate || ""} → ${dateRange.toDate || ""}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMonthWise}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
              showMonthWise
                ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Layers size={13} />
            <span>{showMonthWise ? "Hide Month-Wise" : "Month-Wise Totals"}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCardScope}
            title="Toggle whether cards show the full selected time chunk or strictly the active Status/Mode filter"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
              cardScope === "filtered"
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span>
              Cards: {cardScope === "filtered" ? "Filtered View" : "Full Period"}
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Month-Wise Comparison Strip */}
      {showMonthWise && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-900">
              Month-Wise Collection Breakdown (Click any month to view its cards & ledger)
            </span>
            {periodsLoading && (
              <span className="text-[11px] font-semibold text-indigo-600 inline-flex items-center gap-1">
                <RefreshCw size={12} className="animate-spin" />
                Updating...
              </span>
            )}
          </div>
          {monthsBreakdown.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {monthsBreakdown.map((m) => {
                const isSelectedMonth =
                  dateRange?.fromDate === m.fromDate && dateRange?.toDate === m.toDate;
                return (
                  <button
                    key={m.month_key}
                    type="button"
                    onClick={() => handleSelectMonthChunk(m)}
                    className={`text-left rounded-lg border p-2.5 transition cursor-pointer ${
                      isSelectedMonth
                        ? "border-indigo-500 bg-white ring-1 ring-indigo-500 shadow-xs"
                        : "border-slate-200 bg-white hover:border-indigo-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{m.label}</span>
                      <span className="font-mono text-[10.5px] font-semibold text-slate-500">
                        {m.total_orders} bills
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono text-sm font-black text-emerald-700">
                        {fmtMoney(m.total_collected)}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-rose-700">
                        Due {fmtMoney(m.total_due)}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                      Cash {fmtMoney(m.cash_collected)} · UPI {fmtMoney(m.online_collected)} · Card {fmtMoney(m.card_collected)}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No monthly billing data available yet.</p>
          )}
        </div>
      )}

      {/* Money & Balance Summarization Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Total Billed</span>
            <Receipt size={15} className="text-slate-600" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-slate-900">
            {fmtMoney(summary.total_billed)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono">
            {summary.total_orders} bills · Disc {fmtMoney(summary.total_discount)}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            <span>Total Collected</span>
            <CheckCircle2 size={15} className="text-emerald-700" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-emerald-900">
            {fmtMoney(summary.total_collected)}
          </div>
          <div className="mt-1 text-[11px] text-emerald-700 font-semibold">
            {summary.paid_count} fully paid orders
          </div>
        </div>

        <div className="rounded-xl border border-teal-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-teal-800">
            <span>Cash Collected</span>
            <Banknote size={15} className="text-teal-700" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-slate-900">
            {fmtMoney(summary.cash_collected)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Physical cash drawer</div>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-indigo-800">
            <span>Credit (Online/UPI)</span>
            <Smartphone size={15} className="text-indigo-700" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-indigo-950">
            {fmtMoney(summary.online_collected)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">UPI / Online bank credits</div>
        </div>

        <div className="rounded-xl border border-sky-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-sky-800">
            <span>Card Payments</span>
            <CreditCard size={15} className="text-sky-700" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-slate-900">
            {fmtMoney(summary.card_collected)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Debit / Credit POS</div>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-rose-800">
            <span>Balance Due</span>
            <AlertCircle size={15} className="text-rose-700" />
          </div>
          <div className="mt-2 text-xl font-black font-mono text-rose-900">
            {fmtMoney(summary.total_due)}
          </div>
          <div className="mt-1 text-[11px] font-bold text-rose-700">
            {summary.due_count} pending due {summary.due_count === 1 ? "bill" : "bills"}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status & Mode Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              {[
                { id: "all", label: `All (${summary.total_orders})` },
                { id: "due", label: `Balance Due (${summary.due_count})` },
                { id: "paid", label: `Completed (${summary.paid_count})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleStatusChange(tab.id)}
                  className={`rounded-md px-3 py-1.5 font-bold transition cursor-pointer ${
                    statusTab === tab.id
                      ? "bg-teal-600 text-white shadow-2xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              {[
                { id: "all", label: "All Modes" },
                { id: "cash", label: "Cash" },
                { id: "online", label: "Credit (Online/UPI)" },
                { id: "card", label: "Card" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`rounded-md px-2.5 py-1.5 font-semibold transition cursor-pointer ${
                    modeFilter === m.id
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search */}
          <div className="relative w-full lg:w-72">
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

        {/* Date Filter Bar */}
        <div className="border-t border-slate-100 pt-2.5">
          <DateFilterBar
            range={dateRange}
            onRangeChange={handleDateRangeChange}
            totalCount={totalCount}
          />
        </div>
      </div>

      {/* Collections Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-teal-700 flex items-center justify-center gap-2">
            <RefreshCw size={15} className="animate-spin" />
            <span>Loading collections ledger...</span>
          </div>
        ) : orders.length > 0 ? (
          <>
            {/* Mobile Collection Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-200">
              {orders.map((order) => {
                const p = order.patient || {};
                const due = Number(order.due_amount || 0);
                const paid = Number(order.paid_amount || 0);
                const total = Number(order.total || 0);
                const isPaid = due <= 0.009;
                return (
                  <div key={order.id} className="p-3.5 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 rounded px-1.5 py-0.5">
                            {order.order_no}
                          </span>
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {p.patient_name || "—"}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {p.patientId || `P${p.id || ""}`} · {order.payment_mode || "Cash"}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                          isPaid
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : paid > 0
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-rose-50 border-rose-200 text-rose-800"
                        }`}
                      >
                        {isPaid ? "Completed" : paid > 0 ? "Partial" : "Due"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-200/80 p-2 text-center font-mono text-[11px]">
                      <div>
                        <span className="block text-[9.5px] uppercase text-slate-500">Total</span>
                        <strong className="text-slate-900">{fmtMoney(total)}</strong>
                      </div>
                      <div>
                        <span className="block text-[9.5px] uppercase text-slate-500">Paid</span>
                        <strong className="text-emerald-700">{fmtMoney(paid)}</strong>
                      </div>
                      <div>
                        <span className="block text-[9.5px] uppercase text-slate-500">Due</span>
                        <strong className={isPaid ? "text-slate-400" : "text-rose-700"}>
                          {isPaid ? "₹0" : fmtMoney(due)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => openSettleModal(order)}
                          className="flex-1 rounded-lg bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                        >
                          Collect Due
                        </button>
                      )}
                      {p.id && (
                        <button
                          type="button"
                          onClick={() => navigateTo?.(`/patients/${p.id}/receipt`)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <FileText size={13} />
                          <span>Receipt</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Receipt</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Tests</th>
                    <th className="px-4 py-3">Payment Mode</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Due Balance</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date / Time</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const p = order.patient || {};
                    const due = Number(order.due_amount || 0);
                    const paid = Number(order.paid_amount || 0);
                    const total = Number(order.total || 0);
                    const isPaid = due <= 0.009;
                    const modeStr = order.payment_mode || "Cash";
                    const isOnline =
                      modeStr.toLowerCase().includes("online") ||
                      modeStr.toLowerCase().includes("upi");

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">
                          {order.order_no}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{p.patient_name || "—"}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {p.patientId || `P${p.id || ""}`}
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
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${
                              isOnline
                                ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                                : modeStr.toLowerCase().includes("card")
                                ? "bg-sky-50 border-sky-200 text-sky-800"
                                : "bg-slate-100 border-slate-200 text-slate-800"
                            }`}
                          >
                            {modeStr}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-800">
                          {fmtMoney(total)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                          {fmtMoney(paid)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-black ${
                            isPaid ? "text-slate-400" : "text-rose-700"
                          }`}
                        >
                          {isPaid ? "₹0.00" : fmtMoney(due)}
                        </td>
                        <td className="px-4 py-3">
                          {isPaid ? (
                            <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                              Completed
                            </span>
                          ) : paid > 0 ? (
                            <span className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                              Partial
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10.5px] font-bold text-rose-800">
                              Due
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
                            {!isPaid && (
                              <button
                                type="button"
                                onClick={() => openSettleModal(order)}
                                className="rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-700 transition cursor-pointer"
                              >
                                Collect Due
                              </button>
                            )}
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
            No billing records found for the selected filter.
          </div>
        )}
      </div>

      {/* Collect Balance Due Modal */}
      {settleModal.isOpen && settleModal.order && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmSettle}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Collect Balance Due
                </h3>
                <p className="text-xs text-slate-500">
                  Receipt {settleModal.order.order_no} ·{" "}
                  {settleModal.order.patient?.patient_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleModal((p) => ({ ...p, isOpen: false }))}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 grid grid-cols-3 gap-2 text-xs text-center">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Total</span>
                <strong className="font-mono text-slate-900">
                  {fmtMoney(settleModal.order.total)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Paid</span>
                <strong className="font-mono text-emerald-700">
                  {fmtMoney(settleModal.order.paid_amount)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Due</span>
                <strong className="font-mono text-rose-700">
                  {fmtMoney(settleModal.order.due_amount)}
                </strong>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Amount Collected (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Number(settleModal.order.due_amount || 0)}
                  value={settleModal.amount}
                  onChange={(e) =>
                    setSettleModal((p) => ({ ...p, amount: e.target.value }))
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Payment Mode *
                </label>
                <select
                  value={settleModal.paymentMode}
                  onChange={(e) =>
                    setSettleModal((p) => ({ ...p, paymentMode: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold text-slate-800 outline-none focus:border-teal-600"
                >
                  <option value="Cash">Cash</option>
                  <option value="Credit (Online / UPI)">Credit (Online / UPI)</option>
                  <option value="Card (Debit / Credit)">Card (Debit / Credit)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={settleModal.notes}
                  onChange={(e) =>
                    setSettleModal((p) => ({ ...p, notes: e.target.value }))
                  }
                  placeholder="e.g. UPI ref / counter settlement"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSettleModal((p) => ({ ...p, isOpen: false }))}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={settleModal.submitting}
                className="rounded-lg bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                {settleModal.submitting ? "Saving..." : "Confirm Payment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
