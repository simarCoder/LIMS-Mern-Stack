import { useState, useEffect, useCallback } from "react";

/**
 * Parse browser pathname into a structured route object.
 * Examples:
 *   /                     -> { page: "Dashboard", sub: null, id: null, path: "/" }
 *   /patients             -> { page: "Patients", sub: "list", id: null, path: "/patients" }
 *   /patients/new         -> { page: "Patients", sub: "new", id: null, path: "/patients/new" }
 *   /patients/12/edit     -> { page: "Patients", sub: "edit", id: 12, path: "/patients/12/edit" }
 *   /patients/12/receipt  -> { page: "Patients", sub: "receipt", id: 12, path: "/patients/12/receipt" }
 *   /tests                -> { page: "Tests", sub: null, id: null, path: "/tests" }
 *   /diagnosis            -> { page: "Diagnosis", sub: null, id: null, path: "/diagnosis" }
 */
export function parseRoute(rawUrl = (typeof window !== "undefined" ? window.location.pathname + window.location.search : "/")) {
  const [pathname = "/", searchStr = ""] = (rawUrl || "/").split("?");
  const clean = pathname.replace(/\/+$/, "") || "/";
  const segments = clean.split("/").filter(Boolean);
  const searchParams = new URLSearchParams(
    searchStr || (typeof window !== "undefined" ? window.location.search : "")
  );
  const query = Object.fromEntries(searchParams.entries());
  const baseRoute = {
    search: searchStr ? `?${searchStr}` : "",
    query,
  };

  if (segments.length === 0) {
    return { ...baseRoute, page: "Dashboard", sub: null, id: null, patientId: null, path: "/" };
  }

  const first = segments[0].toLowerCase();

  if (first === "patients") {
    if (segments.length === 1) {
      return { ...baseRoute, page: "Patients", sub: "list", id: null, patientId: null, path: "/patients" };
    }
    if (segments[1] === "new") {
      return { ...baseRoute, page: "Patients", sub: "new", id: null, patientId: null, path: "/patients/new" };
    }
    const id = parseInt(segments[1], 10);
    const action = segments[2] ? segments[2].toLowerCase() : null;
    if (!Number.isNaN(id)) {
      if (action === "edit") {
        return { ...baseRoute, page: "Patients", sub: "edit", id, patientId: null, path: `/patients/${id}/edit` };
      }
      if (action === "receipt") {
        return { ...baseRoute, page: "Patients", sub: "receipt", id, patientId: null, path: `/patients/${id}/receipt` };
      }
    }
    return { ...baseRoute, page: "Patients", sub: "list", id: null, patientId: null, path: "/patients" };
  }

  if (first === "diagnosis") {
    if (segments.length === 1) {
      return { ...baseRoute, page: "Diagnosis", sub: "list", id: null, patientId: null, path: "/diagnosis" };
    }
    if (segments[1] === "patient") {
      const patientId = parseInt(segments[2], 10);
      if (!Number.isNaN(patientId)) {
        return {
          ...baseRoute,
          page: "Diagnosis",
          sub: "patient",
          patientId,
          id: null,
          path: `/diagnosis/patient/${patientId}`,
        };
      }
    }
    const id = parseInt(segments[1], 10);
    const action = segments[2] ? segments[2].toLowerCase() : "entry";
    if (!Number.isNaN(id)) {
      if (action === "report") {
        return { ...baseRoute, page: "Diagnosis", sub: "report", id, patientId: null, path: `/diagnosis/${id}/report` };
      }
      return { ...baseRoute, page: "Diagnosis", sub: "entry", id, patientId: null, path: `/diagnosis/${id}` };
    }
    return { ...baseRoute, page: "Diagnosis", sub: "list", id: null, patientId: null, path: "/diagnosis" };
  }

  if (first === "tests") {
    const sub = segments[1] === "packages" ? "packages" : "tests";
    return {
      ...baseRoute,
      page: "Tests",
      sub,
      id: null,
      patientId: null,
      path: sub === "packages" ? "/tests/packages" : "/tests",
    };
  }

  if (first === "settings") {
    return {
      ...baseRoute,
      page: "Settings",
      sub: segments[1] || "report",
      id: null,
      patientId: null,
      path: clean,
    };
  }

  const moduleMap = {
    tests: "Tests",
    diagnosis: "Diagnosis",
    samples: "Samples",
    collection: "Collection",
    doctors: "Doctors",
    settings: "Settings",
    login: "Login",
  };

  if (moduleMap[first]) {
    return {
      ...baseRoute,
      page: moduleMap[first],
      sub: null,
      id: null,
      patientId: null,
      path: `/${first}`,
    };
  }

  return { ...baseRoute, page: "Dashboard", sub: null, id: null, patientId: null, path: "/" };
}

/**
 * Custom routing hook utilizing the browser's native History API.
 * Provides synchronized browser Back & Forward button navigation.
 */
export function useRouting() {
  const [route, setRoute] = useState(() =>
    parseRoute(window.location.pathname + window.location.search)
  );

  useEffect(() => {
    function handlePopState() {
      setRoute(parseRoute(window.location.pathname + window.location.search));
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigateTo = useCallback((targetPath, replace = false) => {
    const target = targetPath.startsWith("/") ? targetPath : `/${targetPath}`;
    const currentFull = window.location.pathname + window.location.search;
    if (currentFull !== target) {
      if (replace) {
        window.history.replaceState({}, "", target);
      } else {
        window.history.pushState({}, "", target);
      }
    }
    setRoute(parseRoute(target));
  }, []);

  return {
    route,
    navigateTo,
    page: route.page,
    sub: route.sub,
    id: route.id,
    patientId: route.patientId,
  };
}
