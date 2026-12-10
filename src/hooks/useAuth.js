import { useState, useEffect, useCallback } from "react";
import { authLogin, authLogout, authMe } from "../services/api";
import {
  clearAllLimsCache,
  getSessionUserCookie,
  isInactivityExpired,
  setSessionUserCookie,
  touchLimsActivity,
} from "../utils/limsCache";

export function useAuth() {
  const [user, setUser] = useState(() => getSessionUserCookie());
  const [loading, setLoading] = useState(() => !getSessionUserCookie());
  const [authError, setAuthError] = useState("");

  // Validate session on mount against server HttpOnly session cookie
  useEffect(() => {
    let active = true;

    if (isInactivityExpired()) {
      clearAllLimsCache();
      Promise.resolve().then(() => {
        if (active) {
          setUser(null);
          setLoading(false);
        }
      });
      return () => {
        active = false;
      };
    }

    authMe()
      .then((data) => {
        if (active && data?.user) {
          setUser(data.user);
          setSessionUserCookie(data.user);
        }
      })
      .catch((err) => {
        if (active && err?.status === 401) {
          clearAllLimsCache();
          setUser(null);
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

  // Listen for 401 Unauthorized responses from API client
  useEffect(() => {
    function handleUnauthorized() {
      clearAllLimsCache();
      setUser(null);
      setAuthError("Your session has expired after inactivity. Please sign in again.");
    }
    window.addEventListener("lims:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("lims:unauthorized", handleUnauthorized);
  }, []);

  // Track user interaction to refresh 6-hour cookies & enforce 6-hour inactivity logout
  useEffect(() => {
    if (!user) return undefined;

    function handleUserActivity() {
      if (isInactivityExpired()) {
        clearAllLimsCache();
        setUser(null);
        setAuthError("Session terminated after 6 hours of inactivity. Please sign in again.");
        void authLogout().catch(() => {});
        return;
      }
      touchLimsActivity();
    }

    const activityEvents = ["pointerdown", "keydown", "touchstart", "scroll"];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, handleUserActivity, { passive: true })
    );

    const checkInterval = setInterval(() => {
      if (isInactivityExpired()) {
        clearAllLimsCache();
        setUser(null);
        setAuthError("Session terminated after 6 hours of inactivity. Please sign in again.");
        void authLogout().catch(() => {});
      }
    }, 60 * 1000);

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        handleUserActivity();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      activityEvents.forEach((evt) =>
        window.removeEventListener(evt, handleUserActivity)
      );
      document.removeEventListener("visibilitychange", handleVisibility);
      clearInterval(checkInterval);
    };
  }, [user]);

  const login = useCallback(async (labCode, username, password) => {
    setAuthError("");
    try {
      const res = await authLogin(labCode, username, password);
      if (res?.user) {
        setUser(res.user);
        setSessionUserCookie(res.user);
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
      clearAllLimsCache();
      setUser(null);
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
