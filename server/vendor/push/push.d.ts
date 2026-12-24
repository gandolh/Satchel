// push 1.1.1, built from the libraries repository (packages/push/).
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
/** What a screen has to show about push in this browser. */
type PushState = Exclude<PushSupport, "ok">
/** Notifications are blocked: only the browser's own settings can allow them again. */
 | "blocked" | "off" | "on"
/** Subscribed in this browser, but the server didn't confirm the save, so it may not know the subscription. */
 | "on-unsaved";
/** How turning push on ended, when nothing failed. */
type PushEnableResult = "on"
/** The person said no, or notifications were blocked already. */
 | "blocked"
/** The browser's question was closed without an answer; it can be asked again. */
 | "dismissed"
/** No service worker for the scope was active in time, so there is nothing to subscribe with. */
 | "no-worker";
/** The app's side of push: its scope and its three calls to its own server. */
interface PushApp {
    /** The scope the app's service worker is registered with, such as `/app/`. */
    scope: string;
    /** The worker's URL, for `enablePush` to register when the scope has no registration. */
    registerUrl?: string;
    /** Asks the server for its VAPID public key, base64url. */
    key: () => Promise<string>;
    /** Tells the server to send to this subscription, for the person signed in. */
    save: (subscription: PushSubscriptionBody) => Promise<unknown>;
    /** Tells the server to forget the subscription with this endpoint. */
    delete: (endpoint: string) => Promise<unknown>;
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
/**
 * What a screen has to show about push in this browser. When it is on, the subscription is saved on the server again,
 * because the server may have forgotten it. Rejects with `key`'s own error when the server gives no key.
 */
declare function readPushState(app: Pick<PushApp, "scope" | "key" | "save">): Promise<PushState>;
/**
 * Asks for permission if it isn't granted yet, subscribes this browser and saves the subscription on the server. Call
 * it straight from the tap, with nothing awaited before it, or the browser may refuse to ask. When the save fails the
 * browser is unsubscribed again and the save's own error is thrown.
 */
declare function enablePush(app: Pick<PushApp, "scope" | "registerUrl" | "key" | "save">): Promise<PushEnableResult>;
/**
 * Unsubscribes this browser, then tells the server. Rejects only when the browser can't unsubscribe, and then the
 * server isn't told: push is still on. A server that fails, or doesn't answer within two seconds, is ignored.
 */
declare function disablePush(app: Pick<PushApp, "scope" | "delete">): Promise<void>;
/**
 * Ends this browser's subscription when someone signs out. Await it before the session ends, because the server's
 * delete needs the session. Never throws, and takes at most two seconds.
 */
declare function forgetPush(app: Pick<PushApp, "scope" | "delete">): Promise<void>;

export { base64UrlToBytes, disablePush, enablePush, forgetPush, isIos, pushRegistration, pushSupport, readEnvironment, readPushState, sameKey, subscribeWith, subscriptionBody };
export type { PushApp, PushEnableResult, PushEnvironment, PushRegistrationOptions, PushState, PushSubscriptionBody, PushSupport };
