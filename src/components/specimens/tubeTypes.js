/**
 * Directory of Lab Sample Tubes & Cups
 * Maps each test panel to its matching color-coded collection tube or container.
 */

export const TUBES_CATALOG = [
  {
    id: "serum_sst",
    name: "Yellow Cap (Serum)",
    displayName: "Yellow Cap — Serum Gel (LFT, KFT, Thyroid, Lipid)",
    capColor: "#eab308", // Yellow / Gold
    capAccent: "#ca8a04",
    capLabel: "YELLOW",
    liquidColor: "#eab308",
    gelColor: "#fef9c3",
    hasGel: true,
    additive: "Gel Separator",
    department: "Biochemistry",
    defaultSite: "Left Arm",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: [
      "crp", "c-reactive", "lft", "liver", "kft", "rft", "kidney", "renal",
      "lipid", "cholesterol", "tft", "thyroid", "t3", "t4", "tsh", "serology",
      "biochemistry", "calcium", "urea", "creatinine", "uric", "bilirubin",
      "sgot", "sgpt", "alp", "protein", "albumin", "electrolyte", "vitamin",
      "iron", "ferritin", "amylase", "lipase",
    ],
  },
  {
    id: "edta",
    name: "Purple Cap (EDTA)",
    displayName: "Purple Cap — EDTA Blood (CBC, HbA1c, Blood Group)",
    capColor: "#a855f7", // Purple / Lavender
    capAccent: "#7e22ce",
    capLabel: "PURPLE",
    liquidColor: "#a855f7",
    gelColor: null,
    hasGel: false,
    additive: "EDTA (Whole Blood)",
    department: "Blood Counts",
    defaultSite: "Left Arm",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: [
      "cbc", "complete blood", "haematology", "hematology", "hb", "haemoglobin",
      "hemoglobin", "wbc", "rbc", "platelet", "pcv", "mcv", "mch", "mchc",
      "hba1c", "blood group", "abo", "rh", "smear", "ps", "malaria", "mp",
      "reticulocyte",
    ],
  },
  {
    id: "fluoride",
    name: "Grey Cap (Sugar)",
    displayName: "Grey Cap — Blood Sugar (Fasting / PP / Random)",
    capColor: "#64748b", // Grey
    capAccent: "#475569",
    capLabel: "GREY",
    liquidColor: "#64748b",
    gelColor: null,
    hasGel: false,
    additive: "Fluoride (Sugar)",
    department: "Blood Sugar",
    defaultSite: "Left Arm",
    defaultTemp: "Fridge (2-8°C)",
    matchKeywords: [
      "fbs", "glucose", "sugar", "fasting blood sugar", "ppbs", "rbs",
      "random blood sugar", "gtt", "ogtt", "lactate", "ffp",
    ],
  },
  {
    id: "urine",
    name: "Urine Cup",
    displayName: "Blue Cap Cup — Urine Sample",
    capColor: "#0284c7", // Blue screw cap
    capAccent: "#0369a1",
    capLabel: "URINE",
    isCup: true,
    liquidColor: "#0284c7",
    hasGel: false,
    additive: "Sterile Cup",
    department: "Urine Tests",
    defaultSite: "Patient Sample Cup",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: [
      "urine", "urine_re", "urinalysis", "pus cells", "urine protein",
      "urine glucose", "microscopic", "upt", "pregnancy", "culture",
    ],
  },
  {
    id: "citrate",
    name: "Light Blue Cap (Clotting)",
    displayName: "Light Blue Cap — Clotting Tests (PT / INR / D-Dimer)",
    capColor: "#38bdf8", // Light Blue
    capAccent: "#0284c7",
    capLabel: "LT BLUE",
    liquidColor: "#38bdf8",
    hasGel: false,
    additive: "Citrate (Clotting)",
    department: "Clotting",
    defaultSite: "Right Arm",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: [
      "pt", "inr", "prothrombin", "aptt", "coagulation", "d-dimer",
      "fibrinogen", "thrombin", "bleeding", "clotting",
    ],
  },
  {
    id: "plain_serum",
    name: "Red Cap (Plain)",
    displayName: "Red Cap — Plain Blood (HIV, HBsAg, Widal, Dengue)",
    capColor: "#ef4444", // Red
    capAccent: "#b91c1c",
    capLabel: "RED",
    liquidColor: "#ef4444",
    hasGel: false,
    additive: "Plain (No Gel)",
    department: "Immunology",
    defaultSite: "Left Arm",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: [
      "crossmatch", "blood bank", "hiv", "hbsag", "hcv", "vdrl",
      "widal", "dengue", "typhi", "antibodies", "ra factor", "aso",
    ],
  },
  {
    id: "heparin",
    name: "Green Cap (Heparin)",
    displayName: "Green Cap — Heparin Tube (Blood Gas / Ammonia)",
    capColor: "#22c55e", // Green
    capAccent: "#15803d",
    capLabel: "GREEN",
    liquidColor: "#22c55e",
    hasGel: false,
    additive: "Heparin",
    department: "Special Tests",
    defaultSite: "Left Arm",
    defaultTemp: "Keep Cool / Urgent",
    matchKeywords: [
      "abg", "blood gas", "ammonia", "cytogenetics", "hla", "stat",
    ],
  },
  {
    id: "esr_black",
    name: "Black Cap (ESR)",
    displayName: "Black Cap — ESR Tube",
    capColor: "#1e293b", // Black
    capAccent: "#0f172a",
    capLabel: "ESR",
    liquidColor: "#1e293b",
    hasGel: false,
    additive: "ESR Citrate",
    department: "Blood Counts",
    defaultSite: "Right Arm",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: ["esr", "westergren", "erythrocyte sedimentation"],
  },
  {
    id: "trace_elements",
    name: "Dark Blue Cap (Metals)",
    displayName: "Dark Blue Cap — Trace Metals (Lead, Zinc, Copper)",
    capColor: "#1d4ed8", // Royal Blue
    capAccent: "#1e40af",
    capLabel: "DK BLUE",
    liquidColor: "#1d4ed8",
    hasGel: false,
    additive: "Metal-Free EDTA",
    department: "Special Tests",
    defaultSite: "Left Arm",
    defaultTemp: "Fridge (2-8°C)",
    matchKeywords: ["lead", "copper", "zinc", "arsenic", "mercury", "toxicology"],
  },
  {
    id: "stool",
    name: "Stool Cup",
    displayName: "Brown Cap Cup — Stool Sample",
    capColor: "#92400e", // Brown cap
    capAccent: "#78350f",
    capLabel: "STOOL",
    isCup: true,
    liquidColor: "#92400e",
    hasGel: false,
    additive: "Clean Sample Cup",
    department: "Stool Tests",
    defaultSite: "Patient Sample Cup",
    defaultTemp: "Room Temp (20-25°C)",
    matchKeywords: ["stool", "fecal", "occult", "ova", "cyst"],
  },
];

