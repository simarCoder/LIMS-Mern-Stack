import { useState, useEffect, useCallback } from "react";
import { authLogin, authLogout, authMe } from "../services/api";

const USER_STORAGE_KEY = "lims_user_session";

function getStoredUser() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setStoredUser(user) {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function useAuth() {
  const [user, setUser] = useState(getStoredUser);
  const [loading, setLoading] = useState(() => !getStoredUser());
  const [authError, setAuthError] = useState("");

  // Validate session on mount / background verification
  useEffect(() => {
    let active = true;

    authMe()
      .then((data) => {
        if (active && data?.user) {
          setUser(data.user);
          setStoredUser(data.user);
        }
      })
      .catch((err) => {
        if (active) {
          // If server explicitly responds 401 Unauthorized, clear cached session
          if (err?.status === 401) {
            setUser(null);
            setStoredUser(null);
          }
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null);
      setStoredUser(null);
      setAuthError("Your session has expired. Please sign in again.");
    }
    window.addEventListener("lims:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("lims:unauthorized", handleUnauthorized);
  }, []);

  const login = useCallback(async (labCode, username, password) => {
    setAuthError("");
    try {
      const res = await authLogin(labCode, username, password);
      if (res?.user) {
        setUser(res.user);
        setStoredUser(res.user);
        return res.user;
      }
      throw new Error("Login failed. No user profile returned.");
    } catch (err) {
      setAuthError(err.message || "Failed to sign in. Please verify credentials.");
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authLogout();
    } catch {
      // Ignored during client-side logout
    } finally {
      setUser(null);
      setStoredUser(null);
    }
  }, []);

  return {
    user,
    isAuthenticated: Boolean(user),
    loading,
    authError,
    setAuthError,
    login,
    logout,
  };
}
