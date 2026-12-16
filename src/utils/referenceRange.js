/**
 * Reference range normalization, format validation, gender resolution,
 * and abnormal value evaluation utilities.
 */

const GENDER_LABELS = {
  male: /^(?:male|males|men|m)\s*[:\-]\s*(.+)$/i,
  female: /^(?:female|females|women|f)\s*[:\-]\s*(.+)$/i,
};

/**
 * Collapse extra whitespace and standardize colons/hyphens so extra spaces
 * like "Male :  1.3  -   5.0" never break parsing.
 */
export function normalizeReferenceRange(raw) {
  if (raw === null || raw === undefined) return "";
  let text = String(raw).replace(/\s+/g, " ").trim();
  if (!text) return "";

  // Clean spaces around ":" after labels (e.g. "Male : 1.3" -> "Male: 1.3")
  text = text.replace(/\s*:\s*/g, ": ");
  // Clean spaces around numeric hyphen ranges (e.g. "1.3  -   5.0" -> "1.3 - 5.0")
  text = text.replace(/(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/g, "$1 - $2");
  // Clean comma spacing
  text = text.replace(/\s*,\s*/g, ", ");
  return text.trim();
}

/**
 * Validate a reference range string and catch common format mistakes
 * such as "Male: 1.3 > 5.0", "1.3 < 5.0", inverted "17.0 - 13.0", or "1.3 -- 5.0".
 *
 * Returns { valid, normalized, errors, suggestion }.
 */
export function validateReferenceRange(raw) {
  const normalized = normalizeReferenceRange(raw);
  if (!normalized) {
    return { valid: true, normalized: "", errors: [], suggestion: null };
  }

  const errors = [];
  let suggested = normalized;

  // 1. Check for binary ">" or "<" between two numbers (e.g. "1.3 > 5.0" or "1.3 < 5.0")
  const badBetweenRegex = /(\d+(?:\.\d+)?)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)/g;
  let badMatch;
  while ((badMatch = badBetweenRegex.exec(normalized)) !== null) {
    errors.push(
      `Invalid range "${badMatch[0]}" — use a hyphen "-" between min and max (e.g. "${badMatch[1]} - ${badMatch[3]}"), not "${badMatch[2]}".`,
    );
  }
  suggested = suggested.replace(badBetweenRegex, "$1 - $3");

  // 2. Check for double/triple dashes between numbers (e.g. "1.3 -- 5.0")
  const doubleDashRegex = /(\d+(?:\.\d+)?)\s*[-–—]{2,}\s*(\d+(?:\.\d+)?)/g;
  let ddMatch;
  while ((ddMatch = doubleDashRegex.exec(normalized)) !== null) {
    errors.push(
      `Invalid dash in "${ddMatch[0]}" — use a single hyphen (e.g. "${ddMatch[1]} - ${ddMatch[2]}").`,
    );
  }
  suggested = suggested.replace(doubleDashRegex, "$1 - $2");

  // 3. Check for "1.3 to 5.0" wording
  const toRegex = /(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)/gi;
  let toMatch;
  while ((toMatch = toRegex.exec(normalized)) !== null) {
    errors.push(
      `Use "-" instead of "to" in "${toMatch[0]}" (e.g. "${toMatch[1]} - ${toMatch[2]}").`,
    );
  }
  suggested = suggested.replace(toRegex, "$1 - $2");

  // 4. Check for inverted min - max (e.g. "17.0 - 13.0")
  const minMaxRegex = /(\d[\d,]*(?:\.\d+)?)\s*-\s*(\d[\d,]*(?:\.\d+)?)/g;
  let mmMatch;
  while ((mmMatch = minMaxRegex.exec(normalized)) !== null) {
    const low = parseFloat(mmMatch[1].replace(/,/g, ""));
    const high = parseFloat(mmMatch[2].replace(/,/g, ""));
    if (!Number.isNaN(low) && !Number.isNaN(high) && low > high) {
      errors.push(
        `Lower limit (${mmMatch[1]}) is greater than upper limit (${mmMatch[2]}). Format must be "Min - Max".`,
      );
      suggested = suggested.replace(mmMatch[0], `${mmMatch[2]} - ${mmMatch[1]}`);
    }
  }

  // 5. Check for trailing or leading dangling dash with a number (e.g. "Male: 1.3 -" or "Male: - 5.0")
  if (/(?:^|[:;,|\s])\d+(?:\.\d+)?\s*-\s*(?:$|[,;|])/.test(normalized)) {
    errors.push('Incomplete range ending with "-" — enter both min and max (e.g. "1.3 - 5.0").');
  }
  if (/(?:^|[:;,|]\s*)-\s*\d+(?:\.\d+)?(?:\s|$|[,;|])/.test(normalized)) {
    errors.push('Incomplete range starting with "-" — enter both min and max (e.g. "1.3 - 5.0").');
  }

  return {
    valid: errors.length === 0,
    normalized,
    errors,
    suggestion: errors.length > 0 && suggested !== normalized ? suggested : null,
  };
}

