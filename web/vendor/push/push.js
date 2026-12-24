// push 1.1.1, built from the libraries repository (packages/push/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: vendor a newer build over it.
const WORKER_WAIT_MS = 4000;
const SAVE_WAIT_MS = 4000;
const DELETE_WAIT_MS = 2000;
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
function isRegistrationFor(registration, scope) {
    return registration.scope === new URL(scope, location.href).href;
}
async function currentSubscription(scope) {
    if (!("serviceWorker" in navigator))
        return null;
    const registration = await navigator.serviceWorker.getRegistration(scope);
    if (registration === undefined || !isRegistrationFor(registration, scope))
        return null;
    return registration.pushManager.getSubscription();
}
async function succeedsWithin(ms, work) {
    let timer;
    const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), ms);
    });
    const done = (async () => work())().then(() => true, () => false);
    const succeeded = await Promise.race([done, late]);
    clearTimeout(timer);
    return succeeded;
}
/**
 * What a screen has to show about push in this browser. When it is on, the subscription is saved on the server again,
 * because the server may have forgotten it. Rejects with `key`'s own error when the server gives no key.
 */
async function readPushState(app) {
    const support = pushSupport(readEnvironment());
    if (support !== "ok")
        return support;
    const publicKey = await app.key();
    if (Notification.permission === "denied")
        return "blocked";
    const subscription = await currentSubscription(app.scope);
    if (Notification.permission !== "granted" || subscription === null)
        return "off";
    if (!sameKey(subscription.options.applicationServerKey, base64UrlToBytes(publicKey)))
        return "off";
    const body = subscriptionBody(subscription.toJSON());
    if (body === null)
        return "on-unsaved";
    return (await succeedsWithin(SAVE_WAIT_MS, () => app.save(body))) ? "on" : "on-unsaved";
}
/**
 * Asks for permission if it isn't granted yet, subscribes this browser and saves the subscription on the server. Call
 * it straight from the tap, with nothing awaited before it, or the browser may refuse to ask. When the save fails the
 * browser is unsubscribed again and the save's own error is thrown.
 */
async function enablePush(app) {
    const permission = Notification.permission === "granted" ? Notification.permission : await Notification.requestPermission();
    if (permission === "denied")
        return "blocked";
    if (permission === "default")
        return "dismissed";
    const publicKey = await app.key();
    const registration = await pushRegistration(app.scope, { registerUrl: app.registerUrl });
    if (registration === null || !isRegistrationFor(registration, app.scope))
        return "no-worker";
    const subscription = await subscribeWith(registration, publicKey);
    try {
        const body = subscriptionBody(subscription.toJSON());
        if (body === null)
            throw new Error("The browser's subscription has no keys.");
        await app.save(body);
    }
    catch (error) {
        await subscription.unsubscribe().catch(() => undefined);
        throw error;
    }
    return "on";
}
/**
 * Unsubscribes this browser, then tells the server. Rejects only when the browser can't unsubscribe, and then the
 * server isn't told: push is still on. A server that fails, or doesn't answer within two seconds, is ignored.
 */
async function disablePush(app) {
    const subscription = await currentSubscription(app.scope);
    if (subscription === null)
        return;
    const { endpoint } = subscription;
    await subscription.unsubscribe();
    await succeedsWithin(DELETE_WAIT_MS, () => app.delete(endpoint));
}
/**
 * Ends this browser's subscription when someone signs out. Await it before the session ends, because the server's
 * delete needs the session. Never throws, and takes at most two seconds.
 */
async function forgetPush(app) {
    await succeedsWithin(DELETE_WAIT_MS, async () => {
        const subscription = await currentSubscription(app.scope);
        if (subscription === null)
            return;
        await Promise.allSettled([subscription.unsubscribe(), app.delete(subscription.endpoint)]);
    });
}

export { base64UrlToBytes, disablePush, enablePush, forgetPush, isIos, pushRegistration, pushSupport, readEnvironment, readPushState, sameKey, subscribeWith, subscriptionBody };
