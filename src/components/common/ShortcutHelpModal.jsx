import { Keyboard, X } from "lucide-react";

const SHORTCUT_GROUPS = [
  {
    title: "Workspace Navigation",
    items: [
      { keys: ["Alt", "1"], desc: "Dashboard" },
      { keys: ["Alt", "2"], desc: "Patient Directory" },
      { keys: ["Alt", "N"], desc: "New Patient Registration" },
      { keys: ["Alt", "3"], desc: "Samples & Tube Queue" },
      { keys: ["Alt", "4"], desc: "Test Catalogue" },
      { keys: ["Alt", "5"], desc: "Diagnosis & Reports" },
      { keys: ["Alt", "6"], desc: "Collection & Dues" },
      { keys: ["Alt", "7"], desc: "Referring Doctors" },
      { keys: ["Alt", "S"], desc: "Settings" },
    ],
  },
  {
    title: "Quick Actions & Entry",
    items: [
      { keys: ["/"], desc: "Focus Search Bar on current page" },
      { keys: ["Ctrl", "S"], desc: "Save results (in Diagnosis entry)" },
      { keys: ["Enter"], desc: "Jump to next parameter input (Diagnosis)" },
      { keys: ["?"], desc: "Open / close this Shortcuts guide" },
      { keys: ["Esc"], desc: "Close modal or exit search box" },
    ],
  },
];

export default function ShortcutHelpModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs print:hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal-600 text-white">
              <Keyboard size={17} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-slate-500">
                Speed up reception, sample intake, and diagnosis without touching the mouse.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
            aria-label="Close shortcuts guide"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-5 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-teal-700 border-b border-slate-100 pb-1">
                {group.title}
              </h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.desc}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-700 font-medium">{item.desc}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-800 shadow-2xs"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
