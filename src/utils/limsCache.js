/**
 * Centralized browser-state, 6-hour inactivity cookies, & temporary fetch cache for LIMS.
 * - Uses browser cookies (max-age = 6 hours, sliding on activity) for:
 *     1) Inactivity tracking (`lims_activity_ts`)
 *     2) Lightweight view/filter fetch context (`lims_view_prefs`, no PII/passwords)
 *     3) Non-sensitive user session hint (`lims_session_meta`, strictly no passwords/secrets)
 * - Stores larger fetched API batches (up to 100 records) in sessionStorage + memoryStore,
 *   coupled to the 6-hour inactivity cookie so all temporary fetches auto-terminate after
 *   6 hours of inactivity.
 */
import { toISODate } from "../components/common/DateFilterBar";

export const PAGE_SIZE = 50;
export const BATCH_PAGES = 2;
export const BATCH_LIMIT = PAGE_SIZE * BATCH_PAGES; // 100 records = 2 pages per DB fetch

export const INACTIVITY_TIMEOUT_SECONDS = 6 * 60 * 60; // 6 hours
export const INACTIVITY_TIMEOUT_MS = INACTIVITY_TIMEOUT_SECONDS * 1000;

const STORAGE_PREFIX = "lims_session_cache_v2_";
const LEGACY_USER_STORAGE_KEY = "lims_user_session";

const COOKIE_ACTIVITY = "lims_activity_ts";
const COOKIE_VIEW_PREFS = "lims_view_prefs";
const COOKIE_SESSION_META = "lims_session_meta";

const memoryStore = new Map();
let lastTouchMs = 0;

export function getTodayRange() {
  const todayStr = toISODate(new Date());
  return { type: "today", fromDate: todayStr, toDate: todayStr };
}

// ==========================================
// Secure Cookie Helpers (Never store passwords/PII)
// ==========================================

function isHttpsContext() {
  return typeof window !== "undefined" && window.location?.protocol === "https:";
}

