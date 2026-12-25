import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthClient } from "../vendor/ward/ward-auth-react.js";
import { holdRequests } from "./account-known";
import { AUTH_BASE_PATH, returnToFor, setUpAuth } from "./ward";

describe("AUTH_BASE_PATH", () => {
  it("is the plugin's routes under the API prefix the browser sees, where the cookie and Ward's callback live", () => {
    expect(AUTH_BASE_PATH).toBe("/satchel-api/auth");
  });
});

describe("returnToFor", () => {
  const base = "/satchel/";

  it("returns to the page the person was on, when it is under the app", () => {
    expect(returnToFor({ pathname: "/satchel/c/abc" }, base)).toBe("/satchel/c/abc");
    expect(returnToFor({ pathname: "/satchel/settings" }, base)).toBe("/satchel/settings");
  });

  it("falls back to the app's base for anything else", () => {
    expect(returnToFor({ pathname: "/elsewhere" }, base)).toBe(base);
    expect(returnToFor({ pathname: "//evil.example/satchel/" }, base)).toBe(base);
    expect(returnToFor({ pathname: "/satchel/a b" }, base)).toBe(base);
    expect(returnToFor({ pathname: `/satchel/${"x".repeat(600)}` }, base)).toBe(base);
  });
});

describe("while the page doesn't know whose cookie it is", () => {
  let sent: string[];
  let known: () => void;
  const client = () => getAuthClient();
  const settle = () => new Promise<void>((done) => setTimeout(done, 0));

  beforeEach(() => {
    sent = [];
    const answer = Promise.withResolvers<void>();
    known = answer.resolve;
    holdRequests(() => answer.promise);
    vi.stubGlobal("fetch", async (url: string) => {
      sent.push(url.replace(`${AUTH_BASE_PATH}/`, ""));
      return Response.json({ error: "invalid_request" }, { status: 400 });
    });
    setUpAuth();
  });
  afterEach(() => {
    holdRequests(() => undefined);
    vi.unstubAllGlobals();
  });

  it.each([
    { path: "username", change: () => client().renameUser("anabel") },
    { path: "password", change: () => client().changePassword("old", "new") },
    { path: "ward/set-password", change: () => client().setLocalPassword("new") },
    { path: "ward/link", change: () => client().startWardLink("old") },
    { path: "ward/unlink", change: () => client().unlinkWard("old") },
    { path: "ward/reauthenticate", change: () => client().startWardReauthentication() },
  ])("a request to $path waits, and the session check goes out past it", async ({ path, change }) => {
    void change();
    await settle();
    expect(sent).toEqual([]);
    await client().refresh();
    expect(sent).toEqual(["session"]);

    known();
    await settle();
    expect(sent).toEqual(["session", path]);
  });

  it("both sign-outs go at once", async () => {
    await client().logout();
    await client().signOutOfWard();
    expect(sent).toEqual(["logout", "ward/logout"]);
  });
});

describe("the session check", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Asks who is signed in, of a server that answers with `answer`, and waits the time limit out. */
  async function askOf(answer: (signal: AbortSignal | null | undefined) => Promise<Response>) {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => answer(init.signal));
    setUpAuth();
    const state = getAuthClient().refresh();
    await vi.advanceTimersByTimeAsync(10_000);
    return state;
  }

  it("gives up after 10 seconds, so the start screen doesn't stay on Loading", async () => {
    const silent = (signal: AbortSignal | null | undefined) =>
      new Promise<never>((_resolve, reject) => signal?.addEventListener("abort", () => reject(new TypeError("gone"))));
    await expect(askOf(silent)).resolves.toMatchObject({ status: "error", error: { code: "network" } });
  });

  it("gives up on an answer that stops halfway", async () => {
    const half = async (signal: AbortSignal | null | undefined) =>
      new Response(
        new ReadableStream({
          start: (controller) => signal?.addEventListener("abort", () => controller.error(new TypeError("gone"))),
        }),
      );
    await expect(askOf(half)).resolves.toMatchObject({ status: "error", error: { code: "network" } });
  });

  it("passes an answer on as it came", async () => {
    const session = { user: null, session: null, ward: { enabled: true, linked: false } };
    await expect(askOf(async () => Response.json(session))).resolves.toEqual({
      status: "signed_out",
      ward: { enabled: true, linked: false },
    });
  });
});
