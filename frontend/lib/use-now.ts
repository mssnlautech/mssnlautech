"use client";

import { useSyncExternalStore } from "react";

// A once-per-second clock shared by every countdown on the page.
function subscribe(onTick: () => void) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}
const getSnapshot = () => Math.floor(Date.now() / 1000);
const getServerSnapshot = () => null;

/**
 * The current time, ticking every second. Returns null during server rendering and
 * hydration, so time-dependent text never causes a hydration mismatch.
 */
export function useNow() {
  const seconds = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return seconds === null ? null : new Date(seconds * 1000);
}
