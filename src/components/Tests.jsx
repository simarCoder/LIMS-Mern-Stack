import { Fragment, useState, useEffect, useMemo, useCallback } from "react";
import {
  FlaskConical,
  Plus,
  Search,
  Save,
  RotateCcw,
  Pencil,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  X,
  Lock,
  ArrowUp,
  ArrowDown,
  Heading,
  TestTube2,
  Calculator,
} from "lucide-react";
import { validateFormula } from "../utils/formulaEval";
import { TUBES_CATALOG, getTubeById } from "./specimens/tubeTypes";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "./common/FeedbackBanner";
import {
  fetchTestCatalog,
  fetchStatuses,
  createTest,
  updateTest,
  updateTestSequence,
  deleteTest as deleteTestApi,
} from "../services/api";
import {
  invalidateDomainCache,
  invalidateTestCatalogCache,
  setCachedTestCatalog,
} from "../utils/limsCache";
import {
  validateReferenceRange,
  normalizeReferenceRange,
} from "../utils/referenceRange";

// Custom crisp SVG icon for Sub-Test Sequence & Headings Manager
function SequenceSvgIcon({ className = "w-3.5 h-3.5" }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 5h2M4 10h2M4 15h2" />
      <path d="M9 5h7M9 10h7M9 15h7" />
      <path d="M14 2l2 2-2 2M14 13l2 2-2 2" />
    </svg>
  );
}

function createBlankSubTest(sequenceNumber = 1, type = "Numeric") {
  return {
    st_name: "",
    st_type: type,
    st_unit: "",
    st_method: "",
    st_default_value: "",
    st_ref_ranges: "",
    st_interpretation: "",
    st_formula: "",
    st_print_seq: sequenceNumber,
  };
}

function createBlankHeadTest(defaultStatusId = 1) {
  return {
    head_test_id: null,
    ht_code: "",
    ht_name: "",
    ht_heading: "Haematology",
    ht_type: "Profile",
    ht_amount: "",
    ht_status_id: defaultStatusId,
    ht_ref_ranges: "",
    ht_interpretation: "",
    ht_specimen_type: "serum_sst",
    custom_tube_label: "",
    ht_sample_volume: "",
    ht_tat: "",
    ht_fasting_required: false,
    ht_notes: "",
    sub_tests: [createBlankSubTest(1)],
  };
}

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600";
const labelClass = "block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1";

