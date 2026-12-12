import { useCallback, useEffect, useState } from "react";
import {
  UserCheck,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  Percent,
  Wallet,
  FileText,
  X,
  Save,
} from "lucide-react";
import {
  fetchDoctors,
  createDoctor,
  updateDoctor,
  deleteDoctor,
  fetchDoctorCommissions,
} from "../services/api";
import DateFilterBar from "../components/common/DateFilterBar";
import { toISODate } from "../components/common/DateFilterBar";

const fmtMoney = (val) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function getThisMonthRange() {
  const now = new Date();
  return {
    type: "this_month",
    fromDate: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)),
    toDate: toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

export default function DoctorsPage({ user }) {
  const role = (user?.role || "user").toLowerCase();
  const canManage = role === "admin" || role === "developer";

  const [activeTab, setActiveTab] = useState(canManage ? "commissions" : "directory");
  const [doctors, setDoctors] = useState([]);
  const [dateRange, setDateRange] = useState(getThisMonthRange);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [search, setSearch] = useState("");
  const [ledger, setLedger] = useState({
    summary: {
      total_doctors: 0,
      total_referred_orders: 0,
      total_billed: 0,
      total_collected: 0,
      total_commission: 0,
    },
    doctors: [],
    orders: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const [modal, setModal] = useState({
    isOpen: false,
    doctor_id: null,
    doctor_name: "",
    clinic_name: "",
    phone: "",
    commission_pct: "10",
    is_active: true,
    saving: false,
  });

  const loadDirectory = useCallback(async () => {
    try {
      const list = await fetchDoctors(true);
      setDoctors(Array.isArray(list) ? list : []);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to load doctors." });
    }
  }, []);

  const loadCommissions = useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchDoctorCommissions({
        q: search,
        doctorId: selectedDoctorId,
        dateRange,
      });
      setLedger({
        summary: res?.summary || {
          total_doctors: 0,
          total_referred_orders: 0,
          total_billed: 0,
          total_collected: 0,
          total_commission: 0,
        },
        doctors: Array.isArray(res?.doctors) ? res.doctors : [],
        orders: Array.isArray(res?.orders) ? res.orders : [],
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Failed to load doctor commissions.",
      });
    } finally {
      setLoading(false);
    }
  }, [canManage, search, selectedDoctorId, dateRange]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    void loadCommissions();
  }, [loadCommissions]);

  function openAddModal() {
    setModal({
      isOpen: true,
      doctor_id: null,
      doctor_name: "",
      clinic_name: "",
      phone: "",
      commission_pct: "10",
      is_active: true,
      saving: false,
    });
  }

  function openEditModal(doc) {
    setModal({
      isOpen: true,
      doctor_id: doc.doctor_id,
      doctor_name: doc.doctor_name || "",
      clinic_name: doc.clinic_name || "",
      phone: doc.phone || "",
      commission_pct: String(doc.commission_pct ?? 0),
      is_active: doc.is_active !== false,
      saving: false,
    });
  }

  async function handleSaveDoctor(e) {
    e.preventDefault();
    if (!modal.doctor_name.trim()) {
      setFeedback({ type: "error", message: "Doctor name is required." });
      return;
    }
    setModal((p) => ({ ...p, saving: true }));
    try {
      const payload = {
        doctor_name: modal.doctor_name.trim(),
        clinic_name: modal.clinic_name.trim(),
        phone: modal.phone.trim(),
        commission_pct: Number(modal.commission_pct || 0),
        is_active: modal.is_active,
      };
      if (modal.doctor_id) {
        await updateDoctor(modal.doctor_id, payload);
        setFeedback({ type: "success", message: `Updated ${payload.doctor_name}.` });
      } else {
        await createDoctor(payload);
        setFeedback({ type: "success", message: `Added ${payload.doctor_name} to directory.` });
      }
      setModal((p) => ({ ...p, isOpen: false, saving: false }));
      void loadDirectory();
      void loadCommissions();
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Could not save doctor." });
      setModal((p) => ({ ...p, saving: false }));
    }
  }

  async function handleRemoveDoctor(doc) {
    try {
      const res = await deleteDoctor(doc.doctor_id);
      setFeedback({ type: "success", message: res?.message || "Doctor updated." });
      void loadDirectory();
      void loadCommissions();
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to remove doctor." });
    }
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-600 text-white shadow-xs">
            <UserCheck size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Referring Doctors & Commission Ledger
            </h1>
            <p className="text-xs text-slate-500">
              Manage external referring physicians, track commission %, and view monthly referral payouts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            {canManage && (
              <button
                type="button"
                onClick={() => setActiveTab("commissions")}
                className={`rounded-md px-3 py-1.5 font-bold cursor-pointer transition ${
                  activeTab === "commissions"
                    ? "bg-teal-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Commission Ledger
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("directory")}
              className={`rounded-md px-3 py-1.5 font-bold cursor-pointer transition ${
                activeTab === "directory"
                  ? "bg-teal-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Doctors Directory ({doctors.length})
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700 transition cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Doctor</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback */}
      {feedback.message && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback({ type: "", message: "" })}
            className="text-xs font-bold opacity-60 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* COMMISSION LEDGER TAB */}
      {activeTab === "commissions" && canManage && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>Referring Doctors Active</span>
                <UserCheck size={15} className="text-teal-600" />
              </div>
              <div className="mt-2 text-xl font-black font-mono text-slate-900">
                {ledger.summary.total_doctors}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {ledger.summary.total_referred_orders} referred bills
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>Referred Billed</span>
                <FileText size={15} className="text-slate-600" />
              </div>
              <div className="mt-2 text-xl font-black font-mono text-slate-900">
                {fmtMoney(ledger.summary.total_billed)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Net invoice volume</div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                <span>Referred Collected</span>
                <Wallet size={15} className="text-emerald-700" />
              </div>
              <div className="mt-2 text-xl font-black font-mono text-emerald-900">
                {fmtMoney(ledger.summary.total_collected)}
              </div>
              <div className="mt-1 text-[11px] text-emerald-700 font-semibold">
                Payments received
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                <span>Commission Payable</span>
                <Percent size={15} className="text-indigo-700" />
              </div>
              <div className="mt-2 text-xl font-black font-mono text-indigo-950">
                {fmtMoney(ledger.summary.total_commission)}
              </div>
              <div className="mt-1 text-[11px] text-indigo-700 font-semibold">
                Calculated per bill rate
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
                >
                  <option value="">All Referring Doctors</option>
                  {doctors.map((d) => (
                    <option key={d.doctor_id} value={d.doctor_id}>
                      {d.doctor_name} ({d.commission_pct}%)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadCommissions()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw size={13} className={loading ? "animate-spin text-teal-600" : ""} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="relative w-full md:w-72">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter doctor or clinic..."
                  className="h-9 w-full rounded-lg border border-slate-300 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-2.5">
              <DateFilterBar
                range={dateRange}
                onRangeChange={setDateRange}
                totalCount={ledger.summary.total_referred_orders}
              />
            </div>
          </div>

          {/* Doctor-Wise Payout Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              Doctor-Wise Commission Summary
            </div>
            {loading ? (
              <div className="p-8 text-center text-xs font-semibold text-teal-700 flex items-center justify-center gap-2">
                <RefreshCw size={14} className="animate-spin" />
                <span>Calculating commissions...</span>
              </div>
            ) : ledger.doctors.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Doctor & Clinic</th>
                      <th className="px-4 py-2.5 text-center">Default %</th>
                      <th className="px-4 py-2.5 text-center">Bills</th>
                      <th className="px-4 py-2.5 text-right">Total Billed</th>
                      <th className="px-4 py-2.5 text-right">Collected</th>
                      <th className="px-4 py-2.5 text-right">Due Balance</th>
                      <th className="px-4 py-2.5 text-right">Commission Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.doctors.map((d) => (
                      <tr key={d.doctor_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-slate-900">{d.doctor_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {[d.clinic_name, d.phone].filter(Boolean).join(" · ") || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-slate-700">
                          {d.commission_pct}%
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-slate-800">
                          {d.order_count}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-800">
                          {fmtMoney(d.total_billed)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">
                          {fmtMoney(d.total_collected)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-700">
                          {fmtMoney(d.total_due)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-black text-indigo-900">
                          {fmtMoney(d.total_commission)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center text-xs font-semibold text-slate-400">
                No doctor-referred orders found in the selected date period.
              </div>
            )}
          </div>

          {/* Itemized Referred Orders */}
          {ledger.orders.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                Referred Patient Bills ({ledger.orders.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Receipt</th>
                      <th className="px-4 py-2.5">Patient</th>
                      <th className="px-4 py-2.5">Referring Doctor</th>
                      <th className="px-4 py-2.5 text-right">Net Bill</th>
                      <th className="px-4 py-2.5 text-center">Comm %</th>
                      <th className="px-4 py-2.5 text-right">Commission</th>
                      <th className="px-4 py-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.orders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                          {o.order_no}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-slate-800">{o.patient_name}</span>
                          {o.patient_code && (
                            <span className="ml-1.5 font-mono text-[10.5px] text-slate-400">
                              {o.patient_code}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-teal-800">
                          {o.referring_doctor_name}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-800">
                          {fmtMoney(o.total)}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-slate-600">
                          {o.commission_pct}%
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-indigo-800">
                          {fmtMoney(o.commission_amt)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                          {o.created_at
                            ? new Date(o.created_at).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DIRECTORY TAB */}
      {activeTab === "directory" && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          {doctors.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Doctor Name</th>
                    <th className="px-4 py-3">Clinic / Hospital</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3 text-center">Commission %</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {doctors.map((d) => (
                    <tr key={d.doctor_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">{d.doctor_name}</td>
                      <td className="px-4 py-3 text-slate-600">{d.clinic_name || "—"}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{d.phone || "—"}</td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-indigo-800">
                        {d.commission_pct}%
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold border ${
                            d.is_active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-100 text-slate-500"
                          }`}
                        >
                          {d.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(d)}
                              title="Edit Doctor"
                              className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDoctor(d)}
                              title="Remove / Deactivate"
                              className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-xs font-semibold text-slate-400">
              No referring doctors added yet.
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT DOCTOR MODAL */}
      {modal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveDoctor}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {modal.doctor_id ? "Edit Referring Doctor" : "Add Referring Doctor"}
              </h3>
              <button
                type="button"
                onClick={() => setModal((p) => ({ ...p, isOpen: false }))}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Doctor Name *</label>
                <input
                  type="text"
                  value={modal.doctor_name}
                  onChange={(e) => setModal((p) => ({ ...p, doctor_name: e.target.value }))}
                  placeholder="e.g. Dr. A. K. Verma, MD"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Clinic / Hospital</label>
                <input
                  type="text"
                  value={modal.clinic_name}
                  onChange={(e) => setModal((p) => ({ ...p, clinic_name: e.target.value }))}
                  placeholder="e.g. City Care Clinic"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={modal.phone}
                    onChange={(e) => setModal((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="98XXXXXXXX"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Commission (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={modal.commission_pct}
                    onChange={(e) => setModal((p) => ({ ...p, commission_pct: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              {modal.doctor_id && (
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modal.is_active}
                    onChange={(e) => setModal((p) => ({ ...p, is_active: e.target.checked }))}
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span>Active in registration dropdown</span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModal((p) => ({ ...p, isOpen: false }))}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modal.saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                <Save size={13} />
                <span>{modal.saving ? "Saving..." : "Save Doctor"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
