import { useState, useRef, useEffect } from "react";
import {
  Sliders,
  Save,
  RotateCcw,
  Printer,
  Move,
  CheckCircle2,
  Maximize2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Bookmark,
  Grid3X3,
  Layers,
  Eye,
  EyeOff,
} from "lucide-react";
import { resolveGenderReferenceRange } from "../../utils/referenceRange";
import {
  REPORT_PRESETS,
  ACCENT_INK_SWATCHES,
  getReportConfig,
  saveReportConfig,
  resetReportConfig,
  getCustomReportPresets,
  saveCustomReportPresets,
  resolveReportInks,
} from "./reportConfig";
import { saveLabReportSettings } from "../../services/api";

const SAMPLE_TEST_ITEMS = [
  {
    name: "Haemoglobin (Hb)",
    value: "14.2",
    unit: "g/dL",
    flag: "NORMAL",
    range: "Male: 13.0 - 17.0, Female: 12.0 - 15.5",
  },
  {
    name: "Total RBC Count",
    value: "4.85",
    unit: "million/µL",
    flag: "NORMAL",
    range: "Male: 4.5 - 5.5, Female: 3.8 - 4.8",
  },
  {
    name: "Total Leukocyte Count (WBC)",
    value: "12,400",
    unit: "cells/µL",
    flag: "HIGH",
    range: "4,000 - 11,000",
  },
  {
    name: "Platelet Count",
    value: "2.45",
    unit: "lakhs/µL",
    flag: "NORMAL",
    range: "1.50 - 4.50",
  },
  {
    name: "Red Cell Indices",
    isHeading: true,
  },
  {
    name: "Packed Cell Volume (PCV)",
    value: "42.6",
    unit: "%",
    flag: "NORMAL",
    range: "Male: 40 - 50, Female: 36 - 46",
  },
  {
    name: "Mean Corpuscular Volume (MCV)",
    value: "76.2",
    unit: "fL",
    flag: "LOW",
    range: "80 - 100",
  },
  {
    name: "Mean Corpuscular Hemoglobin (MCH)",
    value: "29.3",
    unit: "pg",
    flag: "NORMAL",
    range: "27 - 32",
  },
  {
    name: "MCHC",
    value: "33.3",
    unit: "g/dL",
    flag: "NORMAL",
    range: "31.5 - 34.5",
  },
  {
    name: "Neutrophils",
    value: "64",
    unit: "%",
    flag: "NORMAL",
    range: "40 - 70",
  },
  {
    name: "Lymphocytes",
    value: "28",
    unit: "%",
    flag: "NORMAL",
    range: "20 - 40",
  },
];

const SECTION_LABELS = {
  letterhead: "Header / Letterhead",
  demographics: "Patient Details Box",
  investigations: "Test Results Table",
  remarks: "Pathologist Remarks",
  signatures: "Footer / Signatures",
};

function NumField({ label, value, onChange, unit = "mm", step = 0.5, min = -100, max = 200 }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-700 truncate">{label}</span>
      <div className="flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:border-teal-600 focus-within:ring-1 focus-within:ring-teal-600 shrink-0">
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          value={Number.isFinite(Number(value)) ? value : 0}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            onChange(Number.isNaN(val) ? 0 : val);
          }}
          className="w-16 px-2 py-1 text-right text-xs font-mono font-bold text-slate-900 outline-none bg-transparent"
        />
        <span className="bg-slate-100 border-l border-slate-200 px-1.5 py-1 text-[10px] font-mono font-bold text-slate-600 select-none">
          {unit}
        </span>
      </div>
    </div>
  );
}

