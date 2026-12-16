import { Snowflake } from "lucide-react";

/**
 * Aesthetic centered screen-overlay loader featuring a Snowflake
 * that accelerates, slows down, and accelerates again smoothly.
 */
export default function SnowflakeLoaderOverlay({
  visible = false,
  label = "Loading...",
  sublabel = "",
  blocking = false,
}) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`fixed inset-0 z-[80] flex items-center justify-center p-4 transition-opacity print:hidden ${
        blocking
          ? "bg-slate-950/55 backdrop-blur-xs pointer-events-auto"
          : "bg-slate-950/20 backdrop-blur-[1.5px] pointer-events-none"
      }`}
    >
      <div className="relative flex flex-col items-center justify-center rounded-3xl border border-sky-200/30 bg-[#0d1726]/90 px-7 py-6 text-white shadow-2xl shadow-black/50 backdrop-blur-md">
        {/* 3D Frosted Outer Halo */}
        <div className="relative grid h-18 w-18 place-items-center">
          <span className="snowflake-halo-ring absolute inset-0 rounded-full border-2 border-sky-300/25 border-t-teal-300/90 border-r-sky-200/60" />
          <span className="absolute inset-2 rounded-full bg-gradient-to-br from-sky-300/15 via-teal-400/10 to-transparent blur-[1px]" />
          <Snowflake
            size={34}
            strokeWidth={1.85}
            className="snowflake-spin-surge relative z-10 text-sky-100 drop-shadow-[0_0_10px_rgba(125,211,252,0.65)]"
          />
        </div>

        {label && (
          <p className="mt-3 text-xs font-bold tracking-wider uppercase text-sky-100">
            {label}
          </p>
        )}
        {sublabel && (
          <p className="mt-0.5 text-[11px] font-medium text-sky-200/75 text-center max-w-[220px]">
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );
}
