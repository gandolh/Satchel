// push 1.1.1, built from the libraries repository (packages/push/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: vendor a newer build over it.
/** Where one device's pushes go: the push service's endpoint and the subscription's keys. */
interface PushTarget {
    endpoint: string;
    keys: {
        p256dh: string;
        auth: string;
    };
}
/** The app's VAPID identity. */
interface VapidKeys {
    subject: string;
    publicKey: string;
    privateKey: string;
}
/** How soon the push service should wake the device. */
type PushUrgency = "very-low" | "low" | "normal" | "high";
/** The options passed to `sendNotification`, exactly these four. */
interface PushRequestOptions {
    vapidDetails: VapidKeys;
    TTL: number;
    urgency: PushUrgency;
    timeout: number;
}
/** web-push's `sendNotification`, or a fake of it in a test. */
type SendNotification = (target: PushTarget, payload: string, options: PushRequestOptions) => Promise<unknown>;
/** Sends one push. `ttlSeconds` overrides the sender's TTL for this send. */
type SendPush = (target: PushTarget, payload: string, ttlSeconds?: number) => Promise<void>;
/** Sends one push with the TTL every send of the app names, as an app with a TTL per push writes it. */
type SendPushWithTtl = (target: PushTarget, payload: string, ttlSeconds: number) => Promise<void>;
/** What a sender passes to every send, beside the VAPID keys. */
interface WebPushSenderOptions {
    sendNotification: SendNotification;
    /** How long a push service keeps a push for a device that is off, unless a send says otherwise. */
    ttlSeconds: number;
    urgency: PushUrgency;
    /** How long a whole send may take, the push service's answer included. `PUSH_TIMEOUT_MS` by default. */
    timeoutMs?: number;
}
/** How one delivery ended: sent, gone (the device is no longer subscribed), or failed for another reason. */
type PushOutcome = {
    kind: "sent";
} | {
    kind: "gone";
    statusCode: number;
} | {
    kind: "failed";
    statusCode: number | undefined;
    reason: string;
};
/** How long a whole send may take, the push service's answer included, in milliseconds. */
declare const PUSH_TIMEOUT_MS = 10000;
/**
 * A `SendPush` that calls `sendNotification` with the VAPID keys, the TTL, the urgency and the timeout. A send that has
 * not ended after the timeout rejects.
 */
declare function webPushSender(vapid: VapidKeys, options: WebPushSenderOptions): SendPush;
/**
 * Sends one push and says how it ended. Never throws: a 404 or 410 from the push service is `gone`, any other error
 * `failed`. Forgetting the device and logging are the app's.
 */
declare function deliverPush(send: SendPush, target: PushTarget, payload: string, ttlSeconds?: number): Promise<PushOutcome>;
declare function deliverPush(send: SendPushWithTtl, target: PushTarget, payload: string, ttlSeconds: number): Promise<PushOutcome>;
/** The push service's host from an endpoint, or `unknown` when the endpoint is not a URL. */
declare function pushServiceOf(endpoint: string): string;

export { PUSH_TIMEOUT_MS, deliverPush, pushServiceOf, webPushSender };
export type { PushOutcome, PushRequestOptions, PushTarget, PushUrgency, SendNotification, SendPush, SendPushWithTtl, VapidKeys, WebPushSenderOptions };
