import { useMemo, useSyncExternalStore } from "react";
import { appBase } from "./base";

export type Route =
  { name: "chats" } | { name: "thread"; id: string } | { name: "settings" } | { name: "new" } | { name: "share" };

export const CHATS: Route = { name: "chats" };
export const SETTINGS: Route = { name: "settings" };
export const NEW_CHAT: Route = { name: "new" };
export const SHARE: Route = { name: "share" };

export function threadRoute(id: string): Route {
  return { name: "thread", id };
}

export function matchRoute(pathname: string, base: string = appBase()): Route {
  const root = base.replace(/\/+$/, "");
  if (pathname !== root && !pathname.startsWith(`${root}/`)) return CHATS;
  const rest = pathname.slice(root.length).replace(/^\/+/, "").replace(/\/$/, "");
  if (rest === "settings") return SETTINGS;
  if (rest === "new") return NEW_CHAT;
  if (rest === "share") return SHARE;
  const thread = /^c\/([^/]+)$/.exec(rest);
  if (thread?.[1]) {
    try {
      const id = decodeURIComponent(thread[1]);
      if (id.trim() !== "") return threadRoute(id);
    } catch {
      // A malformed escape is not a conversation id.
    }
  }
  return CHATS;
}

export function pathFor(route: Route, base: string = appBase()): string {
  switch (route.name) {
    case "chats":
      return base;
    case "settings":
      return `${base}settings`;
    case "new":
      return `${base}new`;
    case "share":
      return `${base}share`;
    case "thread":
      return `${base}c/${encodeURIComponent(route.id)}`;
  }
}

export function sameRoute(a: Route, b: Route): boolean {
  return a.name === b.name && (a.name !== "thread" || (b.name === "thread" && a.id === b.id));
}

const NAVIGATE_EVENT = "satchel:navigate";

interface HistoryState {
  satchelDepth?: number;
}

function depth(): number {
  const state = window.history.state as HistoryState | null;
  return typeof state?.satchelDepth === "number" ? state.satchelDepth : 0;
}

export function navigate(to: Route, options: { replace?: boolean } = {}): void {
  const path = pathFor(to);
  if (options.replace) {
    window.history.replaceState({ satchelDepth: depth() } satisfies HistoryState, "", path);
  } else {
    if (window.location.pathname === path) return;
    window.history.pushState({ satchelDepth: depth() + 1 } satisfies HistoryState, "", path);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function goBack(): void {
  if (depth() > 0) window.history.back();
  else navigate(CHATS, { replace: true });
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

function currentPathname(): string {
  return window.location.pathname;
}

export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, currentPathname);
  return useMemo(() => matchRoute(pathname), [pathname]);
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, currentPathname);
}
