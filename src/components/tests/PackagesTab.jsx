import { useState, useMemo } from "react";
import {
  Package,
  Plus,
  Search,
  Save,
  RotateCcw,
  Pencil,
  Trash2,
  X,
  Check,
  TestTube2,
} from "lucide-react";
import { createPackage, updatePackage, deletePackage } from "../../services/api";
import { getTubeById, mapTestsToSpecimens } from "../specimens/tubeTypes";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600";
const labelClass = "block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1";

function createBlankPackage(defaultStatusId = 1) {
  return {
    package_id: null,
    pkg_code: "",
    pkg_name: "",
    pkg_description: "",
    pkg_amount: "",
    pkg_status_id: defaultStatusId,
    test_ids: [],
  };
}

export default function PackagesTab({
  packages = [],
  tests = [],
  statuses = [],
  isLoading = false,
  loadError = "",
  onReload,
  setFeedback,
}) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(() => createBlankPackage(statuses[0]?.status_id || 1));
  const [searchQuery, setSearchQuery] = useState("");
  const [pickerSearch, setPickerSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState(null);

  const selectedTestObjects = useMemo(
    () => tests.filter((t) => form.test_ids.includes(t.head_test_id)),
    [tests, form.test_ids]
  );

  const individualSum = useMemo(
    () => selectedTestObjects.reduce((sum, t) => sum + Number(t.ht_amount || 0), 0),
    [selectedTestObjects]
  );

  const previewTubes = useMemo(
    () => (selectedTestObjects.length > 0 ? mapTestsToSpecimens(selectedTestObjects) : []),
    [selectedTestObjects]
  );

  const filteredPickerTests = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return tests;
    return tests.filter(
      (t) =>
        (t.ht_code || "").toLowerCase().includes(q) ||
        (t.ht_name || "").toLowerCase().includes(q) ||
        (t.ht_heading || "").toLowerCase().includes(q)
    );
  }, [tests, pickerSearch]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter(
      (p) =>
        (p.pkg_code || "").toLowerCase().includes(q) ||
        (p.pkg_name || "").toLowerCase().includes(q) ||
        (p.pkg_description || "").toLowerCase().includes(q)
    );
  }, [packages, searchQuery]);

  function toggleTestId(testId) {
    setForm((prev) => {
      const exists = prev.test_ids.includes(testId);
      const nextIds = exists
        ? prev.test_ids.filter((id) => id !== testId)
        : [...prev.test_ids, testId];
      return { ...prev, test_ids: nextIds };
    });
  }

  function startEdit(pkg) {
    setForm({
      package_id: pkg.package_id,
      pkg_code: pkg.pkg_code || "",
      pkg_name: pkg.pkg_name || "",
      pkg_description: pkg.pkg_description || "",
      pkg_amount: String(pkg.pkg_amount ?? ""),
      pkg_status_id: pkg.pkg_status_id || 1,
      test_ids: Array.isArray(pkg.test_ids) ? pkg.test_ids : [],
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setForm(createBlankPackage(statuses[0]?.status_id || 1));
    setPickerSearch("");
    setShowForm(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSaving(true);
    try {
      const parsedAmount = parseInt(form.pkg_amount === "" ? individualSum : form.pkg_amount, 10);
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        throw new Error("Package price must be a valid whole number.");
      }
      if (form.test_ids.length === 0) {
        throw new Error("Select at least one test for this package.");
      }
      const payload = {
        pkg_code: form.pkg_code.trim().toUpperCase(),
        pkg_name: form.pkg_name.trim(),
        pkg_description: form.pkg_description.trim(),
        pkg_amount: parsedAmount,
        pkg_status_id: Number(form.pkg_status_id) || 1,
        test_ids: form.test_ids,
      };
      if (form.package_id) {
        await updatePackage(form.package_id, payload);
        setFeedback?.({
          type: "success",
          message: `Package "${payload.pkg_name}" updated.`,
        });
      } else {
        await createPackage(payload);
        setFeedback?.({
          type: "success",
          message: `Package "${payload.pkg_name}" created.`,
        });
      }
      resetForm();
      await onReload?.();
    } catch (err) {
      setFeedback?.({
        type: "error",
        message: err.message || "Failed to save package.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(pkg) {
    try {
      await deletePackage(pkg.package_id);
      setFeedback?.({
        type: "success",
        message: `Package "${pkg.pkg_name}" deleted.`,
      });
      await onReload?.();
    } catch (err) {
      setFeedback?.({
        type: "error",
        message: err.message || "Failed to delete package.",
      });
    } finally {
      setDeleteCandidate(null);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-teal-600 text-white shrink-0">
            <Package size={18} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Health & Test Packages</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-mono font-bold text-slate-700">
                {packages.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Bundle multiple tests with discounted pricing and automatic specimen tube aggregation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search packages..."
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
            onClick={() => {
              if (showForm) {
                resetForm();
              } else {
                setForm(createBlankPackage(statuses[0]?.status_id || 1));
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
            <span>{showForm ? "Close Form" : "Create Package"}</span>
          </button>
        </div>
      </div>

      {/* Create / Edit Package Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-teal-200 bg-white p-4 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              {form.package_id ? `Edit Package: ${form.pkg_name}` : "New Diagnostic Package"}
            </h3>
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
                <span>{isSaving ? "Saving..." : "Save Package"}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className={labelClass}>Package Code *</label>
              <input
                type="text"
                value={form.pkg_code}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pkg_code: e.target.value.toUpperCase() }))
                }
                placeholder="e.g. WELLNESS_BASIC"
                className={`${inputClass} font-mono font-bold uppercase`}
                required
              />
            </div>

            <div className="sm:col-span-4">
              <label className={labelClass}>Package Name *</label>
              <input
                type="text"
                value={form.pkg_name}
                onChange={(e) => setForm((p) => ({ ...p, pkg_name: e.target.value }))}
                placeholder="e.g. Complete Full Body Checkup"
                className={inputClass}
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Package Price (₹) *</label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.pkg_amount}
                onChange={(e) => setForm((p) => ({ ...p, pkg_amount: e.target.value }))}
                placeholder={String(individualSum || 999)}
                className={inputClass}
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Status</label>
              <select
                value={form.pkg_status_id}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pkg_status_id: Number(e.target.value) }))
                }
                className={inputClass}
              >
                {statuses.map((s) => (
                  <option key={s.status_id} value={s.status_id}>
                    {s.status}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex flex-col justify-end">
              <div className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1.5 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>Individual:</span>
                  <span className="font-mono font-bold">₹{individualSum}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Savings:</span>
                  <span className="font-mono">
                    ₹{Math.max(0, individualSum - Number(form.pkg_amount || 0))}
                  </span>
                </div>
              </div>
            </div>

            <div className="sm:col-span-12">
              <label className={labelClass}>Description / Clinical Summary</label>
              <input
                type="text"
                value={form.pkg_description}
                onChange={(e) => setForm((p) => ({ ...p, pkg_description: e.target.value }))}
                placeholder="e.g. Covers CBC, Lipid Profile, Liver, Kidney, Sugar & Thyroid screening"
                className={inputClass}
              />
            </div>
          </div>

          {/* Test Picker + Required Tubes Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 border-t border-slate-100 pt-3">
            <div className="lg:col-span-8 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Select Tests Included ({form.test_ids.length} selected)
                </span>
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Filter tests..."
                  className="h-7 w-48 rounded-md border border-slate-300 px-2.5 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-60 overflow-y-auto p-2 rounded-lg border border-slate-200 bg-slate-50/50">
                {filteredPickerTests.map((t) => {
                  const selected = form.test_ids.includes(t.head_test_id);
                  const tube = getTubeById(t.ht_specimen_type);
                  return (
                    <button
                      key={t.head_test_id}
                      type="button"
                      onClick={() => toggleTestId(t.head_test_id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                        selected
                          ? "border-teal-600 bg-teal-50 text-teal-950 shadow-2xs"
                          : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {tube && (
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: tube.capColor }}
                              title={tube.name}
                            />
                          )}
                          <span className="font-mono font-bold text-[11px] truncate">
                            {t.ht_code}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">{t.ht_name}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[10px] text-slate-500">
                          ₹{Number(t.ht_amount || 0)}
                        </span>
                        {selected && <Check size={13} className="text-teal-700" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <TestTube2 size={14} className="text-teal-600" />
                <span>Required Tubes ({previewTubes.length})</span>
              </span>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5 max-h-60 overflow-y-auto">
                {previewTubes.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Select tests on the left to preview required sample tubes.
                  </p>
                ) : (
                  previewTubes.map((sp) => (
                    <div
                      key={sp.specimenId}
                      className="rounded-md border border-slate-200 bg-white p-2 text-xs"
                    >
                      <div className="flex items-center gap-2 font-bold text-slate-800">
                        <span
                          className="h-3 w-3 rounded-full border border-black/15"
                          style={{ backgroundColor: sp.tubeDef?.capColor || "#64748b" }}
                        />
                        <span>{sp.specimenName}</span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-0.5">
                        {sp.assignedTestCodes.join(", ")}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Packages Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {isLoading && packages.length === 0 ? (
          <div className="p-8 text-center text-xs font-semibold text-teal-700">
            Loading diagnostic packages...
          </div>
        ) : loadError && packages.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs font-semibold text-rose-700">{loadError}</p>
            {onReload && (
              <button
                type="button"
                onClick={onReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 transition cursor-pointer"
              >
                Retry Loading Packages
              </button>
            )}
          </div>
        ) : filteredPackages.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 w-28">Code</th>
                  <th className="px-4 py-2.5">Package Name & Description</th>
                  <th className="px-3 py-2.5">Included Tests</th>
                  <th className="px-3 py-2.5 text-right w-28">Individual</th>
                  <th className="px-4 py-2.5 text-right w-28">Package Price</th>
                  <th className="px-3 py-2.5 text-center w-20">Status</th>
                  <th className="px-4 py-2.5 text-right w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPackages.map((pkg) => (
                  <tr key={pkg.package_id} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                        {pkg.pkg_code}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-900 text-sm">{pkg.pkg_name}</div>
                      {pkg.pkg_description && (
                        <div className="text-[11px] text-slate-500">{pkg.pkg_description}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {(pkg.tests || []).map((t) => {
                          const tube = getTubeById(t.ht_specimen_type);
                          return (
                            <span
                              key={t.head_test_id}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-700"
                              title={tube ? `${t.ht_name} (${tube.name})` : t.ht_name}
                            >
                              {tube && (
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: tube.capColor }}
                                />
                              )}
                              {t.ht_code}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-400 line-through">
                      ₹{Number(pkg.individual_total || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="font-bold text-slate-900 font-mono text-sm">
                        ₹{Number(pkg.pkg_amount || 0).toLocaleString("en-IN")}
                      </div>
                      {pkg.savings > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-700">
                          Save ₹{Number(pkg.savings).toLocaleString("en-IN")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          (pkg.pkg_status || "").toLowerCase() === "active"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {pkg.pkg_status || "Active"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(pkg)}
                          title="Edit package"
                          className="rounded-lg p-1.5 text-slate-600 hover:text-teal-700 hover:bg-slate-100 transition cursor-pointer"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCandidate(pkg)}
                          title="Delete package"
                          className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-xs font-semibold text-slate-400">
            No diagnostic packages created yet. Click &quot;Create Package&quot; to bundle tests.
          </div>
        )}
      </div>

      {/* Delete Confirm Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Delete Package?</h3>
            <p className="text-xs text-slate-600">
              Delete package <strong>{deleteCandidate.pkg_name}</strong> ({deleteCandidate.pkg_code})? Individual tests will remain untouched.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteCandidate)}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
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
