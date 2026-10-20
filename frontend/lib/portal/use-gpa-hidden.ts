"use client";

import { useSyncExternalStore } from "react";

// Whether the member has hidden their GPA/CGPA (the eye toggle). Visible by default,
// remembered on this device, and shared by every GPA display on the page.

const STORAGE_KEY = "mssn:gpa-hidden";
const CHANGE_EVENT = "mssn:gpa-hidden-change";

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false; // storage blocked: fall back to visible
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setGpaHidden(hidden: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, hidden ? "1" : "0");
  } catch {
    // Not saved, but still applied for this page view below.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * true when the GPA should be masked. During server rendering and hydration it is
 * masked, so a member who hid their GPA never sees it flash on screen.
 */
export function useGpaHidden() {
  return useSyncExternalStore(subscribe, read, () => true);
}
