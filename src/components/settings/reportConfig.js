/**
 * ============================================================================
 * DIAGNOSTIC REPORT PRINT & CANVAS LAYOUT CONFIGURATION
 * ============================================================================
 * Controls physical A4 margins, mm-based typography & padding, flexible
 * free-position offsets (X/Y in mm), white-paper dark ink colors,
 * header/footer presets, and granular visibility toggles.
 */

export const REPORT_PRESETS = [
  {
    id: "standard_color",
    name: "Standard Lab (Dark Ink Color)",
    description: "Full letterhead & dual signatures on pure white paper",
    patch: {
      colors: {
        mode: "color",
        accentInk: "#0f766e",
        highInk: "#991b1b",
        lowInk: "#1e3a8a",
        textInk: "#000000",
      },
      toggles: {
        showHeader: true,
        showFooter: true,
        showLabName: true,
        showLabTagline: true,
        showLabContact: true,
        showReportTitleBadge: true,
        showLetterheadBorder: true,
        showDualSignatures: true,
        showPathologistSignature: true,
        showEndOfReportText: true,
      },
    },
  },
  {
    id: "preprinted_letterhead",
    name: "Pre-Printed Paper (Header & Footer Hidden)",
    description: "Hides Header & Footer while keeping exact top/bottom spacing",
    patch: {
      toggles: {
        showHeader: false,
        showFooter: false,
        showLetterheadBorder: false,
      },
    },
  },
  {
    id: "header_off_footer_on",
    name: "Header Blank + Digital Footer On",
    description: "Pre-printed top letterhead with software signatures at bottom",
    patch: {
      toggles: {
        showHeader: false,
        showFooter: true,
        showDualSignatures: true,
        showPathologistSignature: true,
        showEndOfReportText: true,
      },
    },
  },
  {
    id: "bw_laser",
    name: "Pure Black & White Laser",
    description: "100% pure black ink & crisp borders, zero color",
    patch: {
      colors: {
        mode: "mono",
        accentInk: "#000000",
        highInk: "#000000",
        lowInk: "#000000",
        textInk: "#000000",
      },
      toggles: {
        showHeader: true,
        showFooter: true,
      },
    },
  },
];

export const ACCENT_INK_SWATCHES = [
  { label: "Deep Teal", hex: "#0f766e" },
  { label: "Deep Navy", hex: "#1e3a8a" },
  { label: "Deep Crimson", hex: "#7f1d1d" },
  { label: "Forest Green", hex: "#064e3b" },
  { label: "Charcoal", hex: "#1e293b" },
  { label: "Pure Black", hex: "#000000" },
];

export const defaultReportConfig = {
  // Page Margins (in mm)
  page: {
    size: "A4",
    marginTopMm: 8,
    marginBottomMm: 8,
    marginLeftMm: 10,
    marginRightMm: 10,
    scalePercent: 100,
  },

  // White Paper + Bold Dark Ink Palette (No colored background highlighting)
  colors: {
    mode: "color", // "color" | "mono"
    accentInk: "#0f766e",
    highInk: "#991b1b",
    lowInk: "#1e3a8a",
    textInk: "#000000",
  },

  // Section Spacing & Typography (all values in mm)
  layout: {
    headerPaddingBottomMm: 2.5,
    demographicsPaddingMm: 2.5,
    tableRowPaddingMm: 1.2,
    remarksMarginTopMm: 2.5,
    signaturesMarginTopMm: 4,
    baseFontSizeMm: 3.3,
    headerFontSizeMm: 6.0,
    demographicsColumns: 2,
    demographicsRows: 0, // 0 = Auto rows based on visible fields
  },

  // Granular Visibility Toggles (Header & Footer preserve space when off)
  toggles: {
    // Header toggles
    showHeader: true,
    showLabName: true,
    showLabTagline: true,
    showLabContact: true,
    showReportTitleBadge: true,
    showLetterheadBorder: true,

    // Patient box toggles
    showDemographicsBox: true,
    showDemographicsBorder: true,
    showPatientId: true,
    showReceiptNo: true,
    showReferredBy: true,
    showSampleDate: true,
    showReportDate: true,
    showVerifiedStatus: true,

    // Table toggles
    showTableBorders: true,
    showDepartmentBadge: true,
    showFlag: true,
    showUnit: true,
    showRefInterval: true,
    showMethod: false,

    // Remarks & Footer toggles
    showDoctorRemarks: true,
    showFooter: true,
    showEndOfReportText: true,
    showDualSignatures: true,
    showPathologistSignature: true,
    compactTableSpacing: true,
    warnOnDueReportRelease: true,
    showPreviewGrid: true,
    showCbcGraphs: true,
  },

  // Reorderable Core Section Sequence
  sectionOrder: [
    "letterhead",
    "demographics",
    "investigations",
    "remarks",
    "signatures",
  ],

  // Flexible X/Y offset (mm) and width (%) per section for free placement
  sectionPositions: {
    letterhead: { xMm: 0, yMm: 0, widthPct: 100 },
    demographics: { xMm: 0, yMm: 0, widthPct: 100 },
    investigations: { xMm: 0, yMm: 0, widthPct: 100 },
    remarks: { xMm: 0, yMm: 0, widthPct: 100 },
    signatures: { xMm: 0, yMm: 0, widthPct: 100 },
  },

  // User-added Custom Headers, Footers & Notes
  customBlocks: [],

  // Active preset identifier (optional display)
  activePresetId: "standard_color",

  // Diagnostic Centre Letterhead & Signatures
  facility: {
    name: "Labora+ Pathology & Diagnostics",
    tagline: "CLINICAL PATHOLOGY & DIAGNOSTIC LABORATORY",
    address: "Medical Hub, 14 Healthcare Avenue",
    phone: "+91 98765 43210 / 080-2345678",
    email: "reports@laboraplus.com",
    reportTitle: "DIAGNOSTIC EXAMINATION REPORT",
    technologistTitle: "Medical Lab Technologist",
    pathologistTitle: "Dr. S. K. Mukherjee (MD Path)",
    pathologistSubtitle: "Consultant Pathologist & Lab Director",
  },
};

