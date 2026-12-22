import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetPush } from "../../vendor/push/push.js";
import { push, rebindPushSubscription, shouldRebind, type PushAccountDeps, type SubscriptionLike } from "./account";

function subscription(): SubscriptionLike {
  return { toJSON: () => ({ endpoint: "https://push.example/abc", keys: { p256dh: "P", auth: "A" } }) };
}

function deps(over: Partial<PushAccountDeps> = {}): PushAccountDeps {
  return {
    current: async () => null,
    permission: () => "granted",
    save: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

afterEach(() => vi.useRealTimers());

describe("shouldRebind", () => {
  it("needs granted permission and a subscription", () => {
    expect(shouldRebind("granted", {})).toBe(true);
    expect(shouldRebind("granted", null)).toBe(false);
    expect(shouldRebind("default", {})).toBe(false);
    expect(shouldRebind("denied", {})).toBe(false);
  });
});

describe("forgetPush, as the sign-out calls it", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A device subscribed under Satchel's scope, or one that isn't. Returns whether it still is. */
  function device(subscribed: boolean) {
    const sub = { endpoint: "https://push.example/abc", unsubscribe: async () => !(subscribed = false) };
    const scope = "https://satchel.test/";
    vi.stubGlobal("location", { href: scope });
    const registration = { scope, pushManager: { getSubscription: async () => (subscribed ? sub : null) } };
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
    return () => subscribed;
  }

  it("deletes the endpoint on the server and unsubscribes", async () => {
    const subscribed = device(true);
    const deleted: string[] = [];
    await forgetPush({ scope: push.scope, delete: async (endpoint) => deleted.push(endpoint) });
    expect(deleted).toEqual(["https://push.example/abc"]);
    expect(subscribed()).toBe(false);
  });

  it("still unsubscribes when the server call fails, and never throws", async () => {
    const subscribed = device(true);
    await forgetPush({ scope: push.scope, delete: async () => Promise.reject(new Error("down")) });
    expect(subscribed()).toBe(false);
  });

  it("does nothing without a subscription", async () => {
    device(false);
    const deleted: string[] = [];
    await forgetPush({ scope: push.scope, delete: async (endpoint) => deleted.push(endpoint) });
    expect(deleted).toEqual([]);
  });

  it("returns after two seconds when the server hangs", async () => {
    vi.useFakeTimers();
    const subscribed = device(true);
    const done = forgetPush({ scope: push.scope, delete: () => new Promise(() => undefined) });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(done).resolves.toBeUndefined();
    expect(subscribed()).toBe(false);
  });
});

describe("rebindPushSubscription", () => {
  it("saves the existing subscription when granted", async () => {
    const d = deps({ current: async () => subscription() });
    await rebindPushSubscription(d);
    expect(d.save).toHaveBeenCalledWith({
      endpoint: "https://push.example/abc",
      expirationTime: null,
      keys: { p256dh: "P", auth: "A" },
    });
  });

  it("does nothing when not granted or nothing is subscribed", async () => {
    const a = deps({ permission: () => "default", current: async () => subscription() });
    await rebindPushSubscription(a);
    expect(a.save).not.toHaveBeenCalled();
    const b = deps();
    await rebindPushSubscription(b);
    expect(b.save).not.toHaveBeenCalled();
  });

  it("never throws", async () => {
    await expect(
      rebindPushSubscription(deps({ current: async () => Promise.reject(new Error("boom")) })),
    ).resolves.toBeUndefined();
  });
});