/**
 * Detect which LIS analyzer machine handles a given test item.
 */
export function detectAnalyzerMachine(item = {}) {
  const code = (item.ht_code || item.code || "").toLowerCase();
  const name = (item.ht_name || item.name || "").toLowerCase();
  const heading = (item.ht_heading || item.department || "").toLowerCase();
  const combined = `${code} ${name} ${heading}`;

  if (code === "cbc" || combined.includes("complete blood") || combined.includes("cbc")) {
    return "Erba H560";
  }

  const em200Keywords = [
    "biochemistry", "lft", "liver", "kft", "rft", "kidney", "renal",
    "lipid", "cholesterol", "triglyceride", "hdl", "glucose", "sugar",
    "fbs", "rbs", "ppbs", "urea", "creatinine", "uric", "calcium",
    "bilirubin", "sgot", "sgpt", "alp", "albumin", "hba1c", "iron", "uibc",
  ];
  if (em200Keywords.some((kw) => combined.includes(kw))) {
    return "Erba EM200";
  }

  return null;
}

/**
 * Generate a deterministic 10-digit numeric Code 128 barcode for a specimen tube.
 * Format: "10" + 6-digit order number/id + 2-digit tube index (e.g. 1000004201).
 */
export function generateSpecimenBarcode(order = null, tubeIndex = 0) {
  const rawOrderId = order?.id
    ? String(order.id)
    : String(order?.order_no || "").replace(/\D/g, "");
  const numericOrder = rawOrderId ? parseInt(rawOrderId, 10) : Math.floor(Date.now() % 1000000);
  const orderPart = String(Math.abs(numericOrder) % 1000000).padStart(6, "0");
  const tubePart = String((tubeIndex % 99) + 1).padStart(2, "0");
  return `10${orderPart}${tubePart}`;
}

/**
 * Ensure every specimen object has a barcode and machine tag without overwriting existing values.
 */