const STORAGE_KEY = "lims_report_layout_config";
const CUSTOM_PRESETS_KEY = "lims_report_custom_presets";

function pxToMm(px, fallbackMm) {
  const n = Number(px);
  return Number.isFinite(n) ? Number((n * 0.2646).toFixed(1)) : fallbackMm;
}

function ptToMm(pt, fallbackMm) {
  const n = Number(pt);
  return Number.isFinite(n) ? Number((n * 0.3528).toFixed(1)) : fallbackMm;
}

export function normalizeReportConfig(parsed) {
  if (!parsed || typeof parsed !== "object") return defaultReportConfig;
  const parsedLayout = parsed.layout || {};

  const layout = {
    headerPaddingBottomMm:
      parsedLayout.headerPaddingBottomMm ??
      pxToMm(parsedLayout.headerPaddingBottomPx, defaultReportConfig.layout.headerPaddingBottomMm),
    demographicsPaddingMm:
      parsedLayout.demographicsPaddingMm ??
      pxToMm(parsedLayout.demographicsPaddingPx, defaultReportConfig.layout.demographicsPaddingMm),
    tableRowPaddingMm:
      parsedLayout.tableRowPaddingMm ??
      pxToMm(parsedLayout.tableRowPaddingPx, defaultReportConfig.layout.tableRowPaddingMm),
    remarksMarginTopMm:
      parsedLayout.remarksMarginTopMm ??
      pxToMm(parsedLayout.remarksMarginTopPx, defaultReportConfig.layout.remarksMarginTopMm),
    signaturesMarginTopMm:
      parsedLayout.signaturesMarginTopMm ??
      pxToMm(parsedLayout.signaturesMarginTopPx, defaultReportConfig.layout.signaturesMarginTopMm),
    baseFontSizeMm:
      parsedLayout.baseFontSizeMm ??
      ptToMm(parsedLayout.baseFontSizePt, defaultReportConfig.layout.baseFontSizeMm),
    headerFontSizeMm:
      parsedLayout.headerFontSizeMm ??
      ptToMm(parsedLayout.headerFontSizePt, defaultReportConfig.layout.headerFontSizeMm),
    demographicsColumns: Math.max(
      1,
      Math.min(6, Number(parsedLayout.demographicsColumns) || defaultReportConfig.layout.demographicsColumns),
    ),
    demographicsRows: Math.max(
      0,
      Math.min(10, Number(parsedLayout.demographicsRows ?? defaultReportConfig.layout.demographicsRows) || 0),
    ),
  };

  const parsedPos = parsed.sectionPositions || {};
  const sectionPositions = {};
  for (const key of Object.keys(defaultReportConfig.sectionPositions)) {
    sectionPositions[key] = {
      ...defaultReportConfig.sectionPositions[key],
      ...(parsedPos[key] || {}),
    };
  }

  return {
    ...defaultReportConfig,
    ...parsed,
    page: { ...defaultReportConfig.page, ...(parsed.page || {}) },
    colors: { ...defaultReportConfig.colors, ...(parsed.colors || {}) },
    layout,
    toggles: { ...defaultReportConfig.toggles, ...(parsed.toggles || {}) },
    facility: { ...defaultReportConfig.facility, ...(parsed.facility || {}) },
    sectionOrder: Array.isArray(parsed.sectionOrder)
      ? parsed.sectionOrder
      : defaultReportConfig.sectionOrder,
    sectionPositions,
    customBlocks: Array.isArray(parsed.customBlocks) ? parsed.customBlocks : [],
  };
}

/**
 * Retrieve saved report layout configuration or fallback to defaults.
 */
export function getReportConfig() {
  if (typeof window === "undefined") return defaultReportConfig;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultReportConfig;
    return normalizeReportConfig(JSON.parse(raw));
  } catch (e) {
    console.warn("Failed to parse report layout config from storage:", e);
    return defaultReportConfig;
  }
}

export function saveReportConfig(config) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.error("Failed to save report layout config:", e);
  }
}

export function resetReportConfig() {
  if (typeof window === "undefined") return defaultReportConfig;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    console.error("Failed to reset report layout config:", e);
  }
  return defaultReportConfig;
}

export function getCustomReportPresets() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomReportPresets(presets) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
  } catch (e) {
    console.error("Failed to save custom presets:", e);
  }
}

/**
 * Resolve effective ink colors respecting B&W vs Color mode.
 */
export function resolveReportInks(config) {
  const c = config?.colors || defaultReportConfig.colors;
  if (c.mode === "mono") {
    return {
      text: "#000000",
      accent: "#000000",
      high: "#000000",
      low: "#000000",
      verified: "#000000",
    };
  }
  return {
    text: c.textInk || "#000000",
    accent: c.accentInk || "#0f766e",
    high: c.highInk || "#991b1b",
    low: c.lowInk || "#1e3a8a",
    verified: "#064e3b",
  };
}
