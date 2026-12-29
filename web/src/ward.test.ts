import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthClient } from "../vendor/ward/ward-auth-react.js";
import { holdRequests, setPageAccount } from "./account-known";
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

describe("the account a request of the session client names", () => {
  const client = () => getAuthClient();
  const settle = () => new Promise<void>((done) => setTimeout(done, 0));
  /** Each request with the account it names, and the answer to every POST. */
  let sent: string[];
  let answer: () => Promise<Response>;

  beforeEach(() => {
    sent = [];
    answer = async () => Response.json({ error: "invalid_request" }, { status: 400 });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const named = new Headers(init.headers).get("x-satchel-account");
      sent.push(`${url.replace(`${AUTH_BASE_PATH}/`, "")} for ${named}`);
      if (init.method === "POST") return answer();
      return Response.json({ user: null, session: null, ward: { enabled: true, linked: false } });
    });
    setPageAccount("ana");
    setUpAuth();
  });
  afterEach(() => {
    setPageAccount(null);
    holdRequests(() => undefined);
    vi.unstubAllGlobals();
  });

  it.each([
    { path: "username", change: () => client().renameUser("anabel") },
    { path: "password", change: () => client().changePassword("old", "new") },
    { path: "logout", change: () => client().logout() },
    { path: "ward/set-password", change: () => client().setLocalPassword("new") },
    { path: "ward/link", change: () => client().startWardLink("old") },
    { path: "ward/unlink", change: () => client().unlinkWard("old") },
    { path: "ward/reauthenticate", change: () => client().startWardReauthentication() },
    { path: "ward/logout", change: () => client().signOutOfWard() },
  ])("is the page's for $path", async ({ path, change }) => {
    await change();
    expect(sent).toEqual([`${path} for ana`]);
  });

  it("is the one the request was made for, also when it goes out later", async () => {
    const known = Promise.withResolvers<void>();
    holdRequests(() => known.promise);
    const rename = client().renameUser("anabel");
    setPageAccount("bo");
    known.resolve();
    await rename;
    expect(sent).toEqual(["username for ana"]);
  });

  it("is nobody's for a sign-in on the sign-in page, and for the question who is signed in", async () => {
    setPageAccount(null);
    await client().login("ana", "a long password");
    setPageAccount("ana");
    await client().refresh();
    expect(sent).toEqual(["login for null", "session for null"]);
  });

  const refusal = (error: unknown) => async () => Response.json({ error }, { status: 409 });

  it("is refused as another's: who is signed in is asked before the refusal is handed on", async () => {
    answer = refusal({ code: "other_account", message: "Somebody else is signed in in this browser." });
    const rename = client().renameUser("anabel");
    let heardFirst: string | undefined;
    client().subscribe(() => (heardFirst ??= "who is signed in"));
    const result = await rename.finally(() => (heardFirst ??= "the refusal"));
    expect(result).toMatchObject({ ok: false, error: { status: 409 } });
    expect(sent).toEqual(["username for ana", "session for null"]);
    expect(heardFirst).toBe("who is signed in");
  });

  it("isn't in doubt after another 409, whose code the form gets", async () => {
    answer = refusal("username_taken");
    const result = await client().renameUser("bo");
    await settle();
    expect(result).toEqual({ ok: false, error: { code: "username_taken", status: 409 } });
    expect(sent).toEqual(["username for ana"]);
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
