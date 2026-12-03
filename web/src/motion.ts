import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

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

export const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
export const DURATION_BASE_MS = 200;

export type NavKind = "none" | "forward" | "back" | "pane";

const TAB_ROUTES = new Set(["chats", "settings"]);

export function navKind(from: string, to: string, wide: boolean): NavKind {
  if (from === to && from !== "thread") return "none";
  if (wide) return "pane";
  return (to === "chats" ? 0 : 1) < (from === "chats" ? 0 : 1) ? "back" : "forward";
}

export function keepsTabBar(from: string, to: string): boolean {
  return TAB_ROUTES.has(from) && TAB_ROUTES.has(to);
}

interface TransitionDocument {
  startViewTransition?: (update: () => void) => { finished: Promise<unknown> };
}

export function withTransition(update: () => void, kind: NavKind = "pane", tabs = false): void {
  const doc = document as unknown as TransitionDocument;
  if (kind === "none" || !motionOk() || typeof doc.startViewTransition !== "function") {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.nav = kind;
  if (tabs) root.dataset.navTabs = "";
  const clear = () => {
    delete root.dataset.nav;
    delete root.dataset.navTabs;
  };
  const transition = doc.startViewTransition(() => {
    flushSync(update);
  });
  transition.finished.then(clear, clear);
}

export function badgePops(before: number, after: number): boolean {
  return after > before;
}

export function movedKeys(before: readonly string[], after: readonly string[]): string[] {
  if (before.length === 0) return [];
  const was = new Map(before.map((key, index) => [key, index]));
  return after.filter((key, index) => was.has(key) && was.get(key) !== index);
}

export function slideRows(
  rows: ReadonlyMap<string, { animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => unknown }>,
  deltas: ReadonlyMap<string, number>,
): void {
  for (const [key, dy] of deltas) {
    rows.get(key)?.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
      duration: DURATION_BASE_MS,
      easing: EASE_OUT,
    });
  }
}
