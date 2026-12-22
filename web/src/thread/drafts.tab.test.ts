// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { SIGNED_OUT_KEY } from "./drafts";

afterEach(() => vi.unstubAllGlobals());

describe("a sign-out in another tab", () => {
  it("has this tab ask for its session, so the older account's screen goes", async () => {
    let user: object | null = { id: "ana", username: "ana", hasPassword: true };
    vi.stubGlobal("fetch", async () =>
      Response.json({ user, session: user && { origin: "local" }, ward: { enabled: false, linked: false } }),
    );
    configureAuth({ basePath: "/auth" });
    await getAuthClient().refresh();
    expect(getAuthClient().getState().status).toBe("signed_in");

    user = null;
    window.dispatchEvent(new StorageEvent("storage", { key: SIGNED_OUT_KEY, newValue: "mark" }));
    await vi.waitFor(() => expect(getAuthClient().getState().status).toBe("signed_out"));
  });
});