export default function Tests({
  user,
  externalTests,
  externalStatuses,
  externalLoading,
  externalError = "",
  onExternalReload,
}) {
  const [tests, setTests] = useState(() => externalTests || []);
  const [statuses, setStatuses] = useState(() => externalStatuses || []);
  const [isLoading, setIsLoading] = useState(() =>
    externalTests !== undefined ? Boolean(externalLoading) : true,
  );
  const [localError, setLocalError] = useState("");

  // Form state
  const [form, setForm] = useState(() => createBlankHeadTest(1));
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // Search and filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  // Notifications & modals
  const { feedback, setFeedback, clearFeedback } = useFeedback();
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [expandedRowId, setExpandedRowId] = useState(null);

  // Dedicated Sequence & Headings Manager sub-window state
  const [sequenceModal, setSequenceModal] = useState({
    isOpen: false,
    test: null,
    items: [],
    newHeadingName: "",
    isSaving: false,
    sourceMode: "catalog", // "catalog" (saves straight to API) or "form" (updates open form)
  });

  // Role permissions: Admin and Developer can freely update test codes
  const canEditCode = useMemo(() => {
    if (!form.head_test_id) return true; // New test creation is always editable
    const role = (user?.role || "").toLowerCase();
    return role === "developer" || role === "admin";
  }, [form.head_test_id, user?.role]);

  // Sync external props when rendered inside TestsPage
  useEffect(() => {
    if (Array.isArray(externalTests)) {
      setTests(externalTests);
    }
  }, [externalTests]);

  useEffect(() => {
    if (externalLoading !== undefined) {
      setIsLoading(Boolean(externalLoading));
    }
  }, [externalLoading]);

  useEffect(() => {
    if (Array.isArray(externalStatuses)) {
      setStatuses(externalStatuses);
    }
  }, [externalStatuses]);

  // Load catalog and statuses from API
  const loadCatalog = useCallback(async () => {
    if (onExternalReload) {
      await onExternalReload();
      return;
    }
    const startedAt = Date.now();
    setIsLoading(true);
    setLocalError("");
    try {
      const [testData, statusData] = await Promise.all([
        fetchTestCatalog(true),
        fetchStatuses(),
      ]);
      const list = Array.isArray(testData) ? testData : [];
      setTests(list);
      setCachedTestCatalog(
        list.filter((t) => (t.ht_status || "Active").toLowerCase() === "active"),
      );
      setStatuses(Array.isArray(statusData) ? statusData : []);
    } catch (err) {
      const msg = err.message || "Failed to load laboratory test catalog.";
      setLocalError(msg);
      setFeedback({
        type: "error",
        message: msg,
      });
    } finally {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 300) {
        await new Promise((r) => setTimeout(r, 300 - elapsed));
      }
      setIsLoading(false);
    }
  }, [onExternalReload, setFeedback]);

  useEffect(() => {
    if (externalTests !== undefined) return undefined;
    let active = true;
    const startedAt = Date.now();
    Promise.all([fetchTestCatalog(true), fetchStatuses()])
      .then(async ([testData, statusData]) => {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 300) {
          await new Promise((r) => setTimeout(r, 300 - elapsed));
        }
        if (active) {
          const list = Array.isArray(testData) ? testData : [];
          setTests(list);
          setCachedTestCatalog(
            list.filter((t) => (t.ht_status || "Active").toLowerCase() === "active"),
          );
          setStatuses(Array.isArray(statusData) ? statusData : []);
          setIsLoading(false);
        }
      })
      .catch(async (err) => {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 300) {
          await new Promise((r) => setTimeout(r, 300 - elapsed));
        }
        if (active) {
          const msg = err.message || "Failed to load test catalog.";
          setLocalError(msg);
          setFeedback({
            type: "error",
            message: msg,
          });
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [externalTests, setFeedback]);

  const effectiveLoading = externalTests !== undefined ? Boolean(externalLoading) : isLoading;
  const effectiveError = externalError || localError;

  // Department categories
  const categories = useMemo(() => {
    const set = new Set();
    tests.forEach((t) => {
      if (t.ht_heading) set.add(t.ht_heading);
    });
    return ["All", ...Array.from(set)];
  }, [tests]);

  // Filtered test catalog
  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((t) => {
      const matchesSearch =
        !q ||
        t.ht_name.toLowerCase().includes(q) ||
        t.ht_code.toLowerCase().includes(q) ||
        (t.ht_heading || "").toLowerCase().includes(q);
      const matchesCategory =
        selectedCategory === "All" || t.ht_heading === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [tests, searchQuery, selectedCategory]);

  function handleFormChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function addSubTest(type = "Numeric") {
    setForm((prev) => ({
      ...prev,
      sub_tests: [
        ...prev.sub_tests,
        createBlankSubTest(prev.sub_tests.length + 1, type),
      ],
    }));
  }

  // Open Dedicated Sequence & Headings Swapper Sub-Window
  function openSequenceManager(testObj, sourceMode = "catalog") {
    const rawSubs = Array.isArray(testObj?.sub_tests) ? testObj.sub_tests : [];
    const sorted = [...rawSubs]
      .sort((a, b) => (a.st_print_seq || 999) - (b.st_print_seq || 999))
      .map((st, i) => ({ ...st, st_print_seq: i + 1 }));
    setSequenceModal({
      isOpen: true,
      test: testObj,
      items: sorted,
      newHeadingName: "",
      isSaving: false,
      sourceMode,
    });
  }

  // Swap item at fromIndex directly with item at targetSeq (1-based) and keep clean 1..N
  function handleSequenceSwap(fromIndex, targetPos1Based) {
    const toIndex = targetPos1Based - 1;
    setSequenceModal((prev) => {
      if (toIndex < 0 || toIndex >= prev.items.length || fromIndex === toIndex) {
        return prev;
      }
      const next = [...prev.items];
      const temp = next[fromIndex];
      next[fromIndex] = next[toIndex];
      next[toIndex] = temp;
      return {
        ...prev,
        items: next.map((item, idx) => ({ ...item, st_print_seq: idx + 1 })),
      };
    });
  }

  function handleAddHeadingInModal() {
    const title = sequenceModal.newHeadingName.trim();
    if (!title) return;
    setSequenceModal((prev) => {
      const next = [
        ...prev.items,
        {
          ...createBlankSubTest(prev.items.length + 1, "Heading"),
          st_name: title,
        },
      ];
      return {
        ...prev,
        newHeadingName: "",
        items: next.map((item, idx) => ({ ...item, st_print_seq: idx + 1 })),
      };
    });
  }

  function handleRemoveItemInModal(index) {
    setSequenceModal((prev) => ({
      ...prev,
      items: prev.items
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({ ...item, st_print_seq: idx + 1 })),
    }));
  }

  async function handleSaveSequenceModal() {
    if (!sequenceModal.test) return;
    const normalized = sequenceModal.items.map((item, idx) => ({
      ...item,
      st_name: (item.st_name || "").trim(),
      st_print_seq: idx + 1,
    }));

    if (sequenceModal.sourceMode === "form") {
      setForm((prev) => ({ ...prev, sub_tests: normalized }));
      setSequenceModal((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    setSequenceModal((prev) => ({ ...prev, isSaving: true }));
    try {
      const res = await updateTestSequence(sequenceModal.test.head_test_id, normalized);
      const updatedTest = res?.test;
      if (updatedTest) {
        setTests((prev) => {
          const next = prev.map((t) =>
            t.head_test_id === updatedTest.head_test_id ? updatedTest : t
          );
          setCachedTestCatalog(next.filter((t) => (t.ht_status || "Active").toLowerCase() === "active"));
          return next;
        });
      }
      invalidateDomainCache("diagnosis");
      setSequenceModal({
        isOpen: false,
        test: null,
        items: [],
        newHeadingName: "",
        isSaving: false,
        sourceMode: "catalog",
      });
      setFeedback({
        type: "success",
        message: `Sequence (1–${normalized.length}) & headings saved for "${sequenceModal.test.ht_name}".`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Could not save sub-test sequence.",
      });
      setSequenceModal((prev) => ({ ...prev, isSaving: false }));
    }
  }

  function removeSubTest(index) {
    setForm((prev) => ({
      ...prev,
      sub_tests: prev.sub_tests.filter((_, i) => i !== index),
    }));
  }

  function handleSubTestChange(index, field, value) {
    setForm((prev) => {
      const updated = [...prev.sub_tests];
      const next = { ...updated[index], [field]: value };
      if (field === "st_type" && value === "Calculated" && !(next.st_method || "").trim()) {
        next.st_method = "Calculated";
      }
      updated[index] = next;
      return { ...prev, sub_tests: updated };
    });
  }

  function startEdit(test) {
    const specRaw = test.ht_specimen_type || "";
    const isCustomTube = specRaw.startsWith("custom:");
    setForm({
      head_test_id: test.head_test_id,
      ht_code: test.ht_code,
      ht_name: test.ht_name,
      ht_heading: test.ht_heading || "Haematology",
      ht_type: test.ht_type || "Profile",
      ht_amount: String(test.ht_amount || 0),
      ht_status_id: test.ht_status_id || 1,
      ht_ref_ranges: test.ht_ref_ranges || "",
      ht_interpretation: test.ht_interpretation || "",
      ht_specimen_type: isCustomTube ? "__custom__" : (specRaw || "serum_sst"),
      custom_tube_label: isCustomTube ? specRaw.slice(7) : "",
      ht_sample_volume: test.ht_sample_volume || "",
      ht_tat: test.ht_tat || "",
      ht_fasting_required: Boolean(test.ht_fasting_required),
      ht_notes: test.ht_notes || "",
      sub_tests: Array.isArray(test.sub_tests) && test.sub_tests.length > 0
        ? test.sub_tests.map((st, i) => ({
            sub_test_id: st.sub_test_id,
            st_name: st.st_name || "",
            st_type: st.st_type || "Numeric",
            st_unit: st.st_unit || "",
            st_method: st.st_method || "",
            st_default_value: st.st_default_value || "",
            st_ref_ranges: st.st_ref_ranges || "",
            st_interpretation: st.st_interpretation || "",
            st_formula: st.st_formula || "",
            st_print_seq: st.st_print_seq || i + 1,
          }))
        : [createBlankSubTest(1)],
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setForm(createBlankHeadTest(statuses[0]?.status_id || 1));
    setShowForm(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSaving(true);
    setFeedback({ type: "", message: "" });

    try {
      if (!form.ht_code.trim()) {
        throw new Error("Test code is required (e.g. CBC).");
      }
      if (!form.ht_name.trim()) {
        throw new Error("Test name is required.");
      }
      const parsedAmount = parseInt(form.ht_amount, 10);
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        throw new Error("Billing price must be a valid whole number.");
      }

      for (let i = 0; i < form.sub_tests.length; i++) {
        if (!form.sub_tests[i].st_name.trim()) {
          throw new Error(`Parameter #${i + 1} must have a name.`);
        }
      }

      const resolvedTube =
        form.ht_specimen_type === "__custom__"
          ? `custom:${(form.custom_tube_label || "Custom Tube").trim()}`
          : form.ht_specimen_type || "serum_sst";

      const invalidRefMessages = [];
      const siblingNames = form.sub_tests
        .filter((s) => (s.st_type || "").toLowerCase() !== "heading")
        .map((s) => (s.st_name || "").trim())
        .filter(Boolean);
      const cleanedSubTests = form.sub_tests.map((st, i) => {
        const isHeading = (st.st_type || "").toLowerCase() === "heading";
        if (isHeading) {
          return {
            ...st,
            st_name: st.st_name.trim(),
            st_formula: "",
            st_print_seq: i + 1,
          };
        }
        const check = validateReferenceRange(st.st_ref_ranges);
        if (!check.valid) {
          invalidRefMessages.push(`${st.st_name || `Row ${i + 1}`}: ${check.errors[0]}`);
        }
        const formulaCheck = validateFormula(st.st_formula, siblingNames);
        if (!formulaCheck.valid) {
          invalidRefMessages.push(`${st.st_name || `Row ${i + 1}`} formula: ${formulaCheck.error}`);
        }
        return {
          ...st,
          st_name: st.st_name.trim(),
          st_ref_ranges: check.normalized,
          st_formula: (st.st_formula || "").trim(),
          st_print_seq: i + 1,
        };
      });

      if (invalidRefMessages.length > 0) {
        setFeedback({
          type: "error",
          message: `Fix reference range format: ${invalidRefMessages[0]}`,
        });
        setIsSaving(false);
        return;
      }

      const payload = {
        ht_code: form.ht_code.trim().toUpperCase(),
        ht_name: form.ht_name.trim(),
        ht_heading: form.ht_heading,
        ht_type: form.ht_type,
        ht_amount: parsedAmount,
        ht_status_id: form.ht_status_id,
        ht_ref_ranges: normalizeReferenceRange(form.ht_ref_ranges),
        ht_interpretation: form.ht_interpretation.trim(),
        ht_specimen_type: resolvedTube,
        ht_sample_volume: form.ht_sample_volume.trim(),
        ht_tat: form.ht_tat.trim(),
        ht_fasting_required: Boolean(form.ht_fasting_required),
        ht_notes: form.ht_notes.trim(),
        sub_tests: cleanedSubTests,
      };

      if (form.head_test_id) {
        await updateTest(form.head_test_id, payload);
        setFeedback({
          type: "success",
          message: `Test "${payload.ht_name}" updated successfully.`,
        });
      } else {
        await createTest(payload);
        setFeedback({
          type: "success",
          message: `New test panel "${payload.ht_name}" added to catalog.`,
        });
      }

      invalidateDomainCache("diagnosis");
      invalidateTestCatalogCache();
      resetForm();
      invalidateDomainCache("diagnosis");
      invalidateTestCatalogCache();
      await loadCatalog();
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Failed to save test. Please check inputs.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(test) {
    try {
      await deleteTestApi(test.head_test_id);
      setFeedback({
        type: "success",
        message: `Test "${test.ht_name}" removed.`,
      });
      invalidateDomainCache("diagnosis");
      invalidateTestCatalogCache();
      await loadCatalog();
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Cannot delete test. It may be linked to previous orders.",
      });
    } finally {
      setDeleteCandidate(null);
    }
  }

  return (
    <div className="w-full max-w-[1600px] space-y-3.5">
      {/* Compact Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-teal-600 text-white shrink-0">
            <FlaskConical size={18} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">Test Catalog</h1>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-mono font-bold text-slate-700">
                {tests.length}
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-shortcut-search="true"
              placeholder="Search code or test name... (/)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 outline-none focus:border-teal-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={loadCatalog}
            disabled={effectiveLoading}
            title="Refresh catalog"
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw size={14} className={effectiveLoading ? "animate-spin text-teal-600" : ""} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (showForm) {
                resetForm();
              } else {
                setForm(createBlankHeadTest(statuses[0]?.status_id || 1));
                setShowForm(true);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition shadow-xs cursor-pointer ${
              showForm
                ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                : "bg-teal-600 text-white hover:bg-teal-700"
            }`}
          >
            {showForm ? <RotateCcw size={14} /> : <Plus size={14} />}
            <span>{showForm ? "Close Form" : "Add Test Panel"}</span>
          </button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      <FeedbackBanner feedback={feedback} onDismiss={clearFeedback} compact />

      {/* High-Density Compact Test Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-teal-200 bg-white p-4 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-bold text-slate-900">
              {form.head_test_id ? `Edit Test: ${form.ht_name}` : "New Test Panel"}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                <Save size={13} />
                <span>{isSaving ? "Saving..." : "Save Test"}</span>
              </button>
            </div>
          </div>

          {/* Master Details Row 1 */}
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 text-xs">
            {/* Code */}
            <div className="col-span-2 sm:col-span-2">
              <label className={labelClass}>
                <span>Code *</span>
                {!canEditCode && (
                  <span className="text-[10px] text-amber-600 font-normal ml-1 inline-flex items-center gap-0.5">
                    <Lock size={10} /> Locked
                  </span>
                )}
              </label>
              <input
                type="text"
                name="ht_code"
                disabled={!canEditCode}
                value={form.ht_code}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, ht_code: e.target.value.toUpperCase() }))
                }
                placeholder="e.g. CBC"
                className={`${inputClass} font-mono font-bold uppercase ${
                  !canEditCode ? "bg-slate-100 text-slate-500 cursor-not-allowed" : ""
                }`}
                required
              />
            </div>

            {/* Test Name */}
            <div className="col-span-2 sm:col-span-4">
              <label className={labelClass}>Test Name *</label>
              <input
                type="text"
                name="ht_name"
                value={form.ht_name}
                onChange={handleFormChange}
                placeholder="e.g. Complete Blood Count (CBC)"
                className={inputClass}
                required
              />
            </div>

            {/* Department */}
            <div className="col-span-1 sm:col-span-2">
              <label className={labelClass}>Department</label>
              <select
                name="ht_heading"
                value={form.ht_heading}
                onChange={handleFormChange}
                className={inputClass}
              >
                <option value="Haematology">Haematology</option>
                <option value="Biochemistry">Biochemistry</option>
                <option value="Clinical Pathology">Clinical Pathology</option>
                <option value="Endocrinology">Endocrinology</option>
                <option value="Microbiology">Microbiology</option>
                <option value="Serology">Serology</option>
                <option value="Immunology">Immunology</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {/* Price */}
            <div className="col-span-1 sm:col-span-2">
              <label className={labelClass}>Price (₹) *</label>
              <input
                type="number"
                name="ht_amount"
                min="0"
                step="1"
                value={form.ht_amount}
                onChange={handleFormChange}
                placeholder="350"
                className={inputClass}
                required
              />
            </div>

            {/* Status */}
            <div className="col-span-1 sm:col-span-1">
              <label className={labelClass}>Status</label>
              <select
                name="ht_status_id"
                value={form.ht_status_id}
                onChange={handleFormChange}
                className={inputClass}
              >
                {statuses.map((s) => (
                  <option key={s.status_id} value={s.status_id}>
                    {s.status}
                  </option>
                ))}
              </select>
            </div>

            {/* Type */}
            <div className="col-span-1 sm:col-span-1">
              <label className={labelClass}>Type</label>
              <select
                name="ht_type"
                value={form.ht_type}
                onChange={handleFormChange}
                className={inputClass}
              >
                <option value="Profile">Profile</option>
                <option value="Single">Single</option>
                <option value="Panel">Panel</option>
              </select>
            </div>
          </div>

          {/* Master Details Row 2: Specimen Tube, Sample Volume, TAT, Fasting, Prep Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            {/* Test Tube / Specimen Container */}
            <div className="sm:col-span-4">
              <label className={labelClass}>
                <span className="inline-flex items-center gap-1">
                  <TestTube2 size={12} className="text-teal-600" />
                  <span>Specimen / Test Tube *</span>
                </span>
              </label>
              <div className="flex items-center gap-2">
                {(() => {
                  const selTube =
                    form.ht_specimen_type === "__custom__"
                      ? { capColor: "#0d9488", name: form.custom_tube_label || "Custom" }
                      : getTubeById(form.ht_specimen_type);
                  return (
                    <span
                      className="h-4 w-4 rounded-full shrink-0 border border-black/20 shadow-2xs"
                      style={{ backgroundColor: selTube?.capColor || "#eab308" }}
                      title={selTube?.name || "Tube Color"}
                    />
                  );
                })()}
                <select
                  name="ht_specimen_type"
                  value={form.ht_specimen_type}
                  onChange={handleFormChange}
                  className={inputClass}
                >
                  {TUBES_CATALOG.map((tube) => (
                    <option key={tube.id} value={tube.id}>
                      {tube.name} — {tube.additive}
                    </option>
                  ))}
                  <option value="__custom__">Custom Tube / Container...</option>
                </select>
              </div>
              {form.ht_specimen_type === "__custom__" && (
                <input
                  type="text"
                  name="custom_tube_label"
                  value={form.custom_tube_label}
                  onChange={handleFormChange}
                  placeholder="Enter custom tube/container name..."
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            {/* Sample Volume */}
            <div className="sm:col-span-2">
              <label className={labelClass}>Sample Volume</label>
              <input
                type="text"
                name="ht_sample_volume"
                value={form.ht_sample_volume}
                onChange={handleFormChange}
                placeholder="e.g. 3 mL"
                className={inputClass}
              />
            </div>

            {/* Turnaround Time */}
            <div className="sm:col-span-2">
              <label className={labelClass}>TAT (Turnaround)</label>
              <input
                type="text"
                name="ht_tat"
                value={form.ht_tat}
                onChange={handleFormChange}
                placeholder="e.g. 2 Hours"
                className={inputClass}
              />
            </div>

            {/* Fasting Required */}
            <div className="sm:col-span-2 flex flex-col justify-end pb-1">
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={Boolean(form.ht_fasting_required)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      ht_fasting_required: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded text-teal-600 focus:ring-teal-500"
                />
                <span>Fasting Required</span>
              </label>
            </div>

            {/* Reference Summary */}
            <div className="sm:col-span-2">
              <label className={labelClass}>Panel Ref. Summary</label>
              <input
                type="text"
                name="ht_ref_ranges"
                value={form.ht_ref_ranges}
                onChange={handleFormChange}
                placeholder="Optional panel note"
                className={inputClass}
              />
            </div>

            {/* Collection / Prep Instructions */}
            <div className="sm:col-span-5">
              <label className={labelClass}>Collection &amp; Preparation Notes</label>
              <input
                type="text"
                name="ht_notes"
                value={form.ht_notes}
                onChange={handleFormChange}
                placeholder="e.g. Avoid hemolysis, centrifuge within 30 mins..."
                className={inputClass}
              />
            </div>

            {/* Clinical Interpretation (Multi-line) */}
            <div className="sm:col-span-7">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Clinical Interpretation / Report Notes
                </label>
                <div className="flex items-center gap-1.5 text-[10px]">
                  {[
                    ["Correlate Clinically", "Please correlate results with clinical history and examination."],
                    ["Repeat if Abnormal", "Elevated/abnormal values should be confirmed with repeat sampling."],
                  ].map(([lbl, txt]) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          ht_interpretation: prev.ht_interpretation
                            ? `${prev.ht_interpretation}\n${txt}`
                            : txt,
                        }))
                      }
                      className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                    >
                      + {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                name="ht_interpretation"
                rows={2}
                value={form.ht_interpretation}
                onChange={handleFormChange}
                placeholder="Printed below this test panel on patient diagnostic reports..."
                className={inputClass}
              />
            </div>
          </div>

          {/* Sub-Test Parameters (High Density Table to Eliminate Scrolling) */}
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-slate-800">
                Reportable Parameters & Section Headings ({form.sub_tests.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSequenceManager(form, "form")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <SequenceSvgIcon className="w-3.5 h-3.5 text-teal-700" />
                  <span>Arrange Sequence</span>
                </button>
                <button
                  type="button"
                  onClick={() => addSubTest("Heading")}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                >
                  <Heading size={13} />
                  <span>Add Heading</span>
                </button>
                <button
                  type="button"
                  onClick={() => addSubTest("Numeric")}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-xs font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add Parameter</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      sub_tests: [
                        ...prev.sub_tests,
                        {
                          ...createBlankSubTest(prev.sub_tests.length + 1, "Calculated"),
                          st_method: "Calculated",
                        },
                      ],
                    }));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Calculator size={13} />
                  <span>Add Calculated</span>
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-[11px] text-sky-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Reference Range Format:</strong>{" "}
                <code className="font-mono bg-white/80 px-1 rounded">13.0 - 17.0</code> or{" "}
                <code className="font-mono bg-white/80 px-1 rounded">Male: ___ - ___, Female: ___ - ___</code>{" "}
                (also <code className="font-mono bg-white/80 px-1 rounded">&lt; 200</code>,{" "}
                <code className="font-mono bg-white/80 px-1 rounded">&gt; 40</code>). Extra spaces are cleaned automatically; do not write{" "}
                <code className="font-mono text-rose-700 bg-rose-50 px-1 rounded">1.3 &gt; 5.0</code>.
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-2.5 py-1.5 w-8 text-center">#</th>
                    <th className="px-2.5 py-1.5 w-44">Parameter Name *</th>
                    <th className="px-2.5 py-1.5 w-20">Unit</th>
                    <th className="px-2.5 py-1.5 w-36">Reference Range</th>
                    <th className="px-2.5 py-1.5 w-28">Method</th>
                    <th className="px-2.5 py-1.5 w-24">Default</th>
                    <th className="px-2.5 py-1.5 w-40">Param Interpretation</th>
                    <th className="px-2.5 py-1.5 w-24">Type</th>
                    <th className="px-2 py-1.5 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {form.sub_tests.map((st, index) => {
                    const isHeading = (st.st_type || "").toLowerCase() === "heading";
                    const isCalculated =
                      !isHeading &&
                      ((st.st_type || "").toLowerCase() === "calculated" ||
                        (st.st_method || "").toLowerCase().includes("calculated") ||
                        Boolean((st.st_formula || "").trim()));
                    const siblingNames = form.sub_tests
                      .filter((_, idx) => idx !== index)
                      .filter((s) => (s.st_type || "").toLowerCase() !== "heading")
                      .map((s) => (s.st_name || "").trim())
                      .filter(Boolean);
                    const formulaCheck = isCalculated
                      ? validateFormula(st.st_formula, [
                          ...siblingNames,
                          (st.st_name || "").trim(),
                        ].filter(Boolean))
                      : { valid: true };
                    return (
                    <Fragment key={index}>
                    <tr
                      className={
                        isHeading
                          ? "bg-indigo-50/50"
                          : isCalculated
                            ? "bg-amber-50/30 hover:bg-amber-50/50"
                            : "hover:bg-slate-50/50"
                      }
                    >
                      <td className="px-2.5 py-1 text-center font-mono text-slate-500 font-bold">
                        {index + 1}
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          value={st.st_name}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_name", e.target.value)
                          }
                          placeholder={isHeading ? "Section Heading (e.g. DIFFERENTIAL COUNT)" : "e.g. Haemoglobin"}
                          className={`w-full rounded border px-2 py-1 text-xs focus:border-teal-600 focus:outline-none ${
                            isHeading
                              ? "border-indigo-300 bg-white font-bold text-indigo-950 uppercase tracking-wide"
                              : "border-slate-200 text-slate-900"
                          }`}
                          required
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          disabled={isHeading}
                          value={isHeading ? "" : st.st_unit}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_unit", e.target.value)
                          }
                          placeholder={isHeading ? "—" : "g/dL"}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100/60"
                        />
                      </td>
                      <td className="px-2 py-1 align-top">
                        {(() => {
                          const refCheck = isHeading
                            ? { valid: true, errors: [], suggestion: null }
                            : validateReferenceRange(st.st_ref_ranges);
                          return (
                            <div className="space-y-1">
                              <input
                                type="text"
                                disabled={isHeading}
                                value={isHeading ? "" : st.st_ref_ranges}
                                onChange={(e) =>
                                  handleSubTestChange(index, "st_ref_ranges", e.target.value)
                                }
                                onBlur={(e) => {
                                  if (!isHeading) {
                                    handleSubTestChange(
                                      index,
                                      "st_ref_ranges",
                                      normalizeReferenceRange(e.target.value),
                                    );
                                  }
                                }}
                                placeholder={
                                  isHeading
                                    ? "Section Heading"
                                    : "Male: ___ - ___, Female: ___ - ___"
                                }
                                className={`w-full rounded border px-2 py-1 text-xs text-slate-900 focus:outline-none disabled:bg-slate-100/60 ${
                                  !refCheck.valid
                                    ? "border-rose-400 bg-rose-50/60 focus:border-rose-600"
                                    : "border-slate-200 focus:border-teal-600"
                                }`}
                              />
                              {!refCheck.valid && (
                                <div className="flex items-start justify-between gap-1 text-[10px] text-rose-700 leading-tight">
                                  <span>{refCheck.errors[0]}</span>
                                  {refCheck.suggestion && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSubTestChange(index, "st_ref_ranges", refCheck.suggestion)
                                      }
                                      className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white hover:bg-rose-700 cursor-pointer"
                                    >
                                      Fix
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          disabled={isHeading}
                          value={isHeading ? "" : st.st_method}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_method", e.target.value)
                          }
                          placeholder={isHeading ? "—" : "Cyanmethemoglobin"}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100/60"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          disabled={isHeading}
                          value={isHeading ? "" : st.st_default_value}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_default_value", e.target.value)
                          }
                          placeholder={isHeading ? "—" : "Optional"}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100/60"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="text"
                          disabled={isHeading}
                          value={isHeading ? "" : st.st_interpretation}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_interpretation", e.target.value)
                          }
                          placeholder={isHeading ? "—" : "Optional note"}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100/60"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <select
                          value={st.st_type}
                          onChange={(e) =>
                            handleSubTestChange(index, "st_type", e.target.value)
                          }
                          className="w-full rounded border border-slate-200 px-1 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                        >
                          <option value="Numeric">Numeric</option>
                          <option value="Calculated">Calculated</option>
                          <option value="Text">Text</option>
                          <option value="Heading">Heading</option>
                        </select>
                      </td>
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => removeSubTest(index)}
                          title="Remove parameter"
                          className="rounded p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                    {isCalculated && (
                      <tr className="bg-amber-50/40 border-b border-amber-200/70">
                        <td></td>
                        <td colSpan={8} className="px-2 pb-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                              <Calculator size={11} />
                              Formula:
                            </span>
                            <input
                              type="text"
                              value={st.st_formula || ""}
                              onChange={(e) =>
                                handleSubTestChange(index, "st_formula", e.target.value)
                              }
                              placeholder="e.g. ({Serum Iron} / {TIBC (Total Iron Binding Capacity)}) * 100"
                              className={`flex-1 min-w-[260px] rounded border px-2 py-1 font-mono text-[11px] focus:outline-none ${
                                formulaCheck.valid
                                  ? "border-amber-300 bg-white text-slate-900 focus:border-teal-600"
                                  : "border-rose-400 bg-rose-50 text-rose-900 focus:border-rose-600"
                              }`}
                            />
                            {!formulaCheck.valid && (
                              <span className="text-[10px] font-semibold text-rose-700">
                                {formulaCheck.error}
                              </span>
                            )}
                            {siblingNames.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] text-slate-500">Insert:</span>
                                {siblingNames.slice(0, 8).map((sib) => (
                                  <button
                                    key={sib}
                                    type="button"
                                    onClick={() =>
                                      handleSubTestChange(
                                        index,
                                        "st_formula",
                                        `${(st.st_formula || "").trim()}${
                                          (st.st_formula || "").trim() ? " " : ""
                                        }{${sib}}`
                                      )
                                    }
                                    className="rounded border border-amber-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
                                    title={`Insert {${sib}} into formula`}
                                  >
                                    +{sib}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      )}

      {/* Category Pills Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedCategory === cat
                ? "bg-teal-600 text-white shadow-2xs"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* High-Density Catalog Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {effectiveLoading && tests.length === 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 w-24">Code</th>
                  <th className="px-4 py-2.5">Test Name & Department</th>
                  <th className="px-3 py-2.5 w-24">Type</th>
                  <th className="px-3 py-2.5 w-28">Parameters</th>
                  <th className="px-4 py-2.5 w-28 text-right">Price</th>
                  <th className="px-3 py-2.5 w-20 text-center">Status</th>
                  <th className="px-4 py-2.5 w-24 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[1, 2, 3, 4, 5].map((i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-2.5">
                      <div className="h-4 w-12 rounded bg-slate-200" />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="h-4 w-36 rounded bg-slate-200 mb-1" />
                      <div className="h-3 w-20 rounded bg-slate-100" />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="h-4 w-14 rounded bg-slate-200" />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="h-4 w-12 rounded bg-slate-200" />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="h-4 w-14 rounded bg-slate-200 ml-auto" />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <div className="h-4 w-12 rounded bg-emerald-100/70 mx-auto" />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="h-6 w-12 rounded bg-slate-100 ml-auto" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-center gap-2 border-t border-slate-100 bg-slate-50/60 py-3 text-xs font-semibold text-teal-700">
              <RefreshCw size={13} className="animate-spin text-teal-600" />
              <span>Fetching laboratory test catalog...</span>
            </div>
          </div>
        ) : filteredTests.length > 0 ? (
          <>
          {/* Mobile Test Catalog Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {filteredTests.map((test) => {
              const isExpanded = expandedRowId === test.head_test_id;
              const paramCount = test.sub_tests?.length || 0;
              const tube = getTubeById(test.ht_specimen_type);
              return (
                <div key={test.head_test_id} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                          {test.ht_code}
                        </span>
                        <span className="font-bold text-slate-900 text-sm">
                          {test.ht_name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {test.ht_heading || "General"} · {test.ht_type || "Profile"}
                        {tube ? ` · ${tube.name}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-slate-900 font-mono text-sm">
                        ₹{Number(test.ht_amount || 0).toLocaleString("en-IN")}
                      </div>
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          (test.ht_status || "").toLowerCase() === "active"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {test.ht_status || "Active"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {paramCount > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRowId(isExpanded ? null : test.head_test_id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-semibold text-teal-800 cursor-pointer"
                      >
                        <span>
                          {paramCount} {paramCount === 1 ? "parameter" : "parameters"}
                        </span>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 italic">No parameters</span>
                    )}

                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openSequenceManager(test, "catalog")}
                        className="rounded-lg p-1.5 text-teal-700 bg-teal-50 border border-teal-200 cursor-pointer"
                        title="Arrange Sequence"
                      >
                        <SequenceSvgIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(test)}
                        className="rounded-lg p-1.5 text-slate-700 bg-slate-100 border border-slate-200 cursor-pointer"
                        title="Edit test"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteCandidate(test)}
                        className="rounded-lg p-1.5 text-rose-600 bg-rose-50 border border-rose-200 cursor-pointer"
                        title="Delete test"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isExpanded && test.sub_tests && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5 text-xs">
                      {test.sub_tests.map((st, i) => {
                        const isHeading = (st.st_type || "").toLowerCase() === "heading";
                        return (
                          <div
                            key={st.sub_test_id || i}
                            className={`flex items-start justify-between gap-2 rounded-lg px-2 py-1 ${
                              isHeading
                                ? "bg-indigo-50 text-indigo-900 font-bold uppercase text-[10px]"
                                : "bg-white border border-slate-200/70"
                            }`}
                          >
                            <span className="font-medium text-slate-800">
                              {i + 1}. {st.st_name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-600 text-right shrink-0">
                              {isHeading
                                ? "Heading"
                                : [st.st_ref_ranges, st.st_unit].filter(Boolean).join(" ") || "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-4 py-2.5 w-24">Code</th>
                <th className="px-4 py-2.5">Test Name & Department</th>
                <th className="px-3 py-2.5 w-40">Tube / Container</th>
                <th className="px-3 py-2.5 w-20">Type</th>
                <th className="px-3 py-2.5 w-32">Parameters</th>
                <th className="px-4 py-2.5 w-24 text-right">Price</th>
                <th className="px-3 py-2.5 w-20 text-center">Status</th>
                <th className="px-4 py-2.5 w-28 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTests.map((test) => {
                const isExpanded = expandedRowId === test.head_test_id;
                const paramCount = test.sub_tests?.length || 0;

                return (
                  <Fragment key={test.head_test_id}>
                  <tr className={`transition ${isExpanded ? "bg-teal-50/35" : "hover:bg-slate-50/60"}`}>
                    {/* Code */}
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                        {test.ht_code}
                      </span>
                    </td>

                    {/* Test Name & Department */}
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                        <span>{test.ht_name}</span>
                        {test.ht_fasting_required && (
                          <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-700">
                            Fasting
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {test.ht_heading || "General"}
                        {test.ht_tat && ` · TAT: ${test.ht_tat}`}
                        {test.ht_sample_volume && ` · ${test.ht_sample_volume}`}
                        {test.ht_interpretation && ` · ${test.ht_interpretation}`}
                      </div>
                    </td>

                    {/* Configured Tube */}
                    <td className="px-3 py-2.5">
                      {(() => {
                        const tube = getTubeById(test.ht_specimen_type);
                        if (!tube) {
                          return <span className="text-[11px] text-slate-400 italic">Auto</span>;
                        }
                        return (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-800 whitespace-nowrap">
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: tube.capColor }}
                            />
                            <span>{tube.name}</span>
                          </span>
                        );
                      })()}
                    </td>

                    {/* Type */}
                    <td className="px-3 py-2.5 text-slate-600">
                      {test.ht_type || "Profile"}
                    </td>

                    {/* Parameter Count & Expand */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {paramCount > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRowId(isExpanded ? null : test.head_test_id)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            isExpanded
                              ? "border-teal-600 bg-teal-600 text-white shadow-2xs"
                              : "border-teal-200 bg-teal-50/60 text-teal-800 hover:bg-teal-100"
                          }`}
                        >
                          <span>
                            {paramCount} {paramCount === 1 ? "parameter" : "parameters"}
                          </span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      ) : (
                        <span className="text-slate-400 italic">None</span>
                      )}
                    </td>

                    {/* Price */}
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900 font-mono text-sm">
                      ₹{Number(test.ht_amount || 0).toLocaleString("en-IN")}
                    </td>

                    {/* Status */}
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          (test.ht_status || "").toLowerCase() === "active"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {test.ht_status || "Active"}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openSequenceManager(test, "catalog")}
                          title="Arrange Headings & Sub-Test Sequence (Auto-Swap 1..N)"
                          className="rounded-lg p-1.5 text-teal-700 hover:bg-teal-50 border border-transparent hover:border-teal-200 transition cursor-pointer"
                        >
                          <SequenceSvgIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(test)}
                          title="Edit test"
                          className="rounded-lg p-1.5 text-slate-600 hover:text-teal-700 hover:bg-slate-100 transition cursor-pointer"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCandidate(test)}
                          title="Delete test"
                          className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isExpanded && test.sub_tests && test.sub_tests.length > 0 && (
                    <tr className="bg-slate-50/80">
                      <td colSpan={8} className="px-6 py-3.5">
                        <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">
                                {test.ht_code}
                              </span>
                              <span className="text-xs font-bold text-slate-900">
                                {test.ht_name} — Parameters ({paramCount})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openSequenceManager(test, "catalog")}
                                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                              >
                                <SequenceSvgIcon className="w-3 h-3" />
                                <span>Arrange Sequence</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(test)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil size={11} />
                                <span>Edit Panel</span>
                              </button>
                            </div>
                          </div>

                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/60 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              <tr>
                                <th className="px-4 py-2 w-12 text-center">#</th>
                                <th className="px-3 py-2">Parameter Name</th>
                                <th className="px-3 py-2 w-28 text-center">Unit</th>
                                <th className="px-3 py-2 w-56">Reference Range</th>
                                <th className="px-4 py-2 w-44">Method / Type</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {test.sub_tests.map((st, i) => {
                                const isHeading = (st.st_type || "").toLowerCase() === "heading";
                                if (isHeading) {
                                  return (
                                    <tr key={st.sub_test_id || i} className="bg-indigo-50/60">
                                      <td className="px-4 py-1.5 text-center font-mono text-[11px] font-bold text-indigo-700">
                                        {i + 1}
                                      </td>
                                      <td colSpan={4} className="px-3 py-1.5 font-bold uppercase tracking-wider text-[11px] text-indigo-950">
                                        {st.st_name}
                                        <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700">
                                          Section Heading
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                }
                                return (
                                  <tr key={st.sub_test_id || i} className="hover:bg-slate-50/70">
                                    <td className="px-4 py-1.5 text-center font-mono text-[11px] text-slate-400 font-semibold">
                                      {i + 1}
                                    </td>
                                    <td className="px-3 py-1.5 font-semibold text-slate-900">
                                      {st.st_name}
                                    </td>
                                    <td className="px-3 py-1.5 text-center font-mono text-slate-700">
                                      {st.st_unit || "—"}
                                    </td>
                                    <td className="px-3 py-1.5 font-mono text-slate-700">
                                      {st.st_ref_ranges || "—"}
                                    </td>
                                    <td className="px-4 py-1.5 text-slate-500">
                                      {[st.st_method, st.st_type].filter(Boolean).join(" · ") || "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
        ) : effectiveError && tests.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs font-semibold text-rose-700">{effectiveError}</p>
            <button
              type="button"
              onClick={loadCatalog}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 transition cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Retry Loading Tests</span>
            </button>
          </div>
        ) : (
          <div className="p-12 text-center text-xs font-semibold text-slate-400">
            No laboratory tests found matching your criteria.
          </div>
        )}
      </div>

      {/* Dedicated Sub-Test Sequence & Headings Swapper Modal */}
      {sequenceModal.isOpen && sequenceModal.test && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-600 text-white">
                  <SequenceSvgIcon className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Parameter & Heading Sequence ({sequenceModal.test.ht_code})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select a target number on any row to auto-swap positions cleanly (1 to {sequenceModal.items.length}).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSequenceModal((p) => ({ ...p, isOpen: false }))}
                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Add Section Heading Quick Bar */}
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-2.5 bg-white">
              <input
                type="text"
                value={sequenceModal.newHeadingName}
                onChange={(e) =>
                  setSequenceModal((p) => ({ ...p, newHeadingName: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddHeadingInModal();
                  }
                }}
                placeholder="Add new section heading (e.g. DIFFERENTIAL COUNT)..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={handleAddHeadingInModal}
                disabled={!sequenceModal.newHeadingName.trim()}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
              >
                <Heading size={13} />
                <span>Add Heading</span>
              </button>
            </div>

            {/* Scrollable Ordered List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-1.5 bg-slate-50/40">
              {sequenceModal.items.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No parameters or headings in this test yet.
                </div>
              ) : (
                sequenceModal.items.map((st, idx) => {
                  const isHeading = (st.st_type || "").toLowerCase() === "heading";
                  return (
                    <div
                      key={`${st.sub_test_id || "new"}_${idx}`}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs transition ${
                        isHeading
                          ? "border-indigo-200 bg-indigo-50/70"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-slate-100 font-mono text-[11px] font-bold text-slate-800">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`truncate ${
                                isHeading
                                  ? "font-bold text-indigo-950 uppercase tracking-wide"
                                  : "font-semibold text-slate-900"
                              }`}
                            >
                              {st.st_name}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                                isHeading
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {isHeading ? "Heading" : st.st_type || "Numeric"}
                            </span>
                          </div>
                          {!isHeading && (st.st_unit || st.st_ref_ranges) && (
                            <div className="text-[10.5px] font-mono text-slate-500 truncate">
                              {st.st_unit ? `${st.st_unit} · ` : ""}
                              {st.st_ref_ranges || ""}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Sequence Selector (Auto-Swaps!) + Up/Down */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <label className="text-[10.5px] font-semibold text-slate-500">
                          Pos:
                        </label>
                        <select
                          value={idx + 1}
                          onChange={(e) =>
                            handleSequenceSwap(idx, parseInt(e.target.value, 10))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-bold text-teal-900 outline-none focus:border-teal-600 cursor-pointer"
                        >
                          {sequenceModal.items.map((_, posIdx) => (
                            <option key={posIdx + 1} value={posIdx + 1}>
                              #{posIdx + 1}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleSequenceSwap(idx, idx)}
                          title="Swap up"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sequenceModal.items.length - 1}
                          onClick={() => handleSequenceSwap(idx, idx + 2)}
                          title="Swap down"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown size={12} />
                        </button>
                        {isHeading && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItemInModal(idx)}
                            title="Remove heading"
                            className="rounded-lg p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 bg-white">
              <span className="text-[11px] text-slate-500">
                Sequence will be saved cleanly as <strong>1 – {sequenceModal.items.length}</strong>.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSequenceModal((p) => ({ ...p, isOpen: false }))}
                  className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sequenceModal.isSaving || sequenceModal.items.length === 0}
                  onClick={handleSaveSequenceModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save size={13} />
                  <span>{sequenceModal.isSaving ? "Saving..." : "Save Sequence"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">Confirm Deletion</h3>
            <p className="mt-2 text-xs text-slate-600">
              Are you sure you want to delete test{" "}
              <strong className="text-slate-900">{deleteCandidate.ht_name}</strong> (
              {deleteCandidate.ht_code})?
            </p>
            <div className="mt-4 flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteCandidate)}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
