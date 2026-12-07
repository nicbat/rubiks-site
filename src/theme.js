import { createSubscriber } from "svelte/reactivity";

const STORAGE_KEY = "last-layer-theme";
const OPTIONS = ["system", "light", "dark"];
let preference = readPreference();
let initialized = false;
let notifyPreference;
const subscribePreference = createSubscriber((update) => {
  notifyPreference = update;
  return () => {
    notifyPreference = undefined;
  };
});

function readPreference() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return OPTIONS.includes(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

// The theme a preference resolves to. Without a browser (rendering views in
// tests) System means light.
export function resolveTheme(
  choice,
  systemDark = typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches,
) {
  return choice === "dark" || (choice === "system" && systemDark)
    ? "dark"
    : "light";
}

function applyTheme() {
  const dark = resolveTheme(preference) === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#111214" : "#ddd6c5");
  notifyPreference?.();
}

export function themePreference() {
  subscribePreference();
  return preference;
}

// The theme on show, following the system when the preference is System.
export function activeTheme() {
  subscribePreference();
  return resolveTheme(preference);
}

export function setThemePreference(next) {
  if (!OPTIONS.includes(next)) return;
  preference = next;
  let saved = true;
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    saved = false;
  }
  applyTheme();
  return saved;
}

export function initTheme() {
  if (initialized) return;
  initialized = true;
  applyTheme();
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", applyTheme);
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    preference = readPreference();
    applyTheme();
  });
}
