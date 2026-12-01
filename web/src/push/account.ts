import { deletePushSubscription, savePushSubscription } from "../api";
import { appBase } from "../base";
import { subscriptionBody } from "./subscription";

export const SIGN_OUT_PUSH_MS = 2000;
const DELETE_TIMEOUT_MS = 1500;

export interface SubscriptionLike {
  endpoint: string;
  toJSON(): PushSubscriptionJSON;
  unsubscribe(): Promise<boolean>;
}

export interface PushAccountDeps {
  current(): Promise<SubscriptionLike | null>;
  permission(): NotificationPermission;
  save: typeof savePushSubscription;
  forget(endpoint: string): Promise<unknown>;
}

export async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([promise.catch(() => undefined), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function shouldRebind(permission: NotificationPermission, subscription: unknown): boolean {
  return permission === "granted" && subscription !== null && subscription !== undefined;
}

async function currentSubscription(): Promise<SubscriptionLike | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration(appBase());
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const browserDeps: PushAccountDeps = {
  current: currentSubscription,
  permission: () => (typeof Notification === "undefined" ? "denied" : Notification.permission),
  save: savePushSubscription,
  forget: (endpoint) => deletePushSubscription(endpoint, { signal: AbortSignal.timeout(DELETE_TIMEOUT_MS) }),
};

export async function forgetPushSubscription(
  deps: PushAccountDeps = browserDeps,
  ms: number = SIGN_OUT_PUSH_MS,
): Promise<void> {
  await withDeadline(
    (async () => {
      const subscription = await deps.current();
      if (subscription === null) return;
      await Promise.allSettled([deps.forget(subscription.endpoint), subscription.unsubscribe()]);
    })(),
    ms,
  );
}

export async function rebindPushSubscription(deps: PushAccountDeps = browserDeps): Promise<void> {
  try {
    if (deps.permission() !== "granted") return;
    const subscription = await deps.current();
    if (!shouldRebind(deps.permission(), subscription) || subscription === null) return;
    const body = subscriptionBody(subscription.toJSON());
    if (body) await deps.save(body);
  } catch {
    // Not worth interrupting anything: Settings → Notifications saves it again.
  }
}
