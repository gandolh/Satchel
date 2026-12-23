import type { PushPayload, SignInAgainPush } from "@satchel/shared";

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

const SIGN_IN_AGAIN: SignInAgainPush["kind"] = "sign-in-again";

function isSignInAgain(data: unknown): boolean {
  return (data as { kind?: unknown } | null)?.kind === SIGN_IN_AGAIN;
}

/** What the worker does with a push: a notification, unless that chat is on the screen with the focus. */
export async function showPush(
  data: unknown,
  base: string,
  windows: readonly WindowLike[],
  registration: Pick<ServiceWorkerRegistration, "showNotification">,
): Promise<void> {
  if (isSignInAgain(data)) {
    await registration.showNotification("Satchel", {
      body: "Sign in again to get notifications",
      tag: SIGN_IN_AGAIN,
      icon: `${base}pwa-192x192.png`,
      data: { path: base },
    });
    return;
  }
  const payload = parsePushPayload(data);
  if (payload === null) {
    // Not one of ours (a DevTools test push, say). Still show something: a
    // push that shows nothing counts against the site in Chrome and Safari.
    await registration.showNotification("Satchel", { body: "New message", tag: "satchel", data: { path: base } });
    return;
  }
  if (isShowingConversation(windows, base, payload.conversationId)) return;
  const { title, options } = notificationFor(payload, base);
  await registration.showNotification(title, options);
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
