// push 1.0.0, built from the libraries repository (packages/push/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: vendor a newer build over it.
/** Whether this browser can take a push, and if not, what the user can do about it. */
type PushSupport = "ok"
/** An iPhone or iPad in a Safari tab: push needs the app on the Home Screen. */
 | "ios-home-screen"
/** On the Home Screen, but an iOS older than 16.4, which has no web push. */
 | "ios-update" | "unsupported";
/** What `pushSupport` reads about the browser; `readEnvironment` fills it in. */
interface PushEnvironment {
    userAgent: string;
    platform: string;
    maxTouchPoints: number;
    /** Running as an installed app (`display-mode: standalone`, or iOS's `navigator.standalone`). */
    standalone: boolean;
    serviceWorker: boolean;
    pushManager: boolean;
    notification: boolean;
}
/** A subscription as the app's server takes it: the endpoint, its expiry and both keys. */
interface PushSubscriptionBody {
    endpoint: string;
    expirationTime: number | null;
    keys: {
        p256dh: string;
        auth: string;
    };
}
/** How `pushRegistration` finds the worker. */
interface PushRegistrationOptions {
    /** The worker's URL, registered for the scope first when no registration exists. Without it nothing is registered. */
    registerUrl?: string;
    /** How long to wait for an active worker before giving up, in milliseconds. 4000 by default. */
    waitMs?: number;
}
/** True on an iPhone, an iPod, and an iPad, including an iPad that says it is a Mac. */
declare function isIos(env: Pick<PushEnvironment, "userAgent" | "platform" | "maxTouchPoints">): boolean;
/** Whether this browser can take a push, from what `readEnvironment` saw. */
declare function pushSupport(env: PushEnvironment): PushSupport;
/** Reads the browser's user agent, installed state and push features. */
declare function readEnvironment(): PushEnvironment;
/** The bytes of a base64url string, padded or not, such as a VAPID public key. */
declare function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer>;
/** True when a subscription's application server key is this key. */
declare function sameKey(current: ArrayBuffer | null, key: Uint8Array): boolean;
/** The subscription as the app's server takes it, or null when the endpoint or a key is missing. */
declare function subscriptionBody(json: PushSubscriptionJSON): PushSubscriptionBody | null;
/**
 * The service worker registration for `scope` once it is active, or null when the browser has no service workers or
 * none is active within the wait.
 */
declare function pushRegistration(scope: string, options?: PushRegistrationOptions): Promise<ServiceWorkerRegistration | null>;
/**
 * The registration's push subscription for this public key: the existing one if it was made with the key, otherwise
 * a new one, after unsubscribing one made with another key.
 */
declare function subscribeWith(registration: ServiceWorkerRegistration, publicKey: string): Promise<PushSubscription>;

export { base64UrlToBytes, isIos, pushRegistration, pushSupport, readEnvironment, sameKey, subscribeWith, subscriptionBody };
export type { PushEnvironment, PushRegistrationOptions, PushSubscriptionBody, PushSupport };
