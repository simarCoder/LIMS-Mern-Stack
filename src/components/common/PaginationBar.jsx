import { ChevronLeft, ChevronRight, Database } from "lucide-react";
import { PAGE_SIZE } from "../../utils/limsCache";

export default function PaginationBar({
  page = 1,
  total = 0,
  currentCount = 0,
  onPageChange,
  isLoading = false,
  bufferedCount = 0,
}) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIdx = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIdx = total === 0 ? 0 : Math.min(total, (page - 1) * PAGE_SIZE + currentCount);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs">
      <div className="flex items-center gap-2 text-slate-600">
        <span>
          Showing <strong className="font-mono text-slate-900">{startIdx}–{endIdx}</strong> of{" "}
          <strong className="font-mono text-slate-900">{total}</strong> records ({PAGE_SIZE}/page)
        </span>
        {bufferedCount > PAGE_SIZE && page % 2 === 1 && (
          <span className="hidden sm:inline-flex items-center gap-1 rounded-md bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10.5px] font-bold text-teal-800">
            <Database size={11} />
            <span>Next page cached (instant)</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange?.(Math.max(1, page - 1))}
          disabled={isLoading || page <= 1}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft size={14} />
          <span>Previous</span>
        </button>

        <span className="px-2 font-mono font-bold text-slate-800">
          Page {page} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange?.(Math.min(totalPages, page + 1))}
          disabled={isLoading || page >= totalPages}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
