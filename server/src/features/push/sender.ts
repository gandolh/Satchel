import webpush, { type RequestOptions, type SendResult } from "web-push";
import type { VapidKeys } from "../../config.js";

export const PUSH_TTL_SECONDS = 24 * 60 * 60;
export const PUSH_TIMEOUT_MS = 10_000;

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export type SendPush = (target: PushTarget, payload: string) => Promise<void>;

type SendNotification = (subscription: PushTarget, payload: string, options: RequestOptions) => Promise<SendResult>;

export function webPushSender(
  vapid: VapidKeys,
  sendNotification: SendNotification = webpush.sendNotification,
): SendPush {
  const options: RequestOptions = {
    vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
    TTL: PUSH_TTL_SECONDS,
    urgency: "normal",
    timeout: PUSH_TIMEOUT_MS,
  };
  return async (target, payload) => {
    await sendNotification(target, payload, options);
  };
}
