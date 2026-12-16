import { useState, useEffect, useCallback } from "react";
import {
  FileText,
  Receipt,
  Building2,
  Users,
  Save,
  RotateCcw,
  KeyRound,
  Shield,
  Code2,
  User as UserIcon,
  Eye,
  EyeOff,
  UserPlus,
  Lock,
} from "lucide-react";
import { useFeedback } from "../hooks/useFeedback";
import FeedbackBanner from "../components/common/FeedbackBanner";
import ReportCanvasDesigner from "../components/settings/ReportCanvasDesigner";
import {
  getReceiptConfig,
  saveReceiptConfig,
  resetReceiptConfig,
} from "../components/patients/receiptConfig";
import {
  saveLabReceiptSettings,
  fetchLabUsers,
  updateLabUserPassword,
  createLabUser,
} from "../services/api";

const ROLE_SECTIONS = [
  {
    key: "developer",
    title: "Developer Passwords",
    subtitle: "Full system, settings, and user access control",
    icon: Code2,
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  {
    key: "admin",
    title: "Admin Passwords",
    subtitle: "Lab verification, doctors, and clinical operations",
    icon: Shield,
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  {
    key: "user",
    title: "User (Staff) Passwords",
    subtitle: "Front-desk registration, sample intake, and result entry",
    icon: UserIcon,
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
];

export default function SettingsPage({ user, onNavigate }) {
  const role = (user?.role || "user").toLowerCase();
  const isDeveloper = role === "developer";

  const [activeTab, setActiveTab] = useState("report");
  const [receiptCfg, setReceiptCfg] = useState(() => getReceiptConfig());
  const [savingReceipt, setSavingReceipt] = useState(false);
  const { feedback, setFeedback, clearFeedback } = useFeedback();

  // Developer-only Users & Password management state
  const [labUsers, setLabUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [passwordDrafts, setPasswordDrafts] = useState({});
  const [showPassMap, setShowPassMap] = useState({});
  const [savingUserId, setSavingUserId] = useState(null);

  const [newAccount, setNewAccount] = useState({
    username: "",
    display_name: "",
    role: "user",
    password: "",
  });
  const [creatingUser, setCreatingUser] = useState(false);

  const loadLabUsers = useCallback(async () => {
    if (!isDeveloper) return;
    setUsersLoading(true);
    try {
      const res = await fetchLabUsers();
      setLabUsers(Array.isArray(res?.users) ? res.users : []);
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Could not load lab users." });
    } finally {
      setUsersLoading(false);
    }
  }, [isDeveloper, setFeedback]);

  useEffect(() => {
    if (isDeveloper && activeTab === "users") {
      void loadLabUsers();
    }
  }, [isDeveloper, activeTab, loadLabUsers]);

  if (!isDeveloper) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs space-y-3">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-rose-50 text-rose-600">
          <Lock size={22} />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Developer Access Only</h2>
        <p className="text-xs text-slate-500">
          Settings and password management can only be modified when signed in as a Developer.
        </p>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
          >
            Back to Dashboard
          </button>
        )}
      </div>
    );
  }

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
      await saveLabReceiptSettings(receiptCfg);
      setFeedback({
        type: "success",
        message: "Receipt & facility settings saved to database and synced across lab terminals.",
      });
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

  async function handleUpdateUserPassword(u) {
    const draft = passwordDrafts[u.user_id] || { password: "", confirm: "" };
    if (!draft.password || draft.password.length < 4) {
      setFeedback({
        type: "error",
        message: `Enter at least 4 characters for @${u.username}'s new password.`,
      });
      return;
    }
    if (draft.confirm !== undefined && draft.confirm !== "" && draft.password !== draft.confirm) {
      setFeedback({
        type: "error",
        message: `Passwords do not match for @${u.username}.`,
      });
      return;
    }

    setSavingUserId(u.user_id);
    setFeedback({ type: "", message: "" });
    try {
      const res = await updateLabUserPassword(u.user_id, draft.password);
      setPasswordDrafts((prev) => ({ ...prev, [u.user_id]: { password: "", confirm: "" } }));
      setFeedback({
        type: "success",
        message: res?.message || `Updated password for @${u.username}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || `Could not update password for @${u.username}.`,
      });
    } finally {
      setSavingUserId(null);
    }
  }

  async function handleCreateLabUser(e) {
    e.preventDefault();
    if (!newAccount.username.trim() || newAccount.username.trim().length < 3) {
      setFeedback({ type: "error", message: "Username must be at least 3 characters." });
      return;
    }
    if (!newAccount.password || newAccount.password.length < 4) {
      setFeedback({ type: "error", message: "Password must be at least 4 characters." });
      return;
    }
    setCreatingUser(true);
    try {
      const res = await createLabUser(newAccount);
      setNewAccount({ username: "", display_name: "", role: "user", password: "" });
      setFeedback({ type: "success", message: res?.message || "User account created." });
      await loadLabUsers();
    } catch (err) {
      setFeedback({ type: "error", message: err.message || "Failed to create user." });
    } finally {
      setCreatingUser(false);
    }
  }

  return (
    <div className="w-full max-w-[1600px] space-y-4 print:max-w-none print:space-y-0">
      {/* Settings Top Subnav Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-5 py-3 rounded-2xl shadow-2xs print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("report")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer shrink-0 ${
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
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer shrink-0 ${
              activeTab === "receipt"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Receipt size={15} />
            <span>Receipt &amp; Billing</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("facility")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer shrink-0 ${
              activeTab === "facility"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Building2 size={15} />
            <span>Lab Facility Profile</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("users")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer shrink-0 ${
              activeTab === "users"
                ? "bg-teal-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Users size={15} />
            <span>Users &amp; Passwords</span>
          </button>
        </div>

        <div className="text-right text-[11px] text-slate-400 font-medium hidden sm:block">
          System Role: <strong className="text-purple-800 uppercase">{role}</strong>
        </div>
      </div>

      <FeedbackBanner
        feedback={feedback}
        onDismiss={clearFeedback}
        compact
        className="rounded-xl print:hidden"
      />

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
                  Customize half-A4 receipt width, headings, signatory, and visible columns (saved per lab).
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
                  checked={Boolean(receiptCfg.toggles[item.key])}
                  onChange={(e) => updateReceiptSection("toggles", item.key, e.target.checked)}
                  className="accent-teal-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 text-xs">
            <label className="font-bold text-slate-700 block mb-1">
              Receipt Footer Terms &amp; Notes (one per line)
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
                  Facility branding synced to database across receipts and lab terminals.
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
                value={user?.lab_code || ""}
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

      {activeTab === "users" && (
        <div className="space-y-4">
          {/* Role-Specific Password Sections: Developer, Admin, User */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {ROLE_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const roleUsers = labUsers.filter((u) => (u.role || "user").toLowerCase() === sec.key);
              return (
                <section
                  key={sec.key}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className={`grid h-9 w-9 place-items-center rounded-xl border ${sec.badgeClass}`}>
                        <Icon size={17} />
                      </span>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{sec.title}</h3>
                        <p className="text-[11px] text-slate-500">{sec.subtitle}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {roleUsers.length}
                    </span>
                  </div>

                  {usersLoading && labUsers.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">Loading accounts...</div>
                  ) : roleUsers.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      No {sec.key} accounts found in this lab.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {roleUsers.map((u) => {
                        const draft = passwordDrafts[u.user_id] || { password: "", confirm: "" };
                        const showPass = Boolean(showPassMap[u.user_id]);
                        const isBusy = savingUserId === u.user_id;

                        return (
                          <div
                            key={u.user_id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {u.display_name}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  @{u.username}
                                </div>
                              </div>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${sec.badgeClass}`}
                              >
                                {u.role}
                              </span>
                            </div>

                            <div className="space-y-2 pt-1">
                              <div className="relative">
                                <input
                                  type={showPass ? "text" : "password"}
                                  placeholder="New password (min 4 chars)"
                                  value={draft.password}
                                  onChange={(e) =>
                                    setPasswordDrafts((prev) => ({
                                      ...prev,
                                      [u.user_id]: { ...draft, password: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 py-1.5 text-xs text-slate-900 outline-none focus:border-teal-600"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowPassMap((prev) => ({
                                      ...prev,
                                      [u.user_id]: !showPass,
                                    }))
                                  }
                                  aria-label={showPass ? "Hide password" : "Show password"}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                              </div>

                              <input
                                type={showPass ? "text" : "password"}
                                placeholder="Confirm new password"
                                value={draft.confirm}
                                onChange={(e) =>
                                  setPasswordDrafts((prev) => ({
                                    ...prev,
                                    [u.user_id]: { ...draft, confirm: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-teal-600"
                              />

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUpdateUserPassword(u)}
                                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-black disabled:opacity-50 cursor-pointer"
                              >
                                <KeyRound size={13} />
                                <span>{isBusy ? "Updating..." : `Update ${u.role} Password`}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* Add New User Account (Developer Only) */}
          <form
            onSubmit={handleCreateLabUser}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <UserPlus size={16} className="text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">Create New Lab Account</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <input
                type="text"
                placeholder="Username (min 3 chars)"
                value={newAccount.username}
                onChange={(e) => setNewAccount((p) => ({ ...p, username: e.target.value }))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
                required
              />
              <input
                type="text"
                placeholder="Display Name"
                value={newAccount.display_name}
                onChange={(e) => setNewAccount((p) => ({ ...p, display_name: e.target.value }))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
              />
              <select
                value={newAccount.role}
                onChange={(e) => setNewAccount((p) => ({ ...p, role: e.target.value }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold text-slate-800 outline-none focus:border-teal-600"
              >
                <option value="user">User (Staff)</option>
                <option value="admin">Admin</option>
                <option value="developer">Developer</option>
              </select>
              <input
                type="password"
                placeholder="Initial password (min 4)"
                value={newAccount.password}
                onChange={(e) => setNewAccount((p) => ({ ...p, password: e.target.value }))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-teal-600"
                required
              />
              <button
                type="submit"
                disabled={creatingUser}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                <UserPlus size={14} />
                <span>{creatingUser ? "Creating..." : "Create Account"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