function getCookie(name) {
  if (typeof document === "undefined") return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      try {
        return decodeURIComponent(part.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function setCookie(name, value, maxAgeSeconds = INACTIVITY_TIMEOUT_SECONDS) {
  if (typeof document === "undefined") return;
  const encoded = `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`;
  // Guard against exceeding browser 4KB per-cookie limit
  if (encoded.length > 3500) return;
  const attrs = [
    encoded,
    "path=/",
    `max-age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    "SameSite=Lax",
  ];
  if (isHttpsContext()) {
    attrs.push("Secure");
  }
  document.cookie = attrs.join("; ");
}

function deleteCookie(name) {
  if (typeof document === "undefined") return;
  const attrs = [
    `${encodeURIComponent(name)}=`,
    "path=/",
    "max-age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "SameSite=Lax",
  ];
  if (isHttpsContext()) {
    attrs.push("Secure");
  }
  document.cookie = attrs.join("; ");
}

function stripSensitiveFields(obj) {
  if (!obj || typeof obj !== "object") return null;
  return {
    user_id: obj.user_id,
    lab_id: obj.lab_id,
    lab_code: obj.lab_code || "",
    lab_name: obj.lab_name || "",
    username: obj.username || "",
    role: obj.role || "user",
    display_name: obj.display_name || obj.username || "",
    is_active: Boolean(obj.is_active),
  };
}

export function getLastActivityTimestamp() {
  const raw = getCookie(COOKIE_ACTIVITY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function isInactivityExpired() {
  if (typeof document === "undefined") return false;
  const hasSessionCookie = Boolean(getCookie(COOKIE_SESSION_META));
  const lastTs = getLastActivityTimestamp();

  // If activity cookie is missing while a session hint exists, treat as expired
  if (!lastTs) {
    return hasSessionCookie;
  }
  return Date.now() - lastTs > INACTIVITY_TIMEOUT_MS;
}

export function touchLimsActivity({ force = false } = {}) {
  if (typeof window === "undefined") return;
  const now = Date.now();
  if (!force && now - lastTouchMs < 30000) return;
  lastTouchMs = now;

  setCookie(COOKIE_ACTIVITY, String(now), INACTIVITY_TIMEOUT_SECONDS);

  // Refresh sliding 6-hour expiration on existing non-sensitive temp cookies
  const viewPrefs = getCookie(COOKIE_VIEW_PREFS);
  if (viewPrefs) {
    setCookie(COOKIE_VIEW_PREFS, viewPrefs, INACTIVITY_TIMEOUT_SECONDS);
  }
  const sessionMeta = getCookie(COOKIE_SESSION_META);
  if (sessionMeta) {
    setCookie(COOKIE_SESSION_META, sessionMeta, INACTIVITY_TIMEOUT_SECONDS);
  }
}

export function getSessionUserCookie() {
  if (typeof window === "undefined") return null;
  if (isInactivityExpired()) {
    clearAllLimsCache();
    return null;
  }
  const raw = getCookie(COOKIE_SESSION_META);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.user_id) return null;
    return stripSensitiveFields(parsed);
  } catch {
    return null;
  }
}

export function setSessionUserCookie(user) {
  if (typeof window === "undefined") return;
  // Ensure legacy permanent localStorage entry is removed for security
  try {
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (!user) {
    deleteCookie(COOKIE_SESSION_META);
    deleteCookie(COOKIE_ACTIVITY);
    return;
  }
  const safeUser = stripSensitiveFields(user);
  setCookie(COOKIE_SESSION_META, JSON.stringify(safeUser), INACTIVITY_TIMEOUT_SECONDS);
  touchLimsActivity({ force: true });
}

// ==========================================
// Internal Storage (Bound to 6-Hour Cookie TTL)
// ==========================================

function ensureActiveOrPurge() {
  if (isInactivityExpired()) {
    clearAllLimsCache();
    return false;
  }
  return true;
}

function readStorage(key, fallback = null) {
  if (!ensureActiveOrPurge()) return fallback;

  const now = Date.now();
  if (memoryStore.has(key)) {
    const memEntry = memoryStore.get(key);
    if (memEntry && typeof memEntry === "object" && memEntry._cachedAt) {
      if (now - memEntry._cachedAt > INACTIVITY_TIMEOUT_MS) {
        memoryStore.delete(key);
      } else {
        return memEntry.value;
      }
    } else {
      return memEntry;
    }
  }

  if (typeof window === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "_cachedAt" in parsed) {
      if (now - Number(parsed._cachedAt || 0) > INACTIVITY_TIMEOUT_MS) {
        sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
        return fallback;
      }
      memoryStore.set(key, parsed);
      return parsed.value;
    }
    memoryStore.set(key, { _cachedAt: now, value: parsed });
    return parsed;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  const now = Date.now();
  const wrapped = { _cachedAt: now, value };
  memoryStore.set(key, wrapped);
  touchLimsActivity();

  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(wrapped));
  } catch {
    // Quota fallback: keep in-memory cache intact even if sessionStorage fills
  }
}

function removeByPrefix(prefix) {
  for (const key of Array.from(memoryStore.keys())) {
    if (key.startsWith(prefix)) memoryStore.delete(key);
  }
  if (typeof window === "undefined") return;
  try {
    const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        sessionStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export function clearAllLimsCache() {
  memoryStore.clear();
  lastTouchMs = 0;
  deleteCookie(COOKIE_ACTIVITY);
  deleteCookie(COOKIE_VIEW_PREFS);
  deleteCookie(COOKIE_SESSION_META);

  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        sessionStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

// ==========================================
// UI Filter & Page State Persistence (Cookie + SessionStorage)
// ==========================================

function readViewPrefsCookieMap() {
  const raw = getCookie(COOKIE_VIEW_PREFS);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getSavedViewState(domain, defaults) {
  if (!ensureActiveOrPurge()) return defaults;
  const cookieMap = readViewPrefsCookieMap();
  const fromCookie = cookieMap[domain];
  if (fromCookie && typeof fromCookie === "object") {
    return { ...defaults, ...fromCookie };
  }
  const saved = readStorage(`view_${domain}`, null);
  if (!saved || typeof saved !== "object") return defaults;
  return { ...defaults, ...saved };
}

export function saveViewState(domain, state) {
  writeStorage(`view_${domain}`, state);
  // Also persist compact non-PII filter/page preferences in 6-hour browser cookie
  try {
    const current = readViewPrefsCookieMap();
    const compact = {
      page: state?.page || 1,
      statusTab: state?.statusTab,
      activeTab: state?.activeTab,
      modeFilter: state?.modeFilter,
      dateRange: state?.dateRange,
      search: typeof state?.search === "string" ? state.search.slice(0, 60) : "",
    };
    const nextMap = { ...current, [domain]: compact };
    setCookie(COOKIE_VIEW_PREFS, JSON.stringify(nextMap), INACTIVITY_TIMEOUT_SECONDS);
  } catch {
    // ignore cookie serialization edge cases
  }
}

// ==========================================
// 2-Page (100-Record) Batch Cache
// ==========================================

export function buildBatchKey(domain, filterParts, uiPage) {
  const batchIndex = Math.floor((Math.max(1, uiPage) - 1) / BATCH_PAGES);
  return {
    batchIndex,
    backendPage: batchIndex + 1,
    key: `batch_${domain}_${JSON.stringify(filterParts)}_b${batchIndex}`,
  };
}

export function getCachedPageFromBatch(domain, filterParts, uiPage) {
  const { key, batchIndex } = buildBatchKey(domain, filterParts, uiPage);
  const batch = readStorage(key, null);
  if (!batch || !Array.isArray(batch.items)) return null;

  const isSecondHalf = (uiPage - 1) % BATCH_PAGES === 1;
  const start = isSecondHalf ? PAGE_SIZE : 0;
  const pageItems = batch.items.slice(start, start + PAGE_SIZE);

  return {
    items: pageItems,
    total: Number(batch.total || 0),
    counts: batch.counts || null,
    summary: batch.summary || null,
    batchIndex,
    bufferedCount: batch.items.length,
  };
}

export function setCachedBatch(domain, filterParts, uiPage, payload) {
  const { key } = buildBatchKey(domain, filterParts, uiPage);
  writeStorage(key, {
    items: Array.isArray(payload.items) ? payload.items : [],
    total: Number(payload.total || 0),
    counts: payload.counts || null,
    summary: payload.summary || null,
    fetchedAt: Date.now(),
  });
}

export function invalidateDomainCache(domain) {
  removeByPrefix(`batch_${domain}_`);
  if (domain === "patients") {
    memoryStore.delete("dashboard_summary");
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(`${STORAGE_PREFIX}dashboard_summary`);
    }
  }
}

// ==========================================
// Dashboard Summary & Test Catalog Cache
// ==========================================

export function getCachedDashboardSummary() {
  return readStorage("dashboard_summary", null);
}

export function setCachedDashboardSummary(summary) {
  writeStorage("dashboard_summary", summary);
}

export function getCachedTestCatalog() {
  return readStorage("test_catalog_active", null);
}

export function setCachedTestCatalog(tests) {
  writeStorage("test_catalog_active", tests);
}

export function getCachedFullTestCatalog() {
  return readStorage("test_catalog_full", null);
}

export function setCachedFullTestCatalog(tests) {
  writeStorage("test_catalog_full", tests);
}

export function getCachedPackages() {
  return readStorage("test_packages_full", null);
}

export function setCachedPackages(packages) {
  writeStorage("test_packages_full", packages);
}

export function invalidateTestCatalogCache() {
  ["test_catalog_active", "test_catalog_full", "test_packages_full"].forEach((k) => {
    memoryStore.delete(k);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem(`${STORAGE_PREFIX}${k}`);
      } catch {
        // ignore
      }
    }
  });
}

// ==========================================
// Patient Order Results Browser Storage Cache (TTL-based)
// ==========================================

const RESULTS_STORAGE_PREFIX = "lims_results_cache_v1_";
export const DEFAULT_RESULTS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function getCachedOrderResults(orderId) {
  if (!orderId || !ensureActiveOrPurge()) return null;
  const key = `order_results_${orderId}`;
  const mem = memoryStore.get(key);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.data;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${RESULTS_STORAGE_PREFIX}${orderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.expiresAt || parsed.expiresAt <= Date.now()) {
      localStorage.removeItem(`${RESULTS_STORAGE_PREFIX}${orderId}`);
      memoryStore.delete(key);
      return null;
    }
    memoryStore.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function setCachedOrderResults(orderId, orderData, ttlMs = DEFAULT_RESULTS_CACHE_TTL_MS) {
  if (!orderId || !orderData || !ensureActiveOrPurge()) return;
  const entry = {
    data: orderData,
    cachedAt: Date.now(),
    expiresAt: Date.now() + Math.max(1000, Number(ttlMs) || DEFAULT_RESULTS_CACHE_TTL_MS),
  };
  memoryStore.set(`order_results_${orderId}`, entry);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`${RESULTS_STORAGE_PREFIX}${orderId}`, JSON.stringify(entry));
    } catch {
      // ignore storage quota errors
    }
  }
}

export function invalidateOrderResultsCache(orderId = null) {
  if (orderId) {
    memoryStore.delete(`order_results_${orderId}`);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(`${RESULTS_STORAGE_PREFIX}${orderId}`);
      } catch {
        // ignore
      }
    }
    return;
  }
  for (const key of Array.from(memoryStore.keys())) {
    if (key.startsWith("order_results_")) {
      memoryStore.delete(key);
    }
  }
  if (typeof window !== "undefined") {
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(RESULTS_STORAGE_PREFIX)) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // ignore
    }
  }
}
