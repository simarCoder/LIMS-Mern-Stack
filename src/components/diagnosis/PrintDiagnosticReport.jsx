import { Fragment, useRef, useMemo, useState } from "react";
import { Printer, ArrowLeft, CheckCircle2, Sliders, AlertTriangle } from "lucide-react";
import { getReportConfig, resolveReportInks } from "../settings/reportConfig";
import {
  evaluateAbnormalValue,
  resolveGenderReferenceRange,
} from "../../utils/referenceRange";

export default function PrintDiagnosticReport({
  order,
  facility: facilityProp,
  onBack,
  onOpenDesigner,
  onOpenCollection,
}) {
  const reportRef = useRef(null);
  const config = useMemo(() => getReportConfig(), []);
  const inks = useMemo(() => resolveReportInks(config), [config]);
  const [dueConfirmOpen, setDueConfirmOpen] = useState(false);

  if (!order) return null;

  const facility = facilityProp || config.facility;
  const patient = order.patient || {};
  const items = order.items || [];
  const doctorRemarks = order.doctor_remarks || "";
  const verifiedBy =
    order.verified_by || facility.pathologistTitle || "Dr. S. K. Mukherjee (MD Path)";
  const verifiedAt = order.verified_at
    ? new Date(order.verified_at).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

  const sampleDate = order.created_at
    ? new Date(order.created_at).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  const dueAmount = Number(order.due_amount || 0);
  const hasDueWarning = dueAmount > 0.009 && config.toggles?.warnOnDueReportRelease !== false;

  function handlePrint() {
    if (hasDueWarning) {
      setDueConfirmOpen(true);
      return;
    }
    window.print();
  }

  function getAbnormalFlag(value, refRange) {
    return evaluateAbnormalValue(value, refRange, patient.patient_gender);
  }

  function getPositionStyle(pos = {}) {
    const x = Number(pos.xMm || 0);
    const y = Number(pos.yMm || 0);
    const width = Number(pos.widthPct || 100);
    return {
      width: `${width}%`,
      transform: x !== 0 || y !== 0 ? `translate(${x}mm, ${y}mm)` : undefined,
      position: "relative",
    };
  }

  const receiptNumber = order.order_no || (order.id ? `R${order.id}` : "R1");
  const patientId = patient.patientId || (patient.id ? `P${patient.id}` : "P1");
  const sampleTypeLabel =
    (Array.isArray(order.specimens) && order.specimens.length > 0
      ? order.specimens.map((s) => s.specimenName || s.tubeDef?.name).filter(Boolean).join(", ")
      : "") || "Whole Blood (EDTA)";

  const headerBlocks = (config.customBlocks || []).filter((b) => b.placement === "header");
  const bodyBlocks = (config.customBlocks || []).filter((b) => b.placement === "body");
  const footerBlocks = (config.customBlocks || []).filter((b) => b.placement === "footer");

  function renderCustomBlock(blk) {
    const alignClass =
      blk.align === "center"
        ? "text-center"
        : blk.align === "right"
        ? "text-right"
        : "text-left";
    return (
      <div
        key={blk.id}
        style={{
          ...getPositionStyle(blk),
          fontSize: `${blk.fontSizeMm || 3.1}mm`,
          borderColor: blk.showBorder ? "#64748b" : undefined,
        }}
        className={`rounded-lg px-2.5 py-1 bg-white ${alignClass} ${blk.showBorder ? "border" : ""}`}
      >
        <span
          style={{ color: inks.text }}
          className={`whitespace-pre-wrap ${blk.bold ? "font-semibold" : "font-medium"}`}
        >
          {blk.text}
        </span>
      </div>
    );
  }

  function renderSection(sectionKey) {
    const pos = config.sectionPositions?.[sectionKey] || { xMm: 0, yMm: 0, widthPct: 100 };

    switch (sectionKey) {
      case "letterhead": {
        const hiddenHeader = !config.toggles.showHeader;
        return (
          <header
            key="letterhead"
            style={{
              ...getPositionStyle(pos),
              paddingBottom: `${config.layout.headerPaddingBottomMm}mm`,
              visibility: hiddenHeader ? "hidden" : "visible",
              borderColor: config.toggles.showLetterheadBorder ? "#475569" : "transparent",
            }}
            className={config.toggles.showLetterheadBorder ? "border-b pb-2" : ""}
          >
            <div className="flex items-start justify-between">
              <div>
                {config.toggles.showLabName && (
                  <h1
                    style={{ fontSize: `${config.layout.headerFontSizeMm}mm`, color: inks.text }}
                    className="font-bold uppercase tracking-tight leading-tight"
                  >
                    {facility.name}
                  </h1>
                )}
                {config.toggles.showLabTagline && (
                  <p
                    style={{ color: inks.accent }}
                    className="text-[2.5mm] font-semibold tracking-widest uppercase mt-0.5"
                  >
                    {facility.tagline}
                  </p>
                )}
                {config.toggles.showLabContact && (
                  <p className="text-[2.7mm] text-slate-700 font-medium mt-0.5">
                    {facility.address} · Phone: {facility.phone}
                  </p>
                )}
              </div>
              {config.toggles.showReportTitleBadge && (
                <div className="text-right">
                  <span
                    style={{ borderColor: inks.accent, color: inks.accent }}
                    className="inline-block rounded-lg border bg-white px-3 py-1 text-[2.6mm] font-bold uppercase tracking-wider"
                  >
                    {facility.reportTitle || "DIAGNOSTIC REPORT"}
                  </span>
                </div>
              )}
            </div>
          </header>
        );
      }

      case "demographics": {
        const hiddenBox = !config.toggles.showDemographicsBox;
        const demoCols = Math.max(1, Math.min(6, Number(config.layout.demographicsColumns || 2)));
        const demoRows = Math.max(0, Math.min(10, Number(config.layout.demographicsRows || 0)));
        return (
          <section
            key="demographics"
            style={{
              ...getPositionStyle(pos),
              padding: `${config.layout.demographicsPaddingMm}mm`,
              borderColor: config.toggles.showDemographicsBorder ? "#94a3b8" : "transparent",
              visibility: hiddenBox ? "hidden" : "visible",
            }}
            className={`my-2 rounded-lg bg-white text-[2.9mm] ${
              config.toggles.showDemographicsBorder ? "border" : ""
            }`}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${demoCols}, minmax(0, 1fr))`,
                gridTemplateRows: demoRows > 0 ? `repeat(${demoRows}, minmax(0, auto))` : undefined,
              }}
              className="gap-y-1.5 gap-x-4"
            >
              <div>
                <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                  Patient Name
                </span>
                <strong style={{ color: inks.text }} className="font-bold truncate block">
                  {patient.honorific_title ? `${patient.honorific_title} ` : ""}
                  {patient.patient_name || "—"}
                </strong>
              </div>

              {config.toggles.showPatientId && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Patient ID
                  </span>
                  <strong style={{ color: inks.accent }} className="font-mono font-bold block">
                    {patientId}
                  </strong>
                </div>
              )}

              <div>
                <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                  Age / Gender
                </span>
                <strong style={{ color: inks.text }} className="font-semibold block">
                  {patient.patient_age ? `${patient.patient_age} ${patient.patient_age_type || "Y"}` : "—"} / {patient.patient_gender || "—"}
                </strong>
              </div>

              {config.toggles.showReceiptNo && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Receipt No
                  </span>
                  <strong style={{ color: inks.text }} className="font-mono font-bold block">
                    {receiptNumber}
                  </strong>
                </div>
              )}

              {config.toggles.showReferredBy && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Referred By
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block truncate">
                    {order.referring_doctor_name || "Self / Walk-in"}
                  </span>
                </div>
              )}

              {config.toggles.showSampleDate && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Sample Collected
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block">
                    {sampleDate}
                  </span>
                </div>
              )}

              {config.toggles.showReportDate && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Report Date
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block">
                    {verifiedAt}
                  </span>
                </div>
              )}

              {config.toggles.showVerifiedStatus && (
                <div>
                  <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                    Status
                  </span>
                  <span
                    style={{ color: inks.verified }}
                    className="inline-flex items-center gap-1 font-bold text-[2.8mm]"
                  >
                    <CheckCircle2 size={11} strokeWidth={2.2} />
                    <span>Verified</span>
                  </span>
                </div>
              )}

              <div>
                <span className="text-slate-600 font-semibold block text-[2.2mm] uppercase tracking-wide">
                  Sample Type
                </span>
                <span style={{ color: inks.text }} className="font-medium block truncate">
                  {sampleTypeLabel}
                </span>
              </div>
            </div>
          </section>
        );
      }

      case "investigations":
        return (
          <main key="investigations" style={getPositionStyle(pos)} className="mt-1.5 space-y-1">
            <table
              style={{ fontSize: `${config.layout.baseFontSizeMm}mm`, color: inks.text }}
              className="w-full text-left border-collapse bg-white"
            >
              <thead>
                <tr className="border-y border-slate-600 bg-slate-100/90 font-bold uppercase tracking-wider text-[2.5mm] text-slate-900">
                  <th className="py-1.5 px-2 w-[42%]">Parameters</th>
                  <th className="py-1.5 px-2 text-right w-[18%]">Value</th>
                  {config.toggles.showFlag && (
                    <th className="py-1.5 px-2 text-center w-[10%]">H/L</th>
                  )}
                  {config.toggles.showUnit && (
                    <th className="py-1.5 px-2 text-center w-[12%]">Unit</th>
                  )}
                  {config.toggles.showRefInterval && (
                    <th className="py-1.5 px-2 text-left w-[18%]">Ref. Range</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <Fragment key={item.id}>
                    <tr className="bg-white border-b border-slate-500">
                      <td
                        colSpan={5}
                        style={{ color: inks.accent }}
                        className="pt-2 pb-1 px-2 font-extrabold uppercase tracking-wider text-[2.7mm]"
                      >
                        <div className="flex items-center justify-between">
                          <span>{item.ht_name}</span>
                          {config.toggles.showDepartmentBadge && (
                            <span className="font-mono font-semibold text-slate-600 text-[2.4mm]">
                              {item.ht_code}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {item.sub_tests && item.sub_tests.length > 0 ? (
                      item.sub_tests.map((st, idx) => {
                        const isHeading = (st.st_type || "").toLowerCase() === "heading";
                        if (isHeading) {
                          return (
                            <tr key={st.id || idx} className="border-y border-slate-300 bg-slate-50/90">
                              <td
                                colSpan={5}
                                style={{ color: inks.text }}
                                className="pt-1.5 pb-1 px-2 font-bold uppercase tracking-wider text-[2.45mm]"
                              >
                                {st.st_name}
                              </td>
                            </tr>
                          );
                        }

                        const flagObj = getAbnormalFlag(st.result_value, st.st_ref_ranges);
                        const isHigh = flagObj?.flag === "HIGH";
                        const isLow = flagObj?.flag === "LOW";
                        const cellPadStyle = {
                          paddingTop: `${config.layout.tableRowPaddingMm}mm`,
                          paddingBottom: `${config.layout.tableRowPaddingMm}mm`,
                        };
                        const valColor = isHigh ? inks.high : isLow ? inks.low : inks.text;

                        return (
                          <tr
                            key={st.id || idx}
                            style={{ borderColor: config.toggles.showTableBorders ? "#cbd5e1" : "transparent" }}
                            className={config.toggles.showTableBorders ? "border-b" : ""}
                          >
                            <td style={cellPadStyle} className="px-2 font-medium pl-3">
                              <span>{st.st_name}</span>
                              {config.toggles.showMethod && st.st_method && (
                                <span className="text-[2.3mm] text-slate-600 italic ml-1.5">
                                  ({st.st_method})
                                </span>
                              )}
                            </td>

                            <td
                              style={{ ...cellPadStyle, color: valColor }}
                              className={`px-2 text-right font-mono ${isHigh || isLow ? "font-bold" : "font-semibold"}`}
                            >
                              {st.result_value || "—"}
                            </td>

                            {config.toggles.showFlag && (
                              <td
                                style={{ ...cellPadStyle, color: valColor }}
                                className={`px-2 text-center text-[2.4mm] ${isHigh || isLow ? "font-extrabold" : "font-normal text-slate-500"}`}
                              >
                                {isHigh ? "H" : isLow ? "L" : "—"}
                              </td>
                            )}

                            {config.toggles.showUnit && (
                              <td
                                style={cellPadStyle}
                                className="px-2 text-center font-mono text-slate-700 text-[2.5mm]"
                              >
                                {st.st_unit || "—"}
                              </td>
                            )}

                            {config.toggles.showRefInterval && (
                              <td
                                style={cellPadStyle}
                                className="px-2 font-mono text-slate-700 text-[2.5mm] whitespace-normal"
                              >
                                {resolveGenderReferenceRange(st.st_ref_ranges, patient.patient_gender) || "—"}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-1.5 px-2 text-slate-600 italic pl-3">
                          Routine investigation completed.
                        </td>
                      </tr>
                    )}
                    {item.ht_interpretation && (
                      <tr className="bg-slate-50/50 border-b border-slate-200">
                        <td colSpan={5} className="px-3 py-1.5 text-[2.4mm] text-slate-700 whitespace-pre-line">
                          <span className="font-bold text-slate-800">Interpretation: </span>
                          {item.ht_interpretation}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>

            {/* CBC Analyzer Histograms & Scattergram (Auto-controlled by CBC Software selection) */}
            {config.toggles.showCbcGraphs !== false &&
              order.lis_cbc?.include_graphs &&
              order.lis_cbc?.images &&
              Object.keys(order.lis_cbc.images).length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-300 break-inside-avoid">
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      style={{ color: inks.accent }}
                      className="text-[2.35mm] font-bold uppercase tracking-wider"
                    >
                      CBC Analyzer Histograms &amp; Scattergram
                    </span>
                    {order.lis_cbc.abs_unit && (
                      <span className="text-[2.15mm] font-mono text-slate-500">
                        ABS Unit: {order.lis_cbc.abs_unit}
                        {order.lis_cbc.calc_mode === "calculated" ? " · Calculated ABS" : ""}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {Object.entries(order.lis_cbc.images).map(([label, rawImg]) => {
                      if (!rawImg || typeof rawImg !== "string") return null;
                      const src = rawImg.startsWith("data:image")
                        ? rawImg
                        : `data:image/png;base64,${rawImg}`;
                      const cleanLabel = label.replace(/\.HS-MS BMP|\.BMP/gi, "").trim();
                      return (
                        <div
                          key={label}
                          className="rounded border border-slate-300 bg-white p-1.5 text-center"
                        >
                          <img
                            src={src}
                            alt={cleanLabel}
                            className="w-full h-20 object-contain mx-auto"
                          />
                          <div className="mt-1 text-[2.15mm] font-semibold text-slate-700 truncate">
                            {cleanLabel}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
          </main>
        );

      case "remarks":
        if (!config.toggles.showDoctorRemarks || !doctorRemarks) return null;
        return (
          <section
            key="remarks"
            style={{
              ...getPositionStyle(pos),
              marginTop: `${config.layout.remarksMarginTopMm}mm`,
            }}
            className="rounded-lg border border-slate-400 p-2.5 text-xs bg-white"
          >
            <span
              style={{ color: inks.accent }}
              className="font-bold uppercase tracking-wider text-[2.4mm] block mb-0.5"
            >
              Pathologist Interpretation & Remarks
            </span>
            <p style={{ color: inks.text }} className="font-normal leading-snug font-sans text-[2.9mm]">
              {doctorRemarks}
            </p>
          </section>
        );

      case "signatures": {
        const hiddenFooter = !config.toggles.showFooter;
        return (
          <footer
            key="signatures"
            style={{
              ...getPositionStyle(pos),
              marginTop: `${config.layout.signaturesMarginTopMm}mm`,
              visibility: hiddenFooter ? "hidden" : "visible",
              color: inks.text,
            }}
            className="pt-2.5 border-t border-slate-400 flex items-end justify-between text-xs bg-white"
          >
            <div>
              {config.toggles.showEndOfReportText && (
                <>
                  <p className="font-semibold text-[2.5mm] uppercase tracking-wider text-slate-800">
                    *** End of Diagnostic Report ***
                  </p>
                  <p className="text-[2.3mm] text-slate-600 mt-0.5">
                    Verified electronically.
                  </p>
                </>
              )}
            </div>

            <div className="flex items-end gap-6 text-center">
              {config.toggles.showDualSignatures && (
                <div className="w-40 space-y-0.5">
                  <div className="border-b border-slate-500 h-5" />
                  <p className="font-bold text-[2.5mm] uppercase">
                    {facility.technologistTitle || "Medical Lab Technologist"}
                  </p>
                  <p className="text-[2.2mm] text-slate-600">Lab Technician</p>
                </div>
              )}

              {config.toggles.showPathologistSignature && (
                <div className="w-48 text-center space-y-0.5">
                  <div className="border-b border-slate-600 h-5" />
                  <p className="font-bold uppercase text-[2.5mm] tracking-wider">
                    {verifiedBy}
                  </p>
                  <p className="text-[2.2mm] text-slate-600">
                    {facility.pathologistSubtitle || "Consultant Pathologist & Lab Director"}
                  </p>
                </div>
              )}
            </div>
          </footer>
        );
      }

      default:
        return null;
    }
  }

  return (
    <div className="mx-auto flex flex-col items-center space-y-3 pb-8 w-full max-w-4xl print:max-w-none print:space-y-0 print:pb-0">
      <div className="w-full flex flex-wrap items-center justify-between gap-2 print:hidden bg-white px-3 sm:px-4 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Back to Diagnosis</span>
        </button>

        <div className="flex items-center gap-2">
          {onOpenDesigner && (
            <button
              type="button"
              onClick={onOpenDesigner}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <Sliders size={14} className="text-teal-600" />
              <span>Canvas Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700 transition cursor-pointer"
          >
            <Printer size={15} />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Due-Balance Warning Banner (Non-Printable) */}
      {hasDueWarning && (
        <div className="w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>
              <strong>Balance Due Warning:</strong> ₹{dueAmount.toFixed(2)} is still pending on Receipt #{receiptNumber}.
            </span>
          </div>
          {onOpenCollection && (
            <button
              type="button"
              onClick={onOpenCollection}
              className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              Settle in Collections
            </button>
          )}
        </div>
      )}

      {/* Confirmation Gate Modal when printing report with Balance Due */}
      {dueConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle size={20} />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Balance Due Before Report Release
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Receipt <strong>#{receiptNumber}</strong> has an unpaid balance of{" "}
                  <strong className="text-rose-700 font-mono">₹{dueAmount.toFixed(2)}</strong>.
                  Confirm if you want to release &amp; print this report anyway.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              {onOpenCollection && (
                <button
                  type="button"
                  onClick={() => {
                    setDueConfirmOpen(false);
                    onOpenCollection();
                  }}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Collect Balance First
                </button>
              )}
              <button
                type="button"
                onClick={() => setDueConfirmOpen(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setDueConfirmOpen(false);
                  setTimeout(() => window.print(), 80);
                }}
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                Print Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto print:overflow-visible">
        <div
          ref={reportRef}
          id="diagnostic-report-sheet"
          style={{
            boxSizing: "border-box",
          }}
          className="w-full min-w-[640px] sm:min-w-0 bg-white text-black border border-slate-300 p-4 sm:p-8 shadow-sm print:min-w-0 print:border-none print:shadow-none print:p-0"
        >
          <div className="space-y-1">
            {headerBlocks.map((blk) => renderCustomBlock(blk))}
            {config.sectionOrder.map((key) => renderSection(key))}
            {bodyBlocks.map((blk) => renderCustomBlock(blk))}
            {footerBlocks.map((blk) => renderCustomBlock(blk))}
          </div>
        </div>
      </div>

      <style>{`
        @page {
          size: A4 portrait;
          margin: ${config.page.marginTopMm}mm ${config.page.marginRightMm}mm ${config.page.marginBottomMm}mm ${config.page.marginLeftMm}mm;
        }

        @media print {
          html, body {
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          aside, nav, header:not(#diagnostic-report-sheet header), button {
            display: none !important;
          }

          #diagnostic-report-sheet {
            width: 100% !important;
            max-width: 100% !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }

          table {
            page-break-inside: auto;
          }

          tr {
            page-break-inside: avoid !important;
            page-break-after: auto;
          }
        }
      `}</style>
    </div>
  );
}
