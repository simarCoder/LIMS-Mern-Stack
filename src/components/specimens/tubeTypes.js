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
 * Automatically maps a list of prescribed laboratory tests to required specimen tubes.
 */
export function mapTestsToSpecimens(testItems = []) {
  const tubesMap = new Map();

  for (const item of testItems) {
    const code = (item.ht_code || item.code || "").toLowerCase();
    const name = (item.ht_name || item.name || "").toLowerCase();
    const heading = (item.ht_heading || item.department || "").toLowerCase();
    const combined = `${code} ${name} ${heading}`;

    let matchedDef = null;

    // Check keyword matches against catalog
    for (const tubeDef of TUBES_CATALOG) {
      if (tubeDef.matchKeywords.some((kw) => combined.includes(kw))) {
        matchedDef = tubeDef;
        break;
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
      });
    }

    const tubeEntry = tubesMap.get(matchedDef.id);
    const testLabel = item.ht_name || item.name || item.ht_code || "Investigation";
    if (!tubeEntry.assignedTests.includes(testLabel)) {
      tubeEntry.assignedTests.push(testLabel);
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
    });
  }

  return Array.from(tubesMap.values());
}
