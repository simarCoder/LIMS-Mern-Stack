/**
 * Safe clinical formula parser & evaluator for Calculated sub-tests.
 *
 * Syntax:
 *   Reference sibling sub-tests by exact name in braces: {Serum Iron}, {Albumin}
 *   or by 1-based sequence number: {#1}, {#2}
 *   Operators supported: +, -, *, /, parentheses ( ), unary +/-, numeric literals.
 *
 * Example:
 *   ({Serum Iron} / {TIBC (Total Iron Binding Capacity)}) * 100
 *   28.7 * {HbA1c (Glycated Hemoglobin)} - 46.7
 */

const TOKEN_RE = /\s*(\{[^}]+\}|(?:\d+\.?\d*|\.\d+)|[+\-*/()])\s*/g;

function tokenizeFormula(expr) {
  const tokens = [];
  let pos = 0;
  TOKEN_RE.lastIndex = 0;
  let match;
  while ((match = TOKEN_RE.exec(expr)) !== null) {
    if (match.index !== pos) {
      const bad = expr.slice(pos, match.index).trim();
      if (bad) {
        return { error: `Unexpected token "${bad}"` };
      }
    }
    pos = TOKEN_RE.lastIndex;
    const raw = match[1];
    if (raw.startsWith("{") && raw.endsWith("}")) {
      tokens.push({ type: "ref", name: raw.slice(1, -1).trim() });
    } else if ("+-*/()".includes(raw)) {
      tokens.push({ type: "op", value: raw });
    } else {
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        return { error: `Invalid number "${raw}"` };
      }
      tokens.push({ type: "num", value: num });
    }
  }
  if (pos < expr.length) {
    const tail = expr.slice(pos).trim();
    if (tail) {
      return { error: `Unexpected token "${tail}"` };
    }
  }
  return { tokens };
}

/**
 * Recursive-descent arithmetic evaluator (no eval / Function).
 */
function evaluateTokens(tokens, resolveRef) {
  let idx = 0;

  function peek() {
    return tokens[idx] || null;
  }

  function consume() {
    return tokens[idx++];
  }

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    if (left === null) return null;
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor() {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      const val = parseFactor();
      if (val === null) return null;
      return tok.value === "-" ? -val : val;
    }
    if (tok.type === "op" && tok.value === "(") {
      consume();
      const val = parseExpression();
      if (val === null) return null;
      const close = peek();
      if (!close || close.type !== "op" || close.value !== ")") {
        return null;
      }
      consume();
      return val;
    }
    if (tok.type === "num") {
      consume();
      return tok.value;
    }
    if (tok.type === "ref") {
      consume();
      return resolveRef(tok.name);
    }
    return null;
  }

  const result = parseExpression();
  if (result === null || idx !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

/**
 * Validate a formula string against a list of sibling sub-test names.
 * Returns { valid: boolean, error?: string, refs: string[] }.
 */
export function validateFormula(formula, siblingNames = []) {
  const trimmed = (formula || "").trim();
  if (!trimmed) return { valid: true, refs: [] };

  const { tokens, error } = tokenizeFormula(trimmed);
  if (error) return { valid: false, error, refs: [] };
  if (!tokens.length) return { valid: false, error: "Empty formula", refs: [] };

  const normalizedSiblings = new Set(
    siblingNames.map((n) => (n || "").trim().toLowerCase()).filter(Boolean)
  );
  const refs = [];
  for (const t of tokens) {
    if (t.type === "ref") {
      refs.push(t.name);
      if (t.name.startsWith("#")) {
        const seq = Number(t.name.slice(1));
        if (!Number.isInteger(seq) || seq < 1 || seq > siblingNames.length) {
          return {
            valid: false,
            error: `Unknown sequence reference {${t.name}}`,
            refs,
          };
        }
      } else if (siblingNames.length > 0 && !normalizedSiblings.has(t.name.toLowerCase())) {
        return {
          valid: false,
          error: `Unknown parameter {${t.name}}`,
          refs,
        };
      }
    }
  }

  // Dry-run syntax check with dummy 1s
  const dryRun = evaluateTokens(tokens, () => 1);
  if (dryRun === null) {
    return { valid: false, error: "Invalid arithmetic syntax", refs };
  }
  return { valid: true, refs };
}

/**
 * Format a calculated numeric result cleanly (max 2 decimals, no trailing zeros).
 */
function formatCalculatedValue(num) {
  if (!Number.isFinite(num)) return "";
  const rounded = Math.round(num * 100) / 100;
  return Number(rounded.toFixed(2)).toString();
}

/**
 * Given a test item's sub_tests array, evaluate all sub-tests that have `st_formula`
 * in dependency order (up to N passes) and return a new array of sub_tests.
 */
export function evaluateSubTestFormulas(subTests = []) {
  if (!Array.isArray(subTests) || subTests.length === 0) return subTests;

  const hasAnyFormula = subTests.some((st) => (st.st_formula || "").trim().length > 0);
  if (!hasAnyFormula) return subTests;

  const working = subTests.map((st) => ({ ...st }));
  const maxPasses = Math.min(working.length, 6);

  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;

    const byName = new Map();
    const bySeq = new Map();
    working.forEach((st, idx) => {
      const raw = (st.result_value ?? "").toString().trim();
      const parsed = raw === "" ? null : Number(raw);
      const val = parsed !== null && Number.isFinite(parsed) ? parsed : null;
      const key = (st.st_name || "").trim().toLowerCase();
      if (key) byName.set(key, val);
      bySeq.set(`#${st.st_print_seq || idx + 1}`, val);
      bySeq.set(`#${idx + 1}`, val);
    });

    for (let i = 0; i < working.length; i++) {
      const st = working[i];
      const formula = (st.st_formula || "").trim();
      if (!formula) continue;

      const { tokens, error } = tokenizeFormula(formula);
      if (error || !tokens.length) continue;

      const computed = evaluateTokens(tokens, (refName) => {
        if (refName.startsWith("#")) {
          return bySeq.has(refName) ? bySeq.get(refName) : null;
        }
        const k = refName.trim().toLowerCase();
        return byName.has(k) ? byName.get(k) : null;
      });

      if (computed !== null) {
        const formatted = formatCalculatedValue(computed);
        if (st.result_value !== formatted) {
          st.result_value = formatted;
          st.result_status = "Entered";
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  return working;
}
