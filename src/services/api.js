/**
 * Centralized HTTP API Client for Labora+ LIMS
 * Handles requests, response parsing, session credentials, and error handling.
 */
import { touchLimsActivity } from "../utils/limsCache";

const API_URL = import.meta.env.VITE_API_URL || "";

// Global slow-request tracker (notifies UI only if a request takes > 900ms)
let activeRequests = 0;
let slowTimerId = null;
let isSlowActive = false;

function emitNetworkActivity(slow) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("lims:network-activity", {
      detail: { slow, activeCount: activeRequests },
    }),
  );
}

function beginTrackedRequest() {
  activeRequests += 1;
  if (activeRequests === 1 && !slowTimerId) {
    slowTimerId = setTimeout(() => {
      slowTimerId = null;
      if (activeRequests > 0) {
        isSlowActive = true;
        emitNetworkActivity(true);
      }
    }, 900);
  }
}

function endTrackedRequest() {
  activeRequests = Math.max(0, activeRequests - 1);
  if (activeRequests === 0) {
    if (slowTimerId) {
      clearTimeout(slowTimerId);
      slowTimerId = null;
    }
    if (isSlowActive) {
      isSlowActive = false;
      emitNetworkActivity(false);
    }
  }
}

async function request(endpoint, options = {}) {
  const config = {
    ...options,
    credentials: "include", // Transmit HttpOnly session cookies across origins
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  };

  const track = !endpoint.startsWith("/api/health");
  if (track) beginTrackedRequest();

  try {
    const response = await fetch(`${API_URL}${endpoint}`, config);
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 401 && !endpoint.startsWith("/api/auth/")) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("lims:unauthorized"));
        }
      }
      let defaultMsg = `Request failed (HTTP ${response.status})`;
      if (response.status === 404) {
        defaultMsg = "Backend server not connected or endpoint not found (HTTP 404). Please check backend connection.";
      } else if (response.status === 502 || response.status === 504) {
        defaultMsg = "Backend server is offline or unreachable (Bad Gateway). Please check if backend is running.";
      }
      const err = new Error(data.error || defaultMsg);
      err.status = response.status;
      throw err;
    }
    if (!endpoint.startsWith("/api/auth/lab/")) {
      touchLimsActivity();
    }
    return data;
  } catch (err) {
    if (err.name === "TypeError" && err.message.includes("fetch")) {
      throw new Error(
        "Unable to connect to backend service. Please check if Flask is running.",
        { cause: err },
      );
    }
    throw err;
  } finally {
    if (track) endTrackedRequest();
  }
}

// ==========================================
// Health & Cloud Status API
// ==========================================

export const checkServerHealth = async () => {
  try {
    const response = await fetch(`${API_URL}/api/health?ping=1`, {
      method: "GET",
      cache: "no-store",
      credentials: "omit", // Never carry or refresh auth session cookie on keep-alive pings
    });
    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      return { ok: true, data };
    }
    return { ok: false, status: response.status };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

// ==========================================
// Authentication & Laboratory Session API
// ==========================================

export const authLogin = (lab_code, username, password) =>
  request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ lab_code, username, password }),
  });

export const authLogout = () =>
  request("/api/auth/logout", {
    method: "POST",
  });

export const authMe = () => request("/api/auth/me");

export const fetchLabByCode = (lab_code) =>
  request(`/api/auth/lab/${encodeURIComponent(lab_code)}`);

// ==========================================
// Patients API
// ==========================================

export const fetchPatients = (q = "") =>
  request(`/api/patients${q ? `?q=${encodeURIComponent(q)}` : ""}`);

export const fetchPatientsPaginated = ({
  q = "",
  dateRange = null,
  page = 1,
  limit = 100,
} = {}) => {
  const params = new URLSearchParams();
  params.set("paginated", "1");
  params.set("page", String(page));
  params.set("limit", String(limit));
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (q && q.trim()) params.set("q", q.trim());
  if (dateRange && dateRange.type !== "all") {
    if (dateRange.fromDate) params.set("date_from", dateRange.fromDate);
    if (dateRange.toDate) params.set("date_to", dateRange.toDate);
  }
  return request(`/api/patients?${params.toString()}`);
};

