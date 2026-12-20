// push 1.0.0, built from the libraries repository (packages/push/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: vendor a newer build over it.
const WORKER_WAIT_MS = 4000;
/** True on an iPhone, an iPod, and an iPad, including an iPad that says it is a Mac. */
function isIos(env) {
    return /iPad|iPhone|iPod/.test(env.userAgent) || (env.platform === "MacIntel" && env.maxTouchPoints > 1);
}
/** Whether this browser can take a push, from what `readEnvironment` saw. */
function pushSupport(env) {
    const capable = env.serviceWorker && env.pushManager && env.notification;
    if (isIos(env)) {
        if (!env.standalone)
            return "ios-home-screen";
        return capable ? "ok" : "ios-update";
    }
    return capable ? "ok" : "unsupported";
}
/** Reads the browser's user agent, installed state and push features. */
function readEnvironment() {
    const nav = navigator;
    return {
        userAgent: nav.userAgent,
        platform: nav.platform,
        maxTouchPoints: nav.maxTouchPoints,
        standalone: window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true,
        serviceWorker: "serviceWorker" in nav,
        pushManager: "PushManager" in window,
        notification: "Notification" in window,
    };
}
/** The bytes of a base64url string, padded or not, such as a VAPID public key. */
function base64UrlToBytes(value) {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1)
        bytes[i] = binary.charCodeAt(i);
    return bytes;
}
/** True when a subscription's application server key is this key. */
function sameKey(current, key) {
    if (current === null || current.byteLength !== key.byteLength)
        return false;
    const bytes = new Uint8Array(current);
    return bytes.every((byte, i) => byte === key[i]);
}
/** The subscription as the app's server takes it, or null when the endpoint or a key is missing. */
function subscriptionBody(json) {
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!json.endpoint || !p256dh || !auth)
        return null;
    return { endpoint: json.endpoint, expirationTime: json.expirationTime ?? null, keys: { p256dh, auth } };
}
/**
 * The service worker registration for `scope` once it is active, or null when the browser has no service workers or
 * none is active within the wait.
 */
async function pushRegistration(scope, options = {}) {
    if (!("serviceWorker" in navigator))
        return null;
    const existing = await navigator.serviceWorker.getRegistration(scope);
    if (existing?.active)
        return existing;
    if (existing === undefined && options.registerUrl !== undefined) {
        await navigator.serviceWorker.register(options.registerUrl, { scope });
    }
    const waitMs = options.waitMs ?? WORKER_WAIT_MS;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), waitMs));
    return Promise.race([navigator.serviceWorker.ready, timeout]);
}
/**
 * The registration's push subscription for this public key: the existing one if it was made with the key, otherwise
 * a new one, after unsubscribing one made with another key.
 */
async function subscribeWith(registration, publicKey) {
    const key = base64UrlToBytes(publicKey);
    const existing = await registration.pushManager.getSubscription();
    if (existing !== null) {
        if (sameKey(existing.options.applicationServerKey, key))
            return existing;
        await existing.unsubscribe();
    }
    return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

export { base64UrlToBytes, isIos, pushRegistration, pushSupport, readEnvironment, sameKey, subscribeWith, subscriptionBody };
