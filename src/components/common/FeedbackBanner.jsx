import { AlertCircle, CheckCircle2 } from "lucide-react";

/**
 * Shared dismissible + auto-dismissing feedback banner.
 */
export default function FeedbackBanner({
  feedback,
  onDismiss,
  className = "",
  compact = false,
}) {
  if (!feedback?.message) return null;
  const isError = feedback.type === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex items-center justify-between gap-3 rounded-lg border px-4 ${
        compact ? "py-2.5 text-xs font-semibold" : "py-3 text-sm font-medium"
      } transition-opacity duration-200 ${
        isError
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      } ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {isError ? (
          <AlertCircle
            size={compact ? 15 : 18}
            className="shrink-0 text-rose-600"
          />
        ) : (
          <CheckCircle2
            size={compact ? 15 : 18}
            className="shrink-0 text-emerald-600"
          />
        )}
        <span className="truncate sm:whitespace-normal">{feedback.message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-xs font-bold opacity-60 hover:opacity-100 cursor-pointer shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}