function ToggleButton({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer text-left flex items-center justify-between gap-1.5 ${
        active
          ? "border-teal-700 bg-teal-50 text-teal-950"
          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
      }`}
    >
      <span className="truncate">{label}</span>
      <span
        className={`h-2 w-2 rounded-full shrink-0 ${
          active ? "bg-teal-600" : "bg-slate-300"
        }`}
      />
    </button>
  );
}

export default function ReportCanvasDesigner() {
  const [config, setConfig] = useState(() => getReportConfig());
  const [customPresets, setCustomPresets] = useState(() => getCustomReportPresets());
  const [newPresetName, setNewPresetName] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [selectedTarget, setSelectedTarget] = useState({ kind: "section", id: "letterhead" });
  const canvasRef = useRef(null);
  const dragSessionRef = useRef(null);

  const inks = resolveReportInks(config);

  function updateConfig(section, key, value) {
    setConfig((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: value,
      },
    }));
    setSaveSuccess(false);
  }

  function toggleFlag(key) {
    updateConfig("toggles", key, !config.toggles[key]);
  }

  function applyPreset(preset) {
    setConfig((prev) => ({
      ...prev,
      activePresetId: preset.id,
      colors: { ...prev.colors, ...(preset.patch?.colors || {}) },
      toggles: { ...prev.toggles, ...(preset.patch?.toggles || {}) },
      facility: { ...prev.facility, ...(preset.patch?.facility || {}) },
      customBlocks: preset.patch?.customBlocks ?? prev.customBlocks,
    }));
    setSaveSuccess(false);
  }

  function handleSaveNewPreset() {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const preset = {
      id: `custom_${Date.now()}`,
      name: trimmed,
      description: "Saved Header, Footer & Ink configuration",
      patch: {
        colors: { ...config.colors },
        toggles: { ...config.toggles },
        facility: { ...config.facility },
        customBlocks: [...(config.customBlocks || [])],
      },
    };
    const next = [...customPresets, preset];
    setCustomPresets(next);
    saveCustomReportPresets(next);
    setConfig((prev) => ({ ...prev, activePresetId: preset.id }));
    setNewPresetName("");
  }

  function handleDeleteCustomPreset(presetId) {
    const next = customPresets.filter((p) => p.id !== presetId);
    setCustomPresets(next);
    saveCustomReportPresets(next);
  }

  function updateSectionPosition(sectionKey, field, value) {
    setConfig((prev) => ({
      ...prev,
      sectionPositions: {
        ...prev.sectionPositions,
        [sectionKey]: {
          ...(prev.sectionPositions?.[sectionKey] || { xMm: 0, yMm: 0, widthPct: 100 }),
          [field]: value,
        },
      },
    }));
    setSaveSuccess(false);
  }

  function moveSectionInOrder(sectionKey, direction) {
    setConfig((prev) => {
      const idx = prev.sectionOrder.indexOf(sectionKey);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.sectionOrder.length) return prev;
      const next = [...prev.sectionOrder];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, sectionOrder: next };
    });
    setSaveSuccess(false);
  }

  function addCustomBlock(placement) {
    const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const defaultsByPlacement = {
      header: {
        title: "Extra Header",
        text: "NABL / ISO Certified Clinical Diagnostic Centre · Home Collection Available",
        fontSizeMm: 3.1,
        align: "center",
        bold: true,
        showBorder: true,
      },
      footer: {
        title: "Extra Footer",
        text: "Note: Results correlate clinically. Partial reproduction of this report is not permitted.",
        fontSizeMm: 2.9,
        align: "center",
        bold: true,
        showBorder: true,
      },
      body: {
        title: "Custom Note",
        text: "Sample integrity verified prior to analysis.",
        fontSizeMm: 3.0,
        align: "left",
        bold: false,
        showBorder: true,
      },
    };
    const preset = defaultsByPlacement[placement] || defaultsByPlacement.body;
    const newBlock = {
      id,
      placement,
      ...preset,
      xMm: 0,
      yMm: 0,
      widthPct: 100,
    };
    setConfig((prev) => ({
      ...prev,
      customBlocks: [...(prev.customBlocks || []), newBlock],
    }));
    setSelectedTarget({ kind: "custom", id });
    setSaveSuccess(false);
  }

  function updateCustomBlock(blockId, field, value) {
    setConfig((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).map((blk) =>
        blk.id === blockId ? { ...blk, [field]: value } : blk,
      ),
    }));
    setSaveSuccess(false);
  }

  function removeCustomBlock(blockId) {
    setConfig((prev) => ({
      ...prev,
      customBlocks: (prev.customBlocks || []).filter((blk) => blk.id !== blockId),
    }));
    setSelectedTarget({ kind: "section", id: "letterhead" });
    setSaveSuccess(false);
  }

  function startPointerDrag(e, kind, id) {
    if (e.button !== 0) return;
    if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(e.target.tagName)) return;
    e.preventDefault();
    setSelectedTarget({ kind, id });

    const sheetEl = canvasRef.current;
    const sheetWidthPx = sheetEl ? sheetEl.getBoundingClientRect().width : 793.7;
    const pxPerMm = sheetWidthPx / 210;

    let origX = 0;
    let origY = 0;
    if (kind === "section") {
      const pos = config.sectionPositions?.[id] || { xMm: 0, yMm: 0 };
      origX = Number(pos.xMm || 0);
      origY = Number(pos.yMm || 0);
    } else {
      const blk = (config.customBlocks || []).find((b) => b.id === id);
      origX = Number(blk?.xMm || 0);
      origY = Number(blk?.yMm || 0);
    }

    dragSessionRef.current = {
      kind,
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      pxPerMm,
    };
  }

  useEffect(() => {
    function handlePointerMove(e) {
      const session = dragSessionRef.current;
      if (!session) return;
      const dxMm = Number(((e.clientX - session.startX) / session.pxPerMm).toFixed(1));
      const dyMm = Number(((e.clientY - session.startY) / session.pxPerMm).toFixed(1));
      const nextX = Number((session.origX + dxMm).toFixed(1));
      const nextY = Number((session.origY + dyMm).toFixed(1));

      if (session.kind === "section") {
        setConfig((prev) => ({
          ...prev,
          sectionPositions: {
            ...prev.sectionPositions,
            [session.id]: {
              ...(prev.sectionPositions?.[session.id] || { widthPct: 100 }),
              xMm: nextX,
              yMm: nextY,
            },
          },
        }));
      } else {
        setConfig((prev) => ({
          ...prev,
          customBlocks: (prev.customBlocks || []).map((blk) =>
            blk.id === session.id ? { ...blk, xMm: nextX, yMm: nextY } : blk,
          ),
        }));
      }
      setSaveSuccess(false);
    }

    function handlePointerUp() {
      dragSessionRef.current = null;
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  async function handleSave() {
    saveReportConfig(config);
    try {
      await saveLabReportSettings(config);
      setSaveSuccess("Synced to Database!");
    } catch {
      setSaveSuccess("Saved Locally");
    }
    setTimeout(() => setSaveSuccess(""), 2800);
  }

  function handleReset() {
    const fresh = resetReportConfig();
    setConfig(fresh);
    setSelectedTarget({ kind: "section", id: "letterhead" });
    setSaveSuccess("Defaults Restored");
    setTimeout(() => setSaveSuccess(""), 2000);
  }

  function handlePrintSample() {
    window.print();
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

  function renderCustomBlock(blk) {
    const isSelected = selectedTarget.kind === "custom" && selectedTarget.id === blk.id;
    const alignClass =
      blk.align === "center"
        ? "text-center"
        : blk.align === "right"
        ? "text-right"
        : "text-left";

    return (
      <div
        key={blk.id}
        onPointerDown={(e) => startPointerDrag(e, "custom", blk.id)}
        style={{
          ...getPositionStyle(blk),
          fontSize: `${blk.fontSizeMm || 3.1}mm`,
          borderColor: blk.showBorder ? "#64748b" : undefined,
        }}
        className={`group cursor-move rounded-lg px-2.5 py-1 transition bg-white print:cursor-default ${alignClass} ${
          blk.showBorder ? "border" : ""
        } ${
          isSelected
            ? "ring-2 ring-teal-600 print:ring-0"
            : "hover:ring-1 hover:ring-teal-500/60 print:ring-0"
        }`}
      >
        <span
          style={{ color: inks.text }}
          className={`whitespace-pre-wrap ${blk.bold ? "font-bold" : "font-semibold"}`}
        >
          {blk.text}
        </span>
      </div>
    );
  }

  function renderCanvasSection(sectionKey) {
    const pos = config.sectionPositions?.[sectionKey] || { xMm: 0, yMm: 0, widthPct: 100 };
    const isSelected = selectedTarget.kind === "section" && selectedTarget.id === sectionKey;
    const selectionRing = isSelected
      ? "ring-2 ring-teal-600 print:ring-0"
      : "hover:ring-1 hover:ring-teal-500/60 print:ring-0";

    switch (sectionKey) {
      case "letterhead": {
        const hiddenHeader = !config.toggles.showHeader;
        return (
          <div
            key="letterhead"
            onPointerDown={(e) => startPointerDrag(e, "section", "letterhead")}
            style={{
              ...getPositionStyle(pos),
              paddingBottom: `${config.layout.headerPaddingBottomMm}mm`,
            }}
            className={`group cursor-move rounded p-1 transition print:p-0 print:cursor-default bg-white/80 print:bg-white ${selectionRing} ${
              hiddenHeader
                ? "border border-dashed border-slate-300 print:border-transparent"
                : ""
            }`}
          >
            {hiddenHeader && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none print:hidden">
                <span className="rounded bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-400 border border-dashed border-slate-300">
                  Header Hidden — Space Reserved for Pre-Printed Letterhead
                </span>
              </div>
            )}
            <div
              style={{
                visibility: hiddenHeader ? "hidden" : "visible",
                borderColor: config.toggles.showLetterheadBorder ? "#475569" : "transparent",
              }}
              className={`flex items-start justify-between ${
                config.toggles.showLetterheadBorder ? "border-b pb-2" : ""
              }`}
            >
              <div>
                {config.toggles.showLabName && (
                  <h1
                    style={{ fontSize: `${config.layout.headerFontSizeMm}mm`, color: inks.text }}
                    className="font-bold uppercase tracking-tight leading-tight"
                  >
                    {config.facility.name}
                  </h1>
                )}
                {config.toggles.showLabTagline && (
                  <p
                    style={{ color: inks.accent }}
                    className="text-[2.5mm] font-semibold tracking-widest uppercase mt-0.5"
                  >
                    {config.facility.tagline}
                  </p>
                )}
                {config.toggles.showLabContact && (
                  <p style={{ color: inks.text }} className="text-[2.7mm] font-medium mt-0.5 opacity-85">
                    {config.facility.address} · Tel: {config.facility.phone}
                  </p>
                )}
              </div>
              {config.toggles.showReportTitleBadge && (
                <div className="text-right">
                  <span
                    style={{ borderColor: inks.accent, color: inks.accent }}
                    className="inline-block rounded-lg border bg-white px-2.5 py-0.5 text-[2.6mm] font-semibold uppercase tracking-wider"
                  >
                    {config.facility.reportTitle}
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      }

      case "demographics": {
        const hiddenBox = !config.toggles.showDemographicsBox;
        const demoCols = Math.max(1, Math.min(6, Number(config.layout.demographicsColumns || 2)));
        const demoRows = Math.max(0, Math.min(10, Number(config.layout.demographicsRows || 0)));
        return (
          <div
            key="demographics"
            onPointerDown={(e) => startPointerDrag(e, "section", "demographics")}
            style={{
              ...getPositionStyle(pos),
              padding: `${config.layout.demographicsPaddingMm}mm`,
              borderColor: config.toggles.showDemographicsBorder ? "#cbd5e1" : "transparent",
            }}
            className={`group cursor-move my-1.5 rounded-lg bg-white/90 print:bg-white transition print:cursor-default ${
              config.toggles.showDemographicsBorder ? "border" : ""
            } ${selectionRing}`}
          >
            <div
              style={{
                visibility: hiddenBox ? "hidden" : "visible",
                display: "grid",
                gridTemplateColumns: `repeat(${demoCols}, minmax(0, 1fr))`,
                gridTemplateRows: demoRows > 0 ? `repeat(${demoRows}, minmax(0, auto))` : undefined,
              }}
              className="gap-y-1.5 gap-x-4 text-[2.85mm]"
            >
              <div>
                <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                  Patient Name:
                </span>
                <strong style={{ color: inks.text }} className="font-semibold block truncate">
                  Mr. Rajesh Sharma
                </strong>
              </div>
              {config.toggles.showPatientId && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Patient ID:
                  </span>
                  <strong style={{ color: inks.accent }} className="font-mono font-semibold block">
                    P1
                  </strong>
                </div>
              )}
              <div>
                <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                  Age / Gender:
                </span>
                <strong style={{ color: inks.text }} className="font-semibold block">
                  45 Y / Male
                </strong>
              </div>
              {config.toggles.showReceiptNo && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Receipt No:
                  </span>
                  <strong style={{ color: inks.text }} className="font-mono font-semibold block">
                    R1
                  </strong>
                </div>
              )}
              {config.toggles.showReferredBy && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Referred By:
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block truncate">
                    Dr. A. K. Verma, MD
                  </span>
                </div>
              )}
              {config.toggles.showSampleDate && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Sample Collected:
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block">
                    18 Nov 2026, 09:30 am
                  </span>
                </div>
              )}
              {config.toggles.showReportDate && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Report Generated:
                  </span>
                  <span style={{ color: inks.text }} className="font-medium block">
                    18 Nov 2026, 11:45 am
                  </span>
                </div>
              )}
              {config.toggles.showVerifiedStatus && (
                <div>
                  <span style={{ color: "#475569" }} className="font-semibold block text-[2.2mm] uppercase tracking-wider">
                    Status:
                  </span>
                  <span
                    style={{ color: inks.verified }}
                    className="inline-flex items-center gap-1 font-semibold text-[2.75mm]"
                  >
                    <CheckCircle2 size={11} strokeWidth={2.2} />
                    <span>Verified</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      }

      case "investigations":
        return (
          <div
            key="investigations"
            onPointerDown={(e) => startPointerDrag(e, "section", "investigations")}
            style={getPositionStyle(pos)}
            className={`group cursor-move my-1 rounded-lg p-1 print:p-0 bg-white/80 print:bg-white transition print:cursor-default ${selectionRing}`}
          >
            <table
              style={{ fontSize: `${config.layout.baseFontSizeMm}mm`, color: inks.text }}
              className="w-full text-left border-collapse bg-transparent"
            >
              <thead>
                <tr
                  style={{ borderColor: "#64748b" }}
                  className="border-y bg-transparent font-semibold uppercase tracking-wider text-[2.5mm]"
                >
                  <th className="py-1.5 px-1.5 w-[42%]">Investigation / Parameter</th>
                  <th className="py-1.5 px-1.5 text-right w-[18%]">Observed Value</th>
                  {config.toggles.showFlag && (
                    <th className="py-1.5 px-1.5 text-center w-[10%]">Flag</th>
                  )}
                  {config.toggles.showUnit && (
                    <th className="py-1.5 px-1.5 text-center w-[12%]">Units</th>
                  )}
                  {config.toggles.showRefInterval && (
                    <th className="py-1.5 px-1.5 text-left w-[18%]">Reference Interval</th>
                  )}
                </tr>
              </thead>
              <tbody>
                <tr
                  style={{ borderColor: "#94a3b8" }}
                  className="bg-transparent border-b"
                >
                  <td
                    colSpan={5}
                    style={{ color: inks.accent }}
                    className="py-1.5 px-1.5 font-bold uppercase tracking-wider text-[2.6mm]"
                  >
                    <div className="flex items-center justify-between">
                      <span>COMPLETE BLOOD COUNT (CBC)</span>
                      {config.toggles.showDepartmentBadge && (
                        <span style={{ color: "#475569" }} className="font-mono font-semibold text-[2.3mm]">
                          HAEMATOLOGY
                        </span>
                      )}
                    </div>
                  </td>
                </tr>

                {SAMPLE_TEST_ITEMS.map((item, idx) => {
                  const cellPadStyle = {
                    paddingTop: `${config.layout.tableRowPaddingMm}mm`,
                    paddingBottom: `${config.layout.tableRowPaddingMm}mm`,
                  };

                  if (item.isHeading) {
                    return (
                      <tr
                        key={idx}
                        style={{ borderColor: config.toggles.showTableBorders ? "#cbd5e1" : "transparent" }}
                        className={config.toggles.showTableBorders ? "border-b" : ""}
                      >
                        <td
                          colSpan={5}
                          style={{ ...cellPadStyle, color: inks.text }}
                          className="px-1.5 pl-2 font-bold uppercase tracking-wider text-[2.45mm]"
                        >
                          {item.name}
                        </td>
                      </tr>
                    );
                  }

                  const isHigh = item.flag === "HIGH";
                  const isLow = item.flag === "LOW";
                  const valColor = isHigh ? inks.high : isLow ? inks.low : inks.text;
                  return (
                    <tr
                      key={idx}
                      style={{ borderColor: config.toggles.showTableBorders ? "#e2e8f0" : "transparent" }}
                      className={config.toggles.showTableBorders ? "border-b" : ""}
                    >
                      <td style={cellPadStyle} className="px-1.5 font-medium pl-2.5">
                        <span>{item.name}</span>
                        {config.toggles.showMethod && (
                          <span className="text-[2.3mm] font-normal italic ml-1 opacity-75">
                            (Automated Impedance)
                          </span>
                        )}
                      </td>
                      <td
                        style={{ ...cellPadStyle, color: valColor }}
                        className="px-1.5 text-right font-mono font-bold"
                      >
                        {item.value}
                      </td>
                      {config.toggles.showFlag && (
                        <td
                          style={{ ...cellPadStyle, color: valColor }}
                          className="px-1.5 text-center font-semibold text-[2.45mm]"
                        >
                          {isHigh ? "HIGH ↑" : isLow ? "LOW ↓" : "Normal"}
                        </td>
                      )}
                      {config.toggles.showUnit && (
                        <td
                          style={cellPadStyle}
                          className="px-1.5 text-center font-mono font-medium text-[2.55mm]"
                        >
                          {item.unit}
                        </td>
                      )}
                      {config.toggles.showRefInterval && (
                        <td
                          style={cellPadStyle}
                          className="px-1.5 font-mono font-medium text-[2.55mm]"
                        >
                          {resolveGenderReferenceRange(item.range, "Male")}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );

      case "remarks":
        if (!config.toggles.showDoctorRemarks) return null;
        return (
          <div
            key="remarks"
            onPointerDown={(e) => startPointerDrag(e, "section", "remarks")}
            style={{
              ...getPositionStyle(pos),
              marginTop: `${config.layout.remarksMarginTopMm}mm`,
              borderColor: "#cbd5e1",
            }}
            className={`group cursor-move rounded-lg border p-2.5 text-xs bg-white/80 print:bg-white transition print:cursor-default ${selectionRing}`}
          >
            <span
              style={{ color: inks.accent }}
              className="font-semibold uppercase tracking-wider text-[2.4mm] block mb-0.5"
            >
              Pathologist Interpretation & Remarks:
            </span>
            <p style={{ color: inks.text }} className="font-medium text-[2.85mm] leading-snug">
              Mild leukocytosis noted with borderline microcytosis. Correlate clinically.
            </p>
          </div>
        );

      case "signatures": {
        const hiddenFooter = !config.toggles.showFooter;
        return (
          <div
            key="signatures"
            onPointerDown={(e) => startPointerDrag(e, "section", "signatures")}
            style={{
              ...getPositionStyle(pos),
              marginTop: `${config.layout.signaturesMarginTopMm}mm`,
              borderColor: hiddenFooter ? undefined : "#94a3b8",
            }}
            className={`group relative cursor-move pt-2 transition rounded-lg p-1 print:px-0 print:cursor-default bg-white/80 print:bg-white ${
              hiddenFooter
                ? "border border-dashed border-slate-300 print:border-transparent"
                : "border-t"
            } ${selectionRing}`}
          >
            {hiddenFooter && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none print:hidden">
                <span className="rounded-md bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-400 border border-dashed border-slate-300">
                  Footer Hidden — Bottom Space Reserved
                </span>
              </div>
            )}
            <div
              style={{ visibility: hiddenFooter ? "hidden" : "visible", color: inks.text }}
              className="flex items-end justify-between"
            >
              <div>
                {config.toggles.showEndOfReportText && (
                  <>
                    <p className="font-semibold text-[2.5mm] uppercase tracking-wider">
                      *** End of Clinical Diagnostic Report ***
                    </p>
                    <p className="text-[2.35mm] font-medium mt-0.5 opacity-80">
                      Verified electronically.
                    </p>
                  </>
                )}
              </div>

              <div className="flex items-end gap-6 text-center">
                {config.toggles.showDualSignatures && (
                  <div className="w-40 space-y-0.5">
                    <div style={{ borderColor: "#64748b" }} className="border-b h-5" />
                    <p className="font-semibold text-[2.5mm] uppercase">
                      {config.facility.technologistTitle}
                    </p>
                    <p className="text-[2.2mm] font-medium opacity-80">Lab Technician</p>
                  </div>
                )}

                {config.toggles.showPathologistSignature && (
                  <div className="w-48 space-y-0.5">
                    <div style={{ borderColor: "#64748b" }} className="border-b h-5" />
                    <p className="font-semibold text-[2.5mm] uppercase">
                      {config.facility.pathologistTitle}
                    </p>
                    <p className="text-[2.2mm] font-medium opacity-80">
                      {config.facility.pathologistSubtitle}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      default:
        return null;
    }
  }

  const selectedSectionPos =
    selectedTarget.kind === "section"
      ? config.sectionPositions?.[selectedTarget.id] || { xMm: 0, yMm: 0, widthPct: 100 }
      : null;
  const selectedCustomBlock =
    selectedTarget.kind === "custom"
      ? (config.customBlocks || []).find((b) => b.id === selectedTarget.id)
      : null;

  const headerBlocks = (config.customBlocks || []).filter((b) => b.placement === "header");
  const bodyBlocks = (config.customBlocks || []).filter((b) => b.placement === "body");
  const footerBlocks = (config.customBlocks || []).filter((b) => b.placement === "footer");

  return (
    <div className="w-full space-y-4 print:space-y-0">
      {/* Top Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs print:hidden">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sliders size={18} className="text-teal-600" />
            <span>A4 Report Canvas Designer</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            White-paper dark ink printing, Header/Footer presets (space-preserving when hidden), free X/Y positioning, and per-item toggles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveSuccess && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
              <CheckCircle2 size={14} />
              <span>{saveSuccess}</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <RotateCcw size={14} />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700 transition cursor-pointer"
          >
            <Save size={14} />
            <span>Save Settings</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSample}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-black transition cursor-pointer"
          >
            <Printer size={14} />
            <span>Test Print</span>
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start print:block">
        {/* Controls Sidebar */}
        <div className="lg:col-span-4 space-y-4 print:hidden">
          {/* 0. Easiest Report Structure & Patient Box Grid */}
          <div className="rounded-2xl border-2 border-teal-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-teal-900 flex items-center gap-1.5">
                <Layers size={14} className="text-teal-600" />
                <span>Report Structure (Quick Order &amp; Grid)</span>
              </h3>
              <button
                type="button"
                onClick={() => toggleFlag("showPreviewGrid")}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer ${
                  config.toggles.showPreviewGrid !== false
                    ? "border-teal-600 bg-teal-50 text-teal-900"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
                title="Toggle light background alignment grid on the preview"
              >
                <Grid3X3 size={11} />
                <span>{config.toggles.showPreviewGrid !== false ? "Grid On" : "Grid Off"}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {config.sectionOrder.map((secKey, idx) => {
                const isSelected = selectedTarget.kind === "section" && selectedTarget.id === secKey;
                const toggleKeyMap = {
                  letterhead: "showHeader",
                  demographics: "showDemographicsBox",
                  remarks: "showDoctorRemarks",
                  signatures: "showFooter",
                };
                const visKey = toggleKeyMap[secKey];
                const isVisible = visKey ? config.toggles[visKey] !== false : true;

                return (
                  <div
                    key={secKey}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition ${
                      isSelected
                        ? "border-teal-600 bg-teal-50/70"
                        : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTarget({ kind: "section", id: secKey })}
                      className="flex-1 text-left font-bold text-slate-800 truncate cursor-pointer"
                    >
                      {idx + 1}. {SECTION_LABELS[secKey] || secKey}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {visKey && (
                        <button
                          type="button"
                          onClick={() => toggleFlag(visKey)}
                          title={isVisible ? "Hide section" : "Show section"}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                            isVisible
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-slate-300 bg-white text-slate-400"
                          }`}
                        >
                          {isVisible ? <Eye size={11} /> : <EyeOff size={11} />}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSectionInOrder(secKey, -1)}
                        className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        title="Move up"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === config.sectionOrder.length - 1}
                        onClick={() => moveSectionInOrder(secKey, 1)}
                        className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        title="Move down"
                      >
                        <ArrowDown size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Patient Details Box Columns & Rows (Default 2 columns) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                  Patient Details Grid Layout
                </span>
                <span className="text-[10px] font-mono font-bold text-teal-800 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5">
                  {config.layout.demographicsColumns || 2} Cols ×{" "}
                  {(config.layout.demographicsRows || 0) > 0
                    ? `${config.layout.demographicsRows} Rows`
                    : "Auto Rows"}
                </span>
              </div>

              <NumField
                label="Columns (Default 2)"
                value={config.layout.demographicsColumns ?? 2}
                onChange={(v) =>
                  updateConfig("layout", "demographicsColumns", Math.max(1, Math.min(6, Math.round(v) || 2)))
                }
                unit="cols"
                step={1}
                min={1}
                max={6}
              />
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateConfig("layout", "demographicsColumns", c)}
                    className={`flex-1 rounded-md border py-1 text-[10.5px] font-bold cursor-pointer ${
                      (config.layout.demographicsColumns ?? 2) === c
                        ? "border-teal-600 bg-teal-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {c} {c === 2 ? "Cols (Default)" : c === 1 ? "Col" : "Cols"}
                  </button>
                ))}
              </div>

              <NumField
                label="Rows (0 = Auto)"
                value={config.layout.demographicsRows ?? 0}
                onChange={(v) =>
                  updateConfig("layout", "demographicsRows", Math.max(0, Math.min(10, Math.round(v) || 0)))
                }
                unit="rows"
                step={1}
                min={0}
                max={10}
              />
              <div className="flex items-center gap-1">
                {[0, 2, 3, 4, 5].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => updateConfig("layout", "demographicsRows", r)}
                    className={`flex-1 rounded-md border py-1 text-[10.5px] font-bold cursor-pointer ${
                      (config.layout.demographicsRows ?? 0) === r
                        ? "border-teal-600 bg-teal-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {r === 0 ? "Auto" : `${r}R`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 1. Header & Footer Presets / Templates */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Bookmark size={13} className="text-teal-700" />
              <span>Header & Footer Templates</span>
            </h3>

            <div className="grid grid-cols-1 gap-1.5">
              {REPORT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                    config.activePresetId === preset.id
                      ? "border-teal-600 bg-teal-50/70"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{preset.name}</div>
                  <div className="text-[10.5px] text-slate-500">{preset.description}</div>
                </button>
              ))}

              {customPresets.map((preset) => (
                <div
                  key={preset.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                    config.activePresetId === preset.id
                      ? "border-teal-600 bg-teal-50/70"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold text-slate-900">{preset.name}</div>
                    <div className="text-[10px] text-teal-700 font-semibold">Saved Custom Preset</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomPreset(preset.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Delete preset"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Save current as preset..."
                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={handleSaveNewPreset}
                disabled={!newPresetName.trim()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-black disabled:opacity-40 cursor-pointer"
              >
                Save Preset
              </button>
            </div>
          </div>

          {/* 2. Print Ink Colors (Pure White Paper) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Palette size={13} className="text-teal-700" />
              <span>Print Ink Colors (White Paper)</span>
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateConfig("colors", "mode", "color")}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                  config.colors?.mode !== "mono"
                    ? "border-teal-600 bg-teal-50 text-teal-950"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Dark Color Ink
              </button>
              <button
                type="button"
                onClick={() => updateConfig("colors", "mode", "mono")}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                  config.colors?.mode === "mono"
                    ? "border-black bg-slate-100 text-black"
                    : "border-slate-200 text-slate-600"
                }`}
              >
                Pure B&W Only
              </button>
            </div>

            {config.colors?.mode !== "mono" && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Accent / Heading Ink:</span>
                  <input
                    type="color"
                    value={config.colors?.accentInk || "#0f766e"}
                    onChange={(e) => updateConfig("colors", "accentInk", e.target.value)}
                    className="h-6 w-10 rounded border border-slate-300 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ACCENT_INK_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => updateConfig("colors", "accentInk", sw.hex)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer ${
                        config.colors?.accentInk === sw.hex
                          ? "border-slate-900 bg-slate-100"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span>{sw.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Free Placement & Custom Header/Footer Blocks */}
          <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-teal-900 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Move size={13} />
              <span>Free Placement & Extra Blocks</span>
            </h3>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => addCustomBlock("header")}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-teal-600 bg-teal-50 px-2 py-1.5 text-[11px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
              >
                <Plus size={12} />
                <span>Header</span>
              </button>
              <button
                type="button"
                onClick={() => addCustomBlock("footer")}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-teal-600 bg-teal-50 px-2 py-1.5 text-[11px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
              >
                <Plus size={12} />
                <span>Footer</span>
              </button>
              <button
                type="button"
                onClick={() => addCustomBlock("body")}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <Plus size={12} />
                <span>Note</span>
              </button>
            </div>

            {selectedSectionPos && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase text-slate-900">
                    {SECTION_LABELS[selectedTarget.id] || selectedTarget.id}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveSectionInOrder(selectedTarget.id, -1)}
                      title="Move up"
                      className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSectionInOrder(selectedTarget.id, 1)}
                      title="Move down"
                      className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSectionPosition(selectedTarget.id, "xMm", 0);
                        updateSectionPosition(selectedTarget.id, "yMm", 0);
                        updateSectionPosition(selectedTarget.id, "widthPct", 100);
                      }}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <NumField
                  label="Horizontal (Left - / Right +)"
                  value={selectedSectionPos.xMm}
                  onChange={(v) => updateSectionPosition(selectedTarget.id, "xMm", v)}
                  unit="mm"
                  step={0.5}
                  min={-80}
                  max={80}
                />
                <NumField
                  label="Vertical (Up - / Down +)"
                  value={selectedSectionPos.yMm}
                  onChange={(v) => updateSectionPosition(selectedTarget.id, "yMm", v)}
                  unit="mm"
                  step={0.5}
                  min={-80}
                  max={80}
                />
                <NumField
                  label="Block Width"
                  value={selectedSectionPos.widthPct}
                  onChange={(v) =>
                    updateSectionPosition(selectedTarget.id, "widthPct", Math.max(20, Math.min(100, v)))
                  }
                  unit="%"
                  step={5}
                  min={20}
                  max={100}
                />
              </div>
            )}

            {selectedCustomBlock && (
              <div className="rounded-xl bg-teal-50/50 border border-teal-300 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase text-teal-950">
                    Custom {selectedCustomBlock.placement} Block
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCustomBlock(selectedCustomBlock.id)}
                    className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 hover:bg-rose-200 cursor-pointer"
                  >
                    <Trash2 size={11} />
                    <span>Delete</span>
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={selectedCustomBlock.text}
                  onChange={(e) => updateCustomBlock(selectedCustomBlock.id, "text", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-teal-600"
                />

                <div className="flex items-center justify-between gap-2">
                  <select
                    value={selectedCustomBlock.placement}
                    onChange={(e) =>
                      updateCustomBlock(selectedCustomBlock.id, "placement", e.target.value)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800"
                  >
                    <option value="header">Top (Header)</option>
                    <option value="body">Body (After Table)</option>
                    <option value="footer">Bottom (Footer)</option>
                  </select>

                  <div className="flex items-center gap-1">
                    {["left", "center", "right"].map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => updateCustomBlock(selectedCustomBlock.id, "align", a)}
                        className={`rounded p-1 border cursor-pointer ${
                          selectedCustomBlock.align === a
                            ? "bg-teal-600 text-white border-teal-700"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        {a === "left" ? (
                          <AlignLeft size={12} />
                        ) : a === "center" ? (
                          <AlignCenter size={12} />
                        ) : (
                          <AlignRight size={12} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-4 text-[11px] font-bold text-slate-800">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedCustomBlock.bold)}
                      onChange={(e) =>
                        updateCustomBlock(selectedCustomBlock.id, "bold", e.target.checked)
                      }
                      className="accent-teal-600"
                    />
                    <span>Bold</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedCustomBlock.showBorder)}
                      onChange={(e) =>
                        updateCustomBlock(selectedCustomBlock.id, "showBorder", e.target.checked)
                      }
                      className="accent-teal-600"
                    />
                    <span>Border Box</span>
                  </label>
                </div>

                <NumField
                  label="Font Size"
                  value={selectedCustomBlock.fontSizeMm}
                  onChange={(v) => updateCustomBlock(selectedCustomBlock.id, "fontSizeMm", Math.max(1.5, v))}
                  unit="mm"
                  step={0.1}
                  min={1.5}
                  max={15}
                />
                <NumField
                  label="Horizontal (X)"
                  value={selectedCustomBlock.xMm}
                  onChange={(v) => updateCustomBlock(selectedCustomBlock.id, "xMm", v)}
                  unit="mm"
                  step={0.5}
                  min={-80}
                  max={80}
                />
                <NumField
                  label="Vertical (Y)"
                  value={selectedCustomBlock.yMm}
                  onChange={(v) => updateCustomBlock(selectedCustomBlock.id, "yMm", v)}
                  unit="mm"
                  step={0.5}
                  min={-80}
                  max={80}
                />
                <NumField
                  label="Block Width"
                  value={selectedCustomBlock.widthPct}
                  onChange={(v) =>
                    updateCustomBlock(selectedCustomBlock.id, "widthPct", Math.max(20, Math.min(100, v)))
                  }
                  unit="%"
                  step={5}
                  min={20}
                  max={100}
                />
              </div>
            )}
          </div>

          {/* 4. Separate Selection Buttons for Every Section & Item */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2">
              Individual Element Selection
            </h3>

            <div className="space-y-2">
              <div className="text-[10.5px] font-black uppercase text-slate-500">
                Header (Preserves Space When Off)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ToggleButton
                  label="Show Header"
                  active={config.toggles.showHeader}
                  onClick={() => toggleFlag("showHeader")}
                />
                <ToggleButton
                  label="Header Divider"
                  active={config.toggles.showLetterheadBorder}
                  onClick={() => toggleFlag("showLetterheadBorder")}
                />
                <ToggleButton
                  label="Lab Name"
                  active={config.toggles.showLabName}
                  onClick={() => toggleFlag("showLabName")}
                />
                <ToggleButton
                  label="Lab Tagline"
                  active={config.toggles.showLabTagline}
                  onClick={() => toggleFlag("showLabTagline")}
                />
                <ToggleButton
                  label="Address & Tel"
                  active={config.toggles.showLabContact}
                  onClick={() => toggleFlag("showLabContact")}
                />
                <ToggleButton
                  label="Report Badge"
                  active={config.toggles.showReportTitleBadge}
                  onClick={() => toggleFlag("showReportTitleBadge")}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-2">
              <div className="text-[10.5px] font-black uppercase text-slate-500">
                Patient Details Box
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ToggleButton
                  label="Patient Box"
                  active={config.toggles.showDemographicsBox}
                  onClick={() => toggleFlag("showDemographicsBox")}
                />
                <ToggleButton
                  label="Box Border"
                  active={config.toggles.showDemographicsBorder}
                  onClick={() => toggleFlag("showDemographicsBorder")}
                />
                <ToggleButton
                  label="Patient ID"
                  active={config.toggles.showPatientId}
                  onClick={() => toggleFlag("showPatientId")}
                />
                <ToggleButton
                  label="Receipt No"
                  active={config.toggles.showReceiptNo}
                  onClick={() => toggleFlag("showReceiptNo")}
                />
                <ToggleButton
                  label="Referred By"
                  active={config.toggles.showReferredBy}
                  onClick={() => toggleFlag("showReferredBy")}
                />
                <ToggleButton
                  label="Sample Date"
                  active={config.toggles.showSampleDate}
                  onClick={() => toggleFlag("showSampleDate")}
                />
                <ToggleButton
                  label="Report Date"
                  active={config.toggles.showReportDate}
                  onClick={() => toggleFlag("showReportDate")}
                />
                <ToggleButton
                  label="Verified Badge"
                  active={config.toggles.showVerifiedStatus}
                  onClick={() => toggleFlag("showVerifiedStatus")}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-2">
              <div className="text-[10.5px] font-black uppercase text-slate-500">
                Table & Parameters
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ToggleButton
                  label="Row Borders"
                  active={config.toggles.showTableBorders}
                  onClick={() => toggleFlag("showTableBorders")}
                />
                <ToggleButton
                  label="Test Code"
                  active={config.toggles.showDepartmentBadge}
                  onClick={() => toggleFlag("showDepartmentBadge")}
                />
                <ToggleButton
                  label="Flag Column"
                  active={config.toggles.showFlag}
                  onClick={() => toggleFlag("showFlag")}
                />
                <ToggleButton
                  label="Units Column"
                  active={config.toggles.showUnit}
                  onClick={() => toggleFlag("showUnit")}
                />
                <ToggleButton
                  label="Ref Range"
                  active={config.toggles.showRefInterval}
                  onClick={() => toggleFlag("showRefInterval")}
                />
                <ToggleButton
                  label="Test Method"
                  active={config.toggles.showMethod}
                  onClick={() => toggleFlag("showMethod")}
                />
                <ToggleButton
                  label="CBC Graphs"
                  active={config.toggles.showCbcGraphs !== false}
                  onClick={() => toggleFlag("showCbcGraphs")}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-2">
              <div className="text-[10.5px] font-black uppercase text-slate-500">
                Remarks & Footer (Preserves Space When Off)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <ToggleButton
                  label="Doctor Remarks"
                  active={config.toggles.showDoctorRemarks}
                  onClick={() => toggleFlag("showDoctorRemarks")}
                />
                <ToggleButton
                  label="Show Footer"
                  active={config.toggles.showFooter}
                  onClick={() => toggleFlag("showFooter")}
                />
                <ToggleButton
                  label="End Note Text"
                  active={config.toggles.showEndOfReportText}
                  onClick={() => toggleFlag("showEndOfReportText")}
                />
                <ToggleButton
                  label="Tech Signature"
                  active={config.toggles.showDualSignatures}
                  onClick={() => toggleFlag("showDualSignatures")}
                />
                <ToggleButton
                  label="Pathologist Sign"
                  active={config.toggles.showPathologistSignature}
                  onClick={() => toggleFlag("showPathologistSignature")}
                />
                <ToggleButton
                  label="Due Balance Gate"
                  active={config.toggles.warnOnDueReportRelease !== false}
                  onClick={() => toggleFlag("warnOnDueReportRelease")}
                />
              </div>
            </div>
          </div>

          {/* 5. Physical Margins (Numeric mm) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2">
              Page Margins (A4 · mm)
            </h3>
            <NumField
              label="Top Margin"
              value={config.page.marginTopMm}
              onChange={(v) => updateConfig("page", "marginTopMm", Math.max(0, v))}
              min={0}
              max={60}
            />
            <NumField
              label="Bottom Margin"
              value={config.page.marginBottomMm}
              onChange={(v) => updateConfig("page", "marginBottomMm", Math.max(0, v))}
              min={0}
              max={60}
            />
            <NumField
              label="Left Margin"
              value={config.page.marginLeftMm}
              onChange={(v) => updateConfig("page", "marginLeftMm", Math.max(0, v))}
              min={0}
              max={50}
            />
            <NumField
              label="Right Margin"
              value={config.page.marginRightMm}
              onChange={(v) => updateConfig("page", "marginRightMm", Math.max(0, v))}
              min={0}
              max={50}
            />
          </div>

          {/* 6. Font Size & Row Spacing (Numeric mm) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2">
              Font Size & Row Spacing (mm)
            </h3>
            <NumField
              label="Table Font Size"
              value={config.layout.baseFontSizeMm}
              onChange={(v) => updateConfig("layout", "baseFontSizeMm", Math.max(2, v))}
              step={0.1}
              min={2}
              max={8}
            />
            <NumField
              label="Lab Heading Font"
              value={config.layout.headerFontSizeMm}
              onChange={(v) => updateConfig("layout", "headerFontSizeMm", Math.max(3, v))}
              step={0.2}
              min={3}
              max={15}
            />
            <NumField
              label="Table Row Padding"
              value={config.layout.tableRowPaddingMm}
              onChange={(v) => updateConfig("layout", "tableRowPaddingMm", Math.max(0, v))}
              step={0.2}
              min={0}
              max={10}
            />
            <NumField
              label="Header Bottom Gap"
              value={config.layout.headerPaddingBottomMm}
              onChange={(v) => updateConfig("layout", "headerPaddingBottomMm", Math.max(0, v))}
              step={0.5}
              min={0}
              max={30}
            />
            <NumField
              label="Patient Box Padding"
              value={config.layout.demographicsPaddingMm}
              onChange={(v) => updateConfig("layout", "demographicsPaddingMm", Math.max(0, v))}
              step={0.5}
              min={0}
              max={15}
            />
            <NumField
              label="Remarks Top Gap"
              value={config.layout.remarksMarginTopMm}
              onChange={(v) => updateConfig("layout", "remarksMarginTopMm", Math.max(0, v))}
              step={0.5}
              min={0}
              max={30}
            />
            <NumField
              label="Footer Top Gap"
              value={config.layout.signaturesMarginTopMm}
              onChange={(v) => updateConfig("layout", "signaturesMarginTopMm", Math.max(0, v))}
              step={0.5}
              min={0}
              max={40}
            />
          </div>

          {/* 7. Letterhead & Signatures Text */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-2">
              Letterhead & Signatures Text
            </h3>
            <div className="space-y-2 text-xs">
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Lab Name</label>
                <input
                  type="text"
                  value={config.facility.name}
                  onChange={(e) => updateConfig("facility", "name", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Tagline & Report Title</label>
                <input
                  type="text"
                  value={config.facility.tagline}
                  onChange={(e) => updateConfig("facility", "tagline", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-600 mb-1.5"
                />
                <input
                  type="text"
                  value={config.facility.reportTitle}
                  onChange={(e) => updateConfig("facility", "reportTitle", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Address & Phone</label>
                <input
                  type="text"
                  value={config.facility.address}
                  onChange={(e) => updateConfig("facility", "address", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-600 mb-1.5"
                />
                <input
                  type="text"
                  value={config.facility.phone}
                  onChange={(e) => updateConfig("facility", "phone", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Tech Title</label>
                  <input
                    type="text"
                    value={config.facility.technologistTitle}
                    onChange={(e) => updateConfig("facility", "technologistTitle", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Pathologist</label>
                  <input
                    type="text"
                    value={config.facility.pathologistTitle}
                    onChange={(e) => updateConfig("facility", "pathologistTitle", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-teal-600"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Unrestricted Flexible A4 Canvas */}
        <div className="lg:col-span-8 flex flex-col items-center print:block print:w-full">
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-2 pb-2 print:hidden">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <Maximize2 size={13} className="text-teal-600" />
              <span>A4 Flexible Canvas (Click & drag any block left, right, up, or down)</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFlag("showPreviewGrid")}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-bold cursor-pointer ${
                  config.toggles.showPreviewGrid !== false
                    ? "border-teal-500 bg-teal-50 text-teal-800"
                    : "border-slate-300 bg-white text-slate-600"
                }`}
              >
                <Grid3X3 size={11} />
                <span>{config.toggles.showPreviewGrid !== false ? "Grid: ON" : "Grid: OFF"}</span>
              </button>
              <span className="text-[11px] font-mono text-slate-500">
                {config.page.marginTopMm}mm top · {config.page.marginLeftMm}mm L · {config.page.marginRightMm}mm R
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto p-4 bg-slate-200/60 rounded-2xl border border-slate-300 flex justify-center shadow-inner print:block print:p-0 print:m-0 print:bg-white print:border-none print:shadow-none print:rounded-none print:overflow-visible">
            <div
              ref={canvasRef}
              id="diagnostic-report-sheet"
              style={{
                width: "210mm",
                minHeight: "297mm",
                boxSizing: "border-box",
                paddingTop: `${config.page.marginTopMm}mm`,
                paddingBottom: `${config.page.marginBottomMm}mm`,
                paddingLeft: `${config.page.marginLeftMm}mm`,
                paddingRight: `${config.page.marginRightMm}mm`,
                backgroundImage:
                  config.toggles.showPreviewGrid !== false
                    ? [
                        "linear-gradient(to right, rgba(20, 184, 166, 0.13) 1px, transparent 1px)",
                        "linear-gradient(to bottom, rgba(20, 184, 166, 0.13) 1px, transparent 1px)",
                        "linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px)",
                        "linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px)",
                      ].join(", ")
                    : undefined,
                backgroundSize:
                  config.toggles.showPreviewGrid !== false
                    ? "10mm 10mm, 10mm 10mm, 5mm 5mm, 5mm 5mm"
                    : undefined,
                backgroundPosition: "top left",
              }}
              className="bg-white text-black shadow-2xl relative select-none flex flex-col justify-between overflow-visible print:shadow-none print:border-none print:block"
            >
              <div className="space-y-1">
                {headerBlocks.map((blk) => renderCustomBlock(blk))}
                {config.sectionOrder.map((key) => renderCanvasSection(key))}
                {bodyBlocks.map((blk) => renderCustomBlock(blk))}
              </div>

              <div className="space-y-1">
                {footerBlocks.map((blk) => renderCustomBlock(blk))}
                <div className="text-center text-[7.5px] text-slate-500 tracking-widest uppercase border-t border-slate-200 pt-1 print:hidden">
                  Unrestricted A4 Flexible Print Canvas · Labora+ LIMS
                </div>
              </div>
            </div>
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

          #diagnostic-report-sheet {
            width: 100% !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background-image: none !important;
            overflow: visible !important;
          }

          table {
            page-break-inside: auto;
          }

          tr {
            page-break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}
