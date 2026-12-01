/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { clickPath, isShowingConversation, notificationFor, parsePushPayload, windowForClick } from "./push/notify";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

const BASE = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

self.addEventListener("message", (event) => {
  if ((event.data as { type?: unknown } | null)?.type === "SKIP_WAITING") void self.skipWaiting();
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL(`${BASE}index.html`), {
    denylist: [/^\/satchel-api(\/|$)/, /^\/ward(-api)?(\/|$)/],
  }),
);

function windows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

function readJson(data: PushMessageData | null): unknown {
  try {
    return data?.json() as unknown;
  } catch {
    return null;
  }
}

async function showPush(data: PushMessageData | null): Promise<void> {
  const payload = parsePushPayload(readJson(data));
  if (payload === null) {
    // Not one of ours (a DevTools test push, say). Still show something: a
    // push that shows nothing counts against the site in Chrome and Safari.
    await self.registration.showNotification("Satchel", { body: "New message", tag: "satchel", data: { path: BASE } });
    return;
  }
  if (isShowingConversation(await windows(), BASE, payload.conversationId)) return;
  const { title, options } = notificationFor(payload, BASE);
  await self.registration.showNotification(title, options);
}

async function openChat(path: string): Promise<void> {
  const url = new URL(path, self.location.origin).href;
  const target = windowForClick(await windows(), BASE, path);
  if (target !== null) {
    try {
      const focused = await target.focus();
      if (new URL(focused.url).pathname !== path) await focused.navigate(url);
      return;
    } catch {
      // A window this worker doesn't control can't be navigated from here.
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener("push", (event) => {
  event.waitUntil(showPush(event.data));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openChat(clickPath(event.notification.data, BASE)));
});
