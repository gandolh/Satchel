// push 1.1.1, built from the libraries repository (packages/push/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: vendor a newer build over it.
/** How long a whole send may take, the push service's answer included, in milliseconds. */
const PUSH_TIMEOUT_MS = 10_000;
const GONE = new Set([404, 410]);
function statusOf(error) {
    const status = error?.statusCode;
    return typeof status === "number" ? status : undefined;
}
/**
 * A `SendPush` that calls `sendNotification` with the VAPID keys, the TTL, the urgency and the timeout. A send that has
 * not ended after the timeout rejects.
 */
function webPushSender(vapid, options) {
    const vapidDetails = { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey };
    const timeout = options.timeoutMs ?? PUSH_TIMEOUT_MS;
    return async (target, payload, ttlSeconds) => {
        let timer;
        const limit = new Promise((_resolve, reject) => {
            timer = setTimeout(() => reject(new Error(`the push service gave no whole answer in ${timeout} ms`)), timeout);
        });
        try {
            const request = options.sendNotification(target, payload, {
                vapidDetails,
                TTL: ttlSeconds ?? options.ttlSeconds,
                urgency: options.urgency,
                timeout,
            });
            await Promise.race([request, limit]);
        }
        finally {
            clearTimeout(timer);
        }
    };
}
async function deliverPush(send, target, payload, ttlSeconds) {
    try {
        if (ttlSeconds === undefined)
            await send(target, payload);
        else
            await send(target, payload, ttlSeconds);
        return { kind: "sent" };
    }
    catch (error) {
        const statusCode = statusOf(error);
        if (statusCode !== undefined && GONE.has(statusCode))
            return { kind: "gone", statusCode };
        return { kind: "failed", statusCode, reason: error instanceof Error ? error.message : String(error) };
    }
}
/** The push service's host from an endpoint, or `unknown` when the endpoint is not a URL. */
function pushServiceOf(endpoint) {
    return URL.canParse(endpoint) ? new URL(endpoint).host : "unknown";
}

export { PUSH_TIMEOUT_MS, deliverPush, pushServiceOf, webPushSender };