export const fetchDashboardSummary = () => {
  const tzOffset = -new Date().getTimezoneOffset();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  return request(`/api/dashboard/summary?tz_offset=${tzOffset}&today=${today}`);
};

export const fetchPatient = (id) => request(`/api/patients/${id}`);

export const createPatient = (data) =>
  request("/api/patients", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const updatePatient = (id, data) =>
  request(`/api/patients/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });

export const deletePatient = (id) =>
  request(`/api/patients/${id}`, {
    method: "DELETE",
  });

// ==========================================
// Registrations & Orders API
// ==========================================

export const registerPatientWithOrder = (payload) =>
  request("/api/registrations", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const createOrder = (orderData) =>
  request("/api/orders", {
    method: "POST",
    body: JSON.stringify(orderData),
  });

export const fetchOrder = (orderId) => request(`/api/orders/${orderId}`);

export const fetchOrders = () => request("/api/orders");

export const fetchPatientReceipt = (patientId) =>
  request(`/api/patients/${patientId}/receipt`);

export const updateOrderSpecimens = (orderId, specimensData, { lite = false } = {}) =>
  request(`/api/orders/${orderId}/specimens${lite ? "?lite=1" : ""}`, {
    method: "PUT",
    body: JSON.stringify(specimensData),
  });

export const fetchCollectionsPaginated = ({
  q = "",
  status = "all",
  mode = "all",
  cardScope = "period",
  dateRange = null,
  page = 1,
  limit = 100,
} = {}) => {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  params.set("status", status || "all");
  params.set("mode", mode || "all");
  params.set("card_scope", cardScope || "period");
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (q && q.trim()) params.set("q", q.trim());
  if (dateRange && dateRange.type !== "all") {
    if (dateRange.fromDate) params.set("date_from", dateRange.fromDate);
    if (dateRange.toDate) params.set("date_to", dateRange.toDate);
  }
  return request(`/api/collections?${params.toString()}`);
};

export const fetchCollectionPeriods = ({ q = "" } = {}) => {
  const params = new URLSearchParams();
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (q && q.trim()) params.set("q", q.trim());
  return request(`/api/collections/periods?${params.toString()}`);
};

export const settleOrderPayment = (orderId, payload) =>
  request(`/api/orders/${orderId}/settle-payment`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const fetchSamplesPaginated = ({
  q = "",
  status = "all",
  dateRange = null,
  page = 1,
  limit = 100,
} = {}) => {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  params.set("status", status || "all");
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (q && q.trim()) params.set("q", q.trim());
  if (dateRange && dateRange.type !== "all") {
    if (dateRange.fromDate) params.set("date_from", dateRange.fromDate);
    if (dateRange.toDate) params.set("date_to", dateRange.toDate);
  }
  return request(`/api/samples?${params.toString()}`);
};

// ==========================================
// Catalog & Statuses API
// ==========================================

export const fetchTestCatalog = (all = true) =>
  request(`/api/tests${all ? "?all=1" : ""}`);

export const fetchStatuses = () => request("/api/statuses");

export const fetchTest = (testId) => request(`/api/tests/${testId}`);

export const createTest = (data) =>
  request("/api/tests", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const updateTest = (testId, data) =>
  request(`/api/tests/${testId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });

export const updateTestSequence = (testId, sub_tests) =>
  request(`/api/tests/${testId}/sequence`, {
    method: "PUT",
    body: JSON.stringify({ sub_tests }),
  });

export const deleteTest = (testId) =>
  request(`/api/tests/${testId}`, {
    method: "DELETE",
  });

export const fetchPackages = (all = true) =>
  request(`/api/packages${all ? "?all=1" : ""}`);

export const createPackage = (data) =>
  request("/api/packages", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const updatePackage = (packageId, data) =>
  request(`/api/packages/${packageId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });

export const deletePackage = (packageId) =>
  request(`/api/packages/${packageId}`, {
    method: "DELETE",
  });

// ==========================================
// Diagnosis & Reporting API
// ==========================================

export const fetchDiagnosisOrders = () => request("/api/diagnosis/orders");

export const fetchDiagnosisOrdersPaginated = ({
  search = "",
  status = "all",
  dateRange = null,
  page = 1,
  limit = 100,
} = {}) => {
  const params = new URLSearchParams();
  params.set("paginated", "1");
  params.set("page", String(page));
  params.set("limit", String(limit));
  params.set("status", status || "all");
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (search && search.trim()) params.set("search", search.trim());
  if (dateRange && dateRange.type !== "all") {
    if (dateRange.fromDate) params.set("date_from", dateRange.fromDate);
    if (dateRange.toDate) params.set("date_to", dateRange.toDate);
  }
  return request(`/api/diagnosis/orders?${params.toString()}`);
};

export const fetchDiagnosisOrder = (orderId) =>
  request(`/api/diagnosis/orders/${orderId}`);

export const fetchDiagnosisByPatient = (patientId) =>
  request(`/api/diagnosis/patient/${patientId}`);

export const updateDiagnosisOrderResults = (orderId, resultsData) =>
  request(`/api/diagnosis/orders/${orderId}/results`, {
    method: "PUT",
    body: JSON.stringify(resultsData),
  });

export const syncDiagnosisOrderCatalogue = (orderId) =>
  request(`/api/diagnosis/orders/${orderId}/sync-catalogue`, {
    method: "POST",
  });

export const verifyDiagnosisOrder = (orderId) =>
  request(`/api/diagnosis/orders/${orderId}/verify`, {
    method: "POST",
  });

export const saveSubtestResult = (subtestId, resultData) =>
  request(`/api/order-subtests/${subtestId}/result`, {
    method: "PUT",
    body: JSON.stringify(resultData),
  });

// ==========================================
// Referring Doctors & Commission Ledger API
// ==========================================

export const fetchDoctors = (all = false) =>
  request(`/api/doctors${all ? "?all=1" : ""}`);

export const createDoctor = (payload) =>
  request("/api/doctors", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateDoctor = (doctorId, payload) =>
  request(`/api/doctors/${doctorId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });

export const deleteDoctor = (doctorId) =>
  request(`/api/doctors/${doctorId}`, {
    method: "DELETE",
  });

export const fetchDoctorCommissions = ({
  q = "",
  doctorId = "",
  dateRange = null,
} = {}) => {
  const params = new URLSearchParams();
  params.set("tz_offset", String(-new Date().getTimezoneOffset()));
  if (q && q.trim()) params.set("q", q.trim());
  if (doctorId) params.set("doctor_id", String(doctorId));
  if (dateRange && dateRange.type !== "all") {
    if (dateRange.fromDate) params.set("date_from", dateRange.fromDate);
    if (dateRange.toDate) params.set("date_to", dateRange.toDate);
  }
  return request(`/api/doctors/commissions?${params.toString()}`);
};

// ==========================================
// Laboratory Settings Persistence API
// ==========================================

export const fetchLabSettings = () => request("/api/settings/lab");

export const saveLabReportSettings = (reportConfig) =>
  request("/api/settings/report", {
    method: "PUT",
    body: JSON.stringify({ report_config: reportConfig }),
  });

export const saveLabReceiptSettings = (receiptConfig) =>
  request("/api/settings/receipt", {
    method: "PUT",
    body: JSON.stringify({ receipt_config: receiptConfig }),
  });

export const fetchLabUsers = () => request("/api/settings/users");

export const updateLabUserPassword = (userId, new_password) =>
  request(`/api/settings/users/${userId}/password`, {
    method: "PUT",
    body: JSON.stringify({ new_password }),
  });

export const createLabUser = (payload) =>
  request("/api/settings/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