export function ensureSpecimensHaveBarcodes(specimens = [], order = null) {
  const used = new Set(
    specimens.map((s) => (s?.barcode || "").trim()).filter(Boolean),
  );
  return specimens.map((s, idx) => {
    let barcode = (s?.barcode || "").trim();
    if (!barcode) {
      let candidate = generateSpecimenBarcode(order, idx);
      let bump = idx;
      while (used.has(candidate)) {
        bump += 1;
        candidate = generateSpecimenBarcode(order, bump);
      }
      barcode = candidate;
      used.add(barcode);
    }

    let assignedMachines = Array.isArray(s?.assignedMachines) ? [...s.assignedMachines] : [];
    if (assignedMachines.length === 0) {
      const testsText = (s?.assignedTests || []).join(" ").toLowerCase();
      const specId = (s?.specimenId || "").toLowerCase();
      if (specId === "edta" || testsText.includes("cbc") || testsText.includes("complete blood")) {
        assignedMachines.push("Erba H560");
      }
      if (
        specId === "serum_sst" ||
        specId === "fluoride" ||
        testsText.includes("hba1c") ||
        testsText.includes("lft") ||
        testsText.includes("kft") ||
        testsText.includes("lipid") ||
        testsText.includes("glucose") ||
        testsText.includes("sugar")
      ) {
        assignedMachines.push("Erba EM200");
      }
    }

    return {
      ...s,
      barcode,
      assignedMachines,
    };
  });
}

/**
 * Resolve a tube definition from a configured ht_specimen_type ID or custom label.
 */
export function getTubeById(specimenType) {
  const raw = (specimenType || "").trim();
  if (!raw) return null;
  const exact = TUBES_CATALOG.find((t) => t.id === raw);
  if (exact) return exact;
  if (raw.startsWith("custom:")) {
    const customLabel = raw.slice(7).trim() || "Custom Tube";
    return {
      id: raw,
      name: customLabel,
      displayName: customLabel,
      capColor: "#0d9488",
      capAccent: "#0f766e",
      capLabel: "CUSTOM",
      liquidColor: "#0d9488",
      hasGel: false,
      additive: customLabel,
      department: "Custom",
      defaultSite: "Left Arm",
      defaultTemp: "Room Temp (20-25°C)",
      matchKeywords: [],
    };
  }
  return null;
}

/**
 * Automatically maps a list of prescribed laboratory tests to required specimen tubes.
 * Respects per-test `ht_specimen_type` configuration first, then falls back to keyword matching.
 */
export function mapTestsToSpecimens(testItems = [], order = null) {
  const tubesMap = new Map();

  for (const item of testItems) {
    let matchedDef = getTubeById(item.ht_specimen_type || item.specimen_type);

    if (!matchedDef) {
      const code = (item.ht_code || item.code || "").toLowerCase();
      const name = (item.ht_name || item.name || "").toLowerCase();
      const heading = (item.ht_heading || item.department || "").toLowerCase();
      const combined = `${code} ${name} ${heading}`;

      for (const tubeDef of TUBES_CATALOG) {
        if (tubeDef.matchKeywords.some((kw) => combined.includes(kw))) {
          matchedDef = tubeDef;
          break;
        }
      }
    }

    // Default fallback to Serum SST for routine biochemistry / unclassified blood tests
    if (!matchedDef) {
      matchedDef = TUBES_CATALOG[0]; // Serum SST
    }

    if (!tubesMap.has(matchedDef.id)) {
      tubesMap.set(matchedDef.id, {
        specimenId: matchedDef.id,
        specimenName: matchedDef.name,
        tubeDef: matchedDef,
        quantity: 1,
        collected: false,
        status: "Pending",
        phlebotomist: "Collection Staff",
        collectionDate: new Date().toISOString().split("T")[0],
        collectionTime: new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
        site: matchedDef.defaultSite,
        temperature: matchedDef.defaultTemp,
        assignedTests: [],
        assignedTestCodes: [],
        assignedMachines: [],
      });
    }

    const tubeEntry = tubesMap.get(matchedDef.id);
    const testLabel = item.ht_name || item.name || item.ht_code || "Investigation";
    if (!tubeEntry.assignedTests.includes(testLabel)) {
      tubeEntry.assignedTests.push(testLabel);
    }
    const testCode = (item.ht_code || item.code || "").toUpperCase();
    if (testCode && !tubeEntry.assignedTestCodes.includes(testCode)) {
      tubeEntry.assignedTestCodes.push(testCode);
    }
    const machine = detectAnalyzerMachine(item);
    if (machine && !tubeEntry.assignedMachines.includes(machine)) {
      tubeEntry.assignedMachines.push(machine);
    }
  }

  // If no tests were provided (demographic registration), provide standard Serum as default
  if (tubesMap.size === 0) {
    const def = TUBES_CATALOG[0];
    tubesMap.set(def.id, {
      specimenId: def.id,
      specimenName: def.name,
      tubeDef: def,
      quantity: 1,
      collected: false,
      status: "Pending",
      phlebotomist: "Collection Staff",
      collectionDate: new Date().toISOString().split("T")[0],
      collectionTime: new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
      site: def.defaultSite,
      temperature: def.defaultTemp,
      assignedTests: ["General Registration"],
      assignedTestCodes: [],
      assignedMachines: [],
    });
  }

  return ensureSpecimensHaveBarcodes(Array.from(tubesMap.values()), order);
}
