"use client";

import { useEffect, useId, useLayoutEffect, useSyncExternalStore } from "react";
import {
  isThemePreference,
  resolveThemePreference,
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme-preference";

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function applyThemePreference(preference: ThemePreference): void {
  const resolved = resolveThemePreference(
    preference,
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  document.documentElement.setAttribute("data-theme", resolved);
}

function subscribeToPreference(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getPreferenceSnapshot(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function getServerPreferenceSnapshot(): ThemePreference {
  return "system";
}

export function ThemeControl() {
  const groupId = useId();
  const preference = useSyncExternalStore(
    subscribeToPreference,
    getPreferenceSnapshot,
    getServerPreferenceSnapshot,
  );

  // Re-assert the inline-script theme after hydration / dev remounts, where
  // React resets <html> attributes it manages. Runs before paint.
  useLayoutEffect(() => {
    applyThemePreference(getPreferenceSnapshot());
  }, [preference]);

  // Keep the resolved theme in sync with the OS when following "System".
  useEffect(() => {
    if (preference !== "system") {
      return;
    }
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyThemePreference("system");
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, [preference]);

  function selectTheme(next: ThemePreference): void {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage may be unavailable; the theme still applies for this visit.
    }
    applyThemePreference(next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  return (
    <fieldset>
      <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
        Theme
      </legend>
      <div className="mt-2 flex rounded-lg border border-border bg-background p-0.5">
        {OPTIONS.map((option) => (
          <label key={option.value} className="flex-1 cursor-pointer">
            <input
              type="radio"
              name={groupId}
              value={option.value}
              checked={preference === option.value}
              onChange={() => selectTheme(option.value)}
              className="peer sr-only"
            />
            <span className="block rounded-md px-2 py-1 text-center text-sm font-medium text-text-muted transition-colors peer-checked:bg-surface-muted peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:outline-none">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
