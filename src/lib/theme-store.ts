"use client";

import { useSyncExternalStore } from "react";

export type ColorVersion = "blue" | "green";

const THEME_STORAGE_KEY = "jbn_color_version";
const THEME_EVENT = "jbn-theme-version-changed";

let currentVersion: ColorVersion = "blue";
let initialized = false;

function readVersion(): ColorVersion {
  if (typeof window === "undefined") return "blue";
  if (!initialized) {
    initialized = true;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const queryTheme = urlParams.get("theme");
      if (queryTheme === "green" || window.location.pathname.startsWith("/green")) {
        currentVersion = "green";
        return currentVersion;
      }
      if (queryTheme === "blue") {
        currentVersion = "blue";
        return currentVersion;
      }
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "green" || saved === "blue") {
        currentVersion = saved;
      }
    } catch {
      /* ignore */
    }
  }
  return currentVersion;
}

export function setColorVersion(version: ColorVersion) {
  currentVersion = version;
  initialized = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, version);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }
}

function subscribeTheme(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  function onStorage(e: StorageEvent) {
    if (e.key === THEME_STORAGE_KEY) {
      initialized = false;
      readVersion();
      listener();
    }
  }
  window.addEventListener(THEME_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useColorVersion(forcedDefault?: ColorVersion): [ColorVersion, (v: ColorVersion) => void] {
  const version = useSyncExternalStore(
    subscribeTheme,
    readVersion,
    () => forcedDefault ?? "blue",
  );
  return [version, setColorVersion];
}
