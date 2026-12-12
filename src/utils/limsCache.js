/**
 * Centralized browser-state & sessionStorage cache for LIMS.
 * - Avoids redundant database queries when switching between Dashboard, Patients, and Diagnosis.
 * - Persists lightweight UI state (defaulting to Today filter & active page) across reloads.
 * - Implements 50-item UI pages backed by 100-item (2-page) backend fetch batches.
 */
import { toISODate } from "../components/common/DateFilterBar";

export const PAGE_SIZE = 50;
export const BATCH_PAGES = 2;
export const BATCH_LIMIT = PAGE_SIZE * BATCH_PAGES; // 100 records = 2 pages per DB fetch

const STORAGE_PREFIX = "lims_session_cache_v2_";
const memoryStore = new Map();

export function getTodayRange() {
  const todayStr = toISODate(new Date());
  return { type: "today", fromDate: todayStr, toDate: todayStr };
}

function readStorage(key, fallback = null) {
  if (memoryStore.has(key)) return memoryStore.get(key);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    memoryStore.set(key, parsed);
    return parsed;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  memoryStore.set(key, value);
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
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
  if (typeof window === "undefined") return;
  try {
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
// UI Filter & Page State Persistence
// ==========================================

export function getSavedViewState(domain, defaults) {
  const saved = readStorage(`view_${domain}`, null);
  if (!saved || typeof saved !== "object") return defaults;
  return { ...defaults, ...saved };
}

export function saveViewState(domain, state) {
  writeStorage(`view_${domain}`, state);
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
