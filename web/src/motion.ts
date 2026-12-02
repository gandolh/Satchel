import { useEffect, useState } from "react";

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export const DURATION_FAST_MS = 120;

export function motionOk(): boolean {
  return !window.matchMedia(REDUCED_MOTION).matches;
}

export function jumpToBottom(el: Pick<Element, "scrollTo" | "scrollHeight">): void {
  el.scrollTo({ top: el.scrollHeight, behavior: motionOk() ? "smooth" : "auto" });
}

export type Presence = "hidden" | "shown" | "leaving";

export function nextPresence(current: Presence, show: boolean, motion: boolean): Presence {
  if (show) return "shown";
  if (current === "hidden" || !motion) return "hidden";
  return "leaving";
}

export function leaveAfter(ms: number, done: () => void): () => void {
  const timer = setTimeout(done, ms);
  return () => clearTimeout(timer);
}

export function usePresence(show: boolean, exitMs: number): Presence {
  const [presence, setPresence] = useState<Presence>(show ? "shown" : "hidden");
  const next = nextPresence(presence, show, motionOk());
  if (next !== presence) setPresence(next);
  useEffect(() => {
    if (next !== "leaving") return;
    return leaveAfter(exitMs, () => setPresence("hidden"));
  }, [next, exitMs]);
  return next;
}