/**
 * Extract only the matching Male or Female reference range based on patient gender.
 * If the reference range does not have gender-specific bands, returns the normalized string.
 */
export function resolveGenderReferenceRange(refRangeStr, patientGender) {
  const normalized = normalizeReferenceRange(refRangeStr);
  if (!normalized) return "";

  const genderLower = String(patientGender || "").trim().toLowerCase();
  const targetKey =
    genderLower.startsWith("f")
      ? "female"
      : genderLower.startsWith("m")
      ? "male"
      : null;

  if (!targetKey) return normalized;

  const segments = normalized
    .split(/\s*[,;|\n]\s*|\s+\/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let maleVal = null;
  let femaleVal = null;

  for (const seg of segments) {
    // Check female first so "female" doesn't match "male"
    const fMatch = seg.match(GENDER_LABELS.female);
    if (fMatch) {
      femaleVal = fMatch[1].trim();
      continue;
    }
    const mMatch = seg.match(GENDER_LABELS.male);
    if (mMatch) {
      maleVal = mMatch[1].trim();
    }
  }

  // Fallback inline search if user didn't use comma/semicolon separator
  if (!maleVal && !femaleVal) {
    const inlineFemale = normalized.match(/\b(?:female|females|women|f)\s*[:\-]\s*([^,;|]+)/i);
    const inlineMale = normalized.match(/\b(?:male|males|men|m)\s*[:\-]\s*([^,;|]+)/i);
    if (inlineFemale) femaleVal = inlineFemale[1].trim();
    if (inlineMale) maleVal = inlineMale[1].trim();
  }

  if (targetKey === "female" && femaleVal) return femaleVal;
  if (targetKey === "male" && maleVal) return maleVal;

  return normalized;
}

/**
 * Evaluate HIGH / LOW / NORMAL abnormality using gender-resolved reference range.
 */
export function evaluateAbnormalValue(value, refRangeStr, patientGender) {
  if (!value || !refRangeStr) return null;
  const cleanVal = String(value).trim().replace(/,/g, "");
  const num = parseFloat(cleanVal);
  if (Number.isNaN(num)) return null;

  const effectiveRange = resolveGenderReferenceRange(refRangeStr, patientGender);
  if (!effectiveRange) return null;

  // Guard against malformed "1.3 > 5.0" or "1.3 < 5.0"
  if (/\d+(?:\.\d+)?\s*(?:>=|<=|>|<)\s*\d+(?:\.\d+)?/.test(effectiveRange)) {
    return null;
  }

  const rangeMatch = effectiveRange.match(/([\d,]+(?:\.\d+)?)\s*-\s*([\d,]+(?:\.\d+)?)/);
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1].replace(/,/g, ""));
    const max = parseFloat(rangeMatch[2].replace(/,/g, ""));
    if (!Number.isNaN(min) && !Number.isNaN(max) && min <= max) {
      if (num < min) {
        return { flag: "LOW", label: "Low ↓", shortLabel: "L", color: "bg-blue-50 text-blue-700 border-blue-200" };
      }
      if (num > max) {
        return { flag: "HIGH", label: "High ↑", shortLabel: "H", color: "bg-rose-50 text-rose-700 border-rose-200" };
      }
      return { flag: "NORMAL", label: "Normal", shortLabel: "—", color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    }
  }

  const lessMatch = effectiveRange.match(/(?:<=|<|up to)\s*([\d,]+(?:\.\d+)?)/i);
  if (lessMatch) {
    const max = parseFloat(lessMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(max)) {
      if (num > max) {
        return { flag: "HIGH", label: "High ↑", shortLabel: "H", color: "bg-rose-50 text-rose-700 border-rose-200" };
      }
      return { flag: "NORMAL", label: "Normal", shortLabel: "—", color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    }
  }

  const greaterMatch = effectiveRange.match(/(?:>=|>)\s*([\d,]+(?:\.\d+)?)/i);
  if (greaterMatch) {
    const min = parseFloat(greaterMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(min)) {
      if (num < min) {
        return { flag: "LOW", label: "Low ↓", shortLabel: "L", color: "bg-blue-50 text-blue-700 border-blue-200" };
      }
      return { flag: "NORMAL", label: "Normal", shortLabel: "—", color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    }
  }

  return null;
}
