import { useMemo, useSyncExternalStore } from "react";
import { appBase } from "./base";
import { keepsTabBar, navKind, withTransition } from "./motion";
import { WIDE_QUERY } from "./polling";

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

interface HistoryState {
  satchelDepth?: number;
}

function depth(): number {
  const state = window.history.state as HistoryState | null;
  return typeof state?.satchelDepth === "number" ? state.satchelDepth : 0;
}

const listeners = new Set<() => void>();
let shownPath: string | undefined;
let listening = false;

function currentPathname(): string {
  shownPath ??= window.location.pathname;
  return shownPath;
}

function show(): void {
  shownPath = window.location.pathname;
  for (const listener of [...listeners]) listener();
}

function transitionTo(path: string, update: () => void): void {
  const from = matchRoute(currentPathname());
  const to = matchRoute(path);
  const wide = window.matchMedia(WIDE_QUERY).matches;
  withTransition(update, navKind(from.name, to.name, wide), keepsTabBar(from.name, to.name));
}

export function navigate(to: Route, options: { replace?: boolean; back?: boolean } = {}): void {
  const path = pathFor(to);
  if (options.replace) {
    window.history.replaceState({ satchelDepth: depth() } satisfies HistoryState, "", path);
    if (options.back) transitionTo(path, show);
    else show();
    return;
  }
  if (window.location.pathname === path) return;
  window.history.pushState({ satchelDepth: depth() + 1 } satisfies HistoryState, "", path);
  transitionTo(path, show);
}

export function goBack(): void {
  if (depth() > 0) window.history.back();
  else navigate(CHATS, { replace: true, back: true });
}

function onPopState(): void {
  transitionTo(window.location.pathname, show);
}

function subscribe(onChange: () => void): () => void {
  if (!listening) {
    window.addEventListener("popstate", onPopState);
    listening = true;
  }
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, currentPathname);
  return useMemo(() => matchRoute(pathname), [pathname]);
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, currentPathname);
}
