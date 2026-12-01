import type { PushPayload } from "@satchel/shared";

export interface WindowLike {
  url: string;
  focused: boolean;
}

export function conversationPath(base: string, conversationId: string): string {
  return `${base}c/${encodeURIComponent(conversationId)}`;
}

export function parsePushPayload(data: unknown): PushPayload | null {
  if (typeof data !== "object" || data === null) return null;
  const { conversationId, title, body } = data as Record<string, unknown>;
  if (typeof conversationId !== "string" || conversationId === "") return null;
  if (typeof title !== "string" || typeof body !== "string") return null;
  return { conversationId, title, body };
}

// Not URL.canParse: Safari only has it from 17, and iOS 16.4 to 16.7 has web push.
function pathnameOf(url: string): string | null {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

export function isShowingConversation(windows: readonly WindowLike[], base: string, conversationId: string): boolean {
  const path = conversationPath(base, conversationId);
  return windows.some((window) => window.focused && pathnameOf(window.url) === path);
}

export type SatchelNotificationOptions = NotificationOptions & { renotify?: boolean; data: NotificationData };

export interface NotificationData {
  conversationId: string;
  path: string;
}

export function notificationFor(
  payload: PushPayload,
  base: string,
): { title: string; options: SatchelNotificationOptions } {
  return {
    title: payload.title,
    options: {
      body: payload.body,
      tag: payload.conversationId,
      renotify: true,
      icon: `${base}pwa-192x192.png`,
      data: { conversationId: payload.conversationId, path: conversationPath(base, payload.conversationId) },
    },
  };
}

export function clickPath(data: unknown, base: string): string {
  const path = (data as Partial<NotificationData> | null)?.path;
  return typeof path === "string" && path.startsWith(base) ? path : base;
}

export function windowForClick<T extends WindowLike>(windows: readonly T[], base: string, path: string): T | null {
  const inApp = windows.filter((window) => pathnameOf(window.url)?.startsWith(base));
  return (
    inApp.find((window) => pathnameOf(window.url) === path) ??
    inApp.find((window) => window.focused) ??
    inApp[0] ??
    null
  );
}
