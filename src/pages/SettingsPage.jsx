import { useState } from "react";
import {
  FileText,
  Receipt,
  Building2,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import ReportCanvasDesigner from "../components/settings/ReportCanvasDesigner";
import {
  getReceiptConfig,
  saveReceiptConfig,
  resetReceiptConfig,
} from "../components/patients/receiptConfig";
import { saveLabReceiptSettings } from "../services/api";

export default function SettingsPage({ user }) {
  const role = (user?.role || "user").toLowerCase();
  const canPersistDb = role === "admin" || role === "developer";

  const [activeTab, setActiveTab] = useState("report");
  const [receiptCfg, setReceiptCfg] = useState(() => getReceiptConfig());
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  function updateReceiptSection(section, key, val) {
    setReceiptCfg((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: val,
      },
    }));
  }

  async function handleSaveReceiptSettings(e) {
    e?.preventDefault();
    setSavingReceipt(true);
    setFeedback({ type: "", message: "" });
    saveReceiptConfig(receiptCfg);
    try {
      if (canPersistDb) {
        await saveLabReceiptSettings(receiptCfg);
        setFeedback({
          type: "success",
          message: "Receipt & facility settings saved to database and synced across lab terminals.",
        });
      } else {
        setFeedback({
          type: "success",
          message: "Saved locally (sign in as Admin to sync across terminals).",
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Saved locally, but database sync failed.",
      });
    } finally {
      setSavingReceipt(false);
    }
  }

  function handleResetReceipt() {
    const fresh = resetReceiptConfig();
    setReceiptCfg(fresh);
    setFeedback({ type: "success", message: "Receipt settings reset to defaults." });
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4 print:max-w-none print:space-y-0">
      {/* Settings Top Subnav Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 rounded-2xl shadow-2xs print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("report")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "report"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <FileText size={15} />
            <span>Report Settings (A4 Canvas)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("receipt")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "receipt"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Receipt size={15} />
            <span>Receipt & Billing</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("facility")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "facility"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Building2 size={15} />
            <span>Lab Facility Profile</span>
          </button>
        </div>

        <div className="text-right text-[11px] text-slate-400 font-medium hidden sm:block">
          System Role: <strong className="text-teal-800 uppercase">{user?.role || "Developer"}</strong>
        </div>
      </div>

      {feedback.message && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold print:hidden ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle size={15} className="text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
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

      {/* Render Active Subnav View */}
      {activeTab === "report" && <ReportCanvasDesigner />}

      {activeTab === "receipt" && (
        <form
          onSubmit={handleSaveReceiptSettings}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700">
                <Receipt size={20} />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Receipt &amp; Cash Memo Configuration
                </h3>
                <p className="text-xs text-slate-500">
                  Customize half-A4 receipt width, headings, signatory, and visible columns (saved to PostgreSQL per lab).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetReceipt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={savingReceipt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                <Save size={13} />
                <span>{savingReceipt ? "Saving..." : "Save to Database"}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Receipt Heading</label>
              <input
                type="text"
                value={receiptCfg.titles.receiptHeading}
                onChange={(e) => updateReceiptSection("titles", "receiptHeading", e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Receipt Width (e.g. 182mm)</label>
              <input
                type="text"
                value={receiptCfg.styling.receiptWidth}
                onChange={(e) => updateReceiptSection("styling", "receiptWidth", e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Authorized Signatory Label</label>
              <input
                type="text"
                value={receiptCfg.footer.signatureLabel}
                onChange={(e) => updateReceiptSection("footer", "signatureLabel", e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs pt-2 border-t border-slate-100">
            {[
              { key: "showAddress", label: "Show Address" },
              { key: "showPhone", label: "Show Phone" },
              { key: "showEmail", label: "Show Email" },
              { key: "showDepartmentColumn", label: "Department Column" },
              { key: "showItemCode", label: "Test Code Column" },
              { key: "showSignatureBlock", label: "Signature Block" },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 cursor-pointer hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={Boolean(receiptCfg.layout[item.key])}
                  onChange={(e) => updateReceiptSection("layout", item.key, e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="text-xs">
            <label className="font-bold text-slate-700 block mb-1">
              Receipt Footer Terms (one per line)
            </label>
            <textarea
              rows={3}
              value={(receiptCfg.footer.notes || []).join("\n")}
              onChange={(e) =>
                updateReceiptSection(
                  "footer",
                  "notes",
                  e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)
                )
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800"
            />
          </div>
        </form>
      )}

      {activeTab === "facility" && (
        <form
          onSubmit={handleSaveReceiptSettings}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700">
                <Building2 size={20} />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Laboratory Profile &amp; Registration
                </h3>
                <p className="text-xs text-slate-500">
                  Facility branding synced to PostgreSQL across receipts and lab terminals.
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingReceipt}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
            >
              <Save size={13} />
              <span>{savingReceipt ? "Saving..." : "Save Profile"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="text-slate-600 font-bold block text-[11px] mb-1">
                Facility Name
              </label>
              <input
                type="text"
                value={receiptCfg.facility.name}
                onChange={(e) => updateReceiptSection("facility", "name", e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="text-slate-600 font-bold block text-[11px] mb-1">
                Lab Code / Identifier
              </label>
              <input
                type="text"
                readOnly
                value={user?.lab_code || "LAB01"}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-teal-800"
              />
            </div>

            <div>
              <label className="text-slate-600 font-bold block text-[11px] mb-1">
                Official Phone Numbers
              </label>
              <input
                type="text"
                value={receiptCfg.facility.phone}
                onChange={(e) => updateReceiptSection("facility", "phone", e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="text-slate-600 font-bold block text-[11px] mb-1">
                Official Email
              </label>
              <input
                type="email"
                value={receiptCfg.facility.email}
                onChange={(e) => updateReceiptSection("facility", "email", e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-slate-600 font-bold block text-[11px] mb-1">
                Laboratory Address
              </label>
              <input
                type="text"
                value={receiptCfg.facility.address}
                onChange={(e) => updateReceiptSection("facility", "address", e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              />
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
