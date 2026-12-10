import { useEffect, useRef } from "react";
import { checkServerHealth } from "../services/api";

export const KEEP_ALIVE_INTERVAL_MS = 13 * 60 * 1000; // 13 minutes (under Render's 15m sleep threshold)

/**
 * Keeps the Render backend (and pooled DB) awake while the web app is open,
 * firing a lightweight non-credentialed /api/health ping every 13 minutes.
 * Because credentials are omitted and /api/health does not refresh auth sessions,
 * the 6-hour user inactivity timeout still triggers accurately.
 */
export function useKeepAlive(enabled = true) {
  const lastPingAtRef = useRef(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;

    let active = true;

    async function sendKeepAlive() {
      if (!active) return;
      lastPingAtRef.current = Date.now();
      await checkServerHealth();
    }

    // Record baseline timestamp on mount/login; interval fires every 13 minutes
    lastPingAtRef.current = Date.now();
    const intervalId = setInterval(() => {
      void sendKeepAlive();
    }, KEEP_ALIVE_INTERVAL_MS);

    // If browser throttled timers while tab was hidden, catch up when tab regains visibility
    function handleVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      const elapsed = Date.now() - lastPingAtRef.current;
      if (elapsed >= KEEP_ALIVE_INTERVAL_MS - 60 * 1000) {
        void sendKeepAlive();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled]);
}
