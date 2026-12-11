import { useEffect } from "react";

function isEditableElement(target) {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

/**
 * Global LIMS keyboard shortcuts for rapid navigation and search focus.
 * - Alt+1..7 / Alt+S: Switch workspace modules
 * - Alt+N: New Patient Registration
 * - / : Focus the active page's search bar (when not typing in an input)
 * - ? : Toggle Keyboard Shortcuts help modal
 * - Escape: Close shortcuts modal or blur active input
 */
export function useKeyboardShortcuts({
  enabled = true,
  navigateTo,
  onToggleHelp,
  helpOpen = false,
} = {}) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;

    function handleKeyDown(event) {
      if (event.defaultPrevented) return;

      const key = (event.key || "").toLowerCase();
      const inInput = isEditableElement(event.target);

      // Escape: close help modal if open, or blur search input
      if (event.key === "Escape") {
        if (helpOpen) {
          event.preventDefault();
          onToggleHelp?.(false);
          return;
        }
        if (inInput && event.target instanceof HTMLElement) {
          event.target.blur();
        }
        return;
      }

      // ? (Shift + /) opens Keyboard Shortcuts modal when not typing
      if (!inInput && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === "?") {
        event.preventDefault();
        onToggleHelp?.((prev) => !prev);
        return;
      }

      // "/" focuses active search input when not typing
      if (!inInput && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === "/") {
        const searchEl = document.querySelector('[data-shortcut-search="true"]');
        if (searchEl instanceof HTMLElement) {
          event.preventDefault();
          searchEl.focus();
          if (searchEl instanceof HTMLInputElement) {
            searchEl.select();
          }
        }
        return;
      }

      // Alt + Key module navigation shortcuts (safe even while focused in inputs)
      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        const routeMap = {
          "1": "/",
          "2": "/patients",
          n: "/patients/new",
          "3": "/samples",
          "4": "/tests",
          "5": "/diagnosis",
          "6": "/collection",
          "7": "/doctors",
          s: "/settings",
        };
        const targetRoute = routeMap[key];
        if (targetRoute) {
          event.preventDefault();
          if (helpOpen) onToggleHelp?.(false);
          navigateTo?.(targetRoute);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, navigateTo, onToggleHelp, helpOpen]);
}
