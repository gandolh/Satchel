import type { PushApp } from "../../vendor/push/push.js";
import { enablePush, subscriptionBody } from "../../vendor/push/push.js";
import { deletePushSubscription, getPushKey, savePushSubscription } from "../api";
import { appBase } from "../base";

/** What the push library needs of Satchel: where its service worker is registered, and the three calls. */
export const push: PushApp = {
  scope: appBase(),
  key: async () => (await getPushKey()).publicKey,
  save: (subscription) => savePushSubscription(subscription),
  delete: (endpoint) => deletePushSubscription(endpoint),
};

export interface SubscriptionLike {
  toJSON(): PushSubscriptionJSON;
}

export interface PushAccountDeps {
  current(): Promise<SubscriptionLike | null>;
  permission(): NotificationPermission;
  save: PushApp["save"];
}

export function shouldRebind(permission: NotificationPermission, subscription: unknown): boolean {
  return permission === "granted" && subscription !== null && subscription !== undefined;
}

async function currentSubscription(): Promise<SubscriptionLike | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration(push.scope);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const browserDeps: PushAccountDeps = {
  current: currentSubscription,
  permission: () => (typeof Notification === "undefined" ? "denied" : Notification.permission),
  save: push.save,
};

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

/** Whether this browser gets Satchel's notifications now. */
export async function hasPush(): Promise<boolean> {
  try {
    return shouldRebind(browserDeps.permission(), await browserDeps.current());
  } catch {
    return false;
  }
}

/**
 * "unsure": the browser can't say, or it has a subscription, and only the server's key tells whether that one is for
 * this server.
 */
export type DevicePush = "blocked" | "off" | "unsure";

/** What this browser knows about its notifications without the server. */
export async function readDevice(): Promise<DevicePush> {
  const permission = browserDeps.permission();
  if (permission === "denied") return "blocked";
  try {
    return shouldRebind(permission, await browserDeps.current()) ? "unsure" : "off";
  } catch {
    return "unsure";
  }
}

/** Subscribes this device again after `forgetPush`. Only for one that had notifications: it may ask for permission. */
export async function restorePush(): Promise<boolean> {
  try {
    return (await enablePush(push)) === "on";
  } catch {
    return false;
  }
}

/** "touched": a sign-out changed this device's notifications. "on": the switch shows them on. */
export type PushSignal = "touched" | "on";

const listeners = new Set<(signal: PushSignal) => void>();

export function sayPush(signal: PushSignal): void {
  for (const listener of listeners) listener(signal);
}

export function onPush(listener: (signal: PushSignal) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
