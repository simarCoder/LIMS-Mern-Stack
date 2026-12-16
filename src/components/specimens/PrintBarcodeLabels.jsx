import { useMemo, useState } from "react";
import { Printer, X, Check, Barcode } from "lucide-react";
import BarcodeSvg, { encodeCode128B } from "./BarcodeSvg";
import { ensureSpecimensHaveBarcodes, mapTestsToSpecimens } from "./tubeTypes";

const LABEL_PRESETS = [
  { id: "50x25", label: "Thermal 50 × 25 mm", widthMm: 50, heightMm: 25 },
  { id: "38x25", label: "Compact 38 × 25 mm", widthMm: 38, heightMm: 25 },
  { id: "a4", label: "A4 Label Sheet (Grid)", widthMm: 62, heightMm: 32 },
];

function buildBarcodeSvgHtml(barcodeValue, height = 38) {
  const encoded = encodeCode128B(barcodeValue);
  if (!encoded.totalWidth) return "";
  const rects = encoded.bars
    .map(
      (b) =>
        `<rect x="${b.x}" y="1" width="${b.width}" height="${height}" fill="#000" />`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalWidth} ${height + 14}" style="width:100%;height:${height + 12}px;display:block;" shape-rendering="crispEdges">
    <rect x="0" y="0" width="${encoded.totalWidth}" height="${height + 14}" fill="#fff"/>
    ${rects}
    <text x="${encoded.totalWidth / 2}" y="${height + 11}" text-anchor="middle" font-family="monospace" font-weight="700" font-size="10" fill="#000" letter-spacing="1">${encoded.text}</text>
  </svg>`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function PrintBarcodeLabels({
  isOpen,
  order,
  patient,
  specimens: propSpecimens,
  onClose,
}) {
  const tubes = useMemo(() => {
    const raw =
      propSpecimens && propSpecimens.length > 0
        ? propSpecimens
        : order?.specimens && order.specimens.length > 0
          ? order.specimens
          : mapTestsToSpecimens(order?.items || [], order);
    return ensureSpecimensHaveBarcodes(raw, order);
  }, [propSpecimens, order]);

  const [selectedIndices, setSelectedIndices] = useState(() =>
    tubes.map((_, idx) => idx),
  );
  const [presetId, setPresetId] = useState("50x25");
  const [copies, setCopies] = useState(1);

  if (!isOpen || !order) return null;

  const p = patient || order.patient || {};
  const patientName = p.patient_name || order.patient_name_snapshot || "Patient";
  const patientId = p.patientId || order.patient_code_snapshot || (p.id ? `P${p.id}` : "");
  const ageGender = [
    p.patient_age ? `${p.patient_age}${p.patient_age_type === "Months" ? "M" : p.patient_age_type === "Days" ? "D" : "Y"}` : order.patient_age_snapshot,
    p.patient_gender ? p.patient_gender[0] : order.patient_gender_snapshot?.[0],
  ]
    .filter(Boolean)
    .join("/");

  const activePreset = LABEL_PRESETS.find((pr) => pr.id === presetId) || LABEL_PRESETS[0];

  function toggleTube(idx) {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  }

  function handlePrintStickers() {
    const chosen = tubes.filter((_, idx) => selectedIndices.includes(idx));
    if (chosen.length === 0) return;

    const stickers = [];
    for (const tube of chosen) {
      const qty = Math.max(1, Number(copies) || 1);
      for (let c = 0; c < qty; c += 1) {
        stickers.push(tube);
      }
    }

    const isA4 = activePreset.id === "a4";
    const pageRule = isA4
      ? `@page { size: A4; margin: 8mm; }`
      : `@page { size: ${activePreset.widthMm}mm ${activePreset.heightMm}mm; margin: 1mm; }`;

    const stickersHtml = stickers
      .map((tube) => {
        const testsText = (tube.assignedTestCodes?.length
          ? tube.assignedTestCodes
          : tube.assignedTests || []
        ).join(", ");
        const machinesText = (tube.assignedMachines || []).join(" / ");
        const tubeCap = tube.tubeDef?.capLabel || tube.specimenName || "SAMPLE";
        const svgHtml = buildBarcodeSvgHtml(tube.barcode, isA4 ? 36 : 30);

        return `<div class="sticker">
          <div class="row-top">
            <span class="pname">${escapeHtml(patientName)}</span>
            <span class="meta">${escapeHtml(ageGender)} · ${escapeHtml(patientId)}</span>
          </div>
          <div class="barcode-wrap">${svgHtml}</div>
          <div class="row-bottom">
            <span class="ord">${escapeHtml(order.order_no)} · ${escapeHtml(tubeCap)}</span>
            <span class="tests">${escapeHtml(testsText)}</span>
          </div>
          ${machinesText ? `<div class="machine-line">${escapeHtml(machinesText)}</div>` : ""}
        </div>`;
      })
      .join("");

    const printWin = window.open("", "_blank", "width=720,height=600");
    if (!printWin) return;

    printWin.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Barcode Labels - ${escapeHtml(order.order_no)}</title>
  <style>
    ${pageRule}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      background: #fff;
      color: #000;
      ${isA4 ? "display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm;" : ""}
    }
    .sticker {
      width: ${isA4 ? "100%" : `${activePreset.widthMm - 2}mm`};
      height: ${isA4 ? `${activePreset.heightMm}mm` : `${activePreset.heightMm - 2}mm`};
      padding: 1.2mm 1.6mm;
      border: ${isA4 ? "1px dashed #cbd5e1" : "none"};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-after: ${isA4 ? "auto" : "always"};
      break-inside: avoid;
    }
    .row-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px;
      font-size: ${isA4 ? "8.5pt" : "7pt"};
      line-height: 1.1;
    }
    .pname {
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 65%;
    }
    .meta {
      font-family: monospace;
      font-size: ${isA4 ? "7.5pt" : "6.5pt"};
      font-weight: 700;
      white-space: nowrap;
    }
    .barcode-wrap {
      width: 100%;
      margin: 0.5mm 0;
    }
    .row-bottom {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px;
      font-size: ${isA4 ? "7.5pt" : "6.2pt"};
      line-height: 1.1;
    }
    .ord {
      font-weight: 700;
      white-space: nowrap;
    }
    .tests {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 55%;
      text-align: right;
    }
    .machine-line {
      font-size: 5.5pt;
      font-weight: 700;
      text-align: right;
      letter-spacing: 0.3px;
    }
  </style>
</head>
<body>
  ${stickersHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 150);
    };
  </script>
</body>
</html>`);
    printWin.document.close();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-white">
              <Barcode size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Print Sample Barcode Labels
              </h2>
              <p className="text-[11px] text-slate-500">
                {order.order_no} · {patientName} ({patientId})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Options Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-600">Label Size:</span>
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
            >
              {LABEL_PRESETS.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-600">Copies per tube:</span>
            <input
              type="number"
              min={1}
              max={10}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              className="h-8 w-16 rounded-lg border border-slate-300 px-2 text-center font-mono text-xs font-bold text-slate-900 outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Sticker Preview List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/70">
          {tubes.map((tube, idx) => {
            const isSelected = selectedIndices.includes(idx);
            const testsText = (tube.assignedTestCodes?.length
              ? tube.assignedTestCodes
              : tube.assignedTests || []
            ).join(", ");
            const machinesText = (tube.assignedMachines || []).join(" / ");

            return (
              <div
                key={`${tube.specimenId}-${idx}`}
                onClick={() => toggleTube(idx)}
                className={`rounded-xl border p-3.5 transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isSelected
                    ? "border-teal-600 bg-white ring-1 ring-teal-500/20 shadow-2xs"
                    : "border-slate-200 bg-slate-100/70 opacity-60"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 grid h-5 w-5 place-items-center rounded border text-white shrink-0 ${
                      isSelected ? "border-teal-600 bg-teal-600" : "border-slate-300 bg-white"
                    }`}
                  >
                    {isSelected && <Check size={12} strokeWidth={3} />}
                  </span>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: tube.tubeDef?.capColor || "#0d9488" }}
                      />
                      <span className="text-xs font-bold text-slate-900">
                        {tube.specimenName || tube.tubeDef?.name}
                      </span>
                      {machinesText && (
                        <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                          {machinesText}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Tests: <span className="font-semibold text-slate-800">{testsText || "General"}</span>
                    </p>
                  </div>
                </div>

                {/* Live Sticker Preview */}
                <div className="w-56 shrink-0 rounded-lg border border-slate-300 bg-white p-2 shadow-2xs">
                  <div className="flex items-center justify-between text-[9px] font-bold text-slate-800 mb-0.5">
                    <span className="truncate max-w-[125px]">{patientName}</span>
                    <span className="font-mono">{ageGender} · {patientId}</span>
                  </div>
                  <BarcodeSvg value={tube.barcode} height={28} fontSize={9} />
                  <div className="flex items-center justify-between text-[8.5px] font-semibold text-slate-600 mt-0.5">
                    <span>{order.order_no} · {tube.tubeDef?.capLabel || "TUBE"}</span>
                    <span className="truncate max-w-[100px]">{testsText}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-5 py-3.5">
          <span className="text-xs text-slate-500">
            {selectedIndices.length} of {tubes.length} tube label(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={selectedIndices.length === 0}
              onClick={handlePrintStickers}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Printer size={14} />
              <span>Print Barcodes ({selectedIndices.length * copies})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
