import { useState, useEffect, useCallback, useRef } from "react";

const DEFAULT_SUCCESS_MS = 4500;
const DEFAULT_ERROR_MS = 6500;

/**
 * Manages feedback/toast banners with automatic timeout dismissal.
 * Success/info messages auto-clear after 4.5s; error messages after 6.5s.
 */
export function useFeedback({
  successDurationMs = DEFAULT_SUCCESS_MS,
  errorDurationMs = DEFAULT_ERROR_MS,
} = {}) {
  const [feedback, setFeedbackState] = useState({ type: "", message: "" });
  const timerRef = useRef(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearFeedback = useCallback(() => {
    clearTimer();
    setFeedbackState({ type: "", message: "" });
  }, [clearTimer]);

  const setFeedback = useCallback(
    (next) => {
      clearTimer();
      const normalized =
        next && typeof next === "object"
          ? { type: next.type || "", message: next.message || "" }
          : { type: "", message: "" };
      setFeedbackState(normalized);
    },
    [clearTimer]
  );

  useEffect(() => {
    clearTimer();
    if (!feedback.message) return undefined;

    const delay =
      feedback.type === "error" ? errorDurationMs : successDurationMs;
    timerRef.current = setTimeout(() => {
      setFeedbackState({ type: "", message: "" });
      timerRef.current = null;
    }, delay);

    return clearTimer;
  }, [feedback, successDurationMs, errorDurationMs, clearTimer]);

  return { feedback, setFeedback, clearFeedback };
}
