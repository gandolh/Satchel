// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { drafts } from "../thread/drafts";
import { SignInMethods } from "./SignInMethods";

const ANA = { id: "ana", username: "ana", displayName: "Ana", hasPassword: true };

type Origin = "ward" | "password";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

/** Ana's settings, with a half-typed message in the tab. A session that began with Ward ends when Ward is unlinked. */
async function openSettings(origin: Origin, refused = false) {
  const answers: Record<string, unknown> = {
    "/auth/session": { user: ANA, session: { origin }, ward: { enabled: true, linked: true } },
    "/auth/ward/logout": { url: null },
    "/auth/ward/unlink": { signedOut: origin === "ward" },
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
    refused && init.method === "POST"
      ? Response.json({ error: "invalid_credentials" }, { status: 401 })
      : Response.json(answers[url]),
  );
  configureAuth({ basePath: "/auth" });
  drafts.load("ana", "c1");
  drafts.save("ana", "c1", "private");
  render(createElement(SignInMethods));
  await screen.findByText("A Ward account is linked to this one.");
}

async function unlinkWard() {
  await userEvent.click(screen.getByRole("button", { name: "Unlink Ward" }));
  await userEvent.type(screen.getAllByLabelText("Current password").at(-1) as HTMLElement, "secret");
  await userEvent.click(screen.getByRole("button", { name: "Unlink Ward" }));
}

describe("a half-typed message", () => {
  it("is deleted by Sign out of Ward too", async () => {
    await openSettings("ward");
    await userEvent.click(screen.getByRole("button", { name: "Sign out of Ward too" }));
    await waitFor(() => expect(getAuthClient().getState().status).toBe("signed_out"));
    expect(drafts.load("ana", "c1")).toBe("");
  });

  it("is deleted when unlinking Ward ends the session", async () => {
    await openSettings("ward");
    await unlinkWard();
    await waitFor(() => expect(getAuthClient().getState().status).toBe("signed_out"));
    expect(drafts.load("ana", "c1")).toBe("");
  });

  it("stays when unlinking Ward leaves the session alone", async () => {
    await openSettings("password");
    await unlinkWard();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull());
    expect(getAuthClient().getState().status).toBe("signed_in");
    expect(drafts.load("ana", "c1")).toBe("private");
  });

  it("is deleted when the answer to the unlinking is lost and the session is over", async () => {
    await openSettings("ward");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method === "POST") throw new TypeError("Failed to fetch");
      return url.endsWith("/me")
        ? Response.json({ error: { code: "unauthorized", message: "Sign in." } }, { status: 401 })
        : Response.json({ user: null, session: null, ward: { enabled: true, linked: false } });
    });
    await unlinkWard();
    await waitFor(() => expect(getAuthClient().getState().status).toBe("signed_out"));
    expect(drafts.load("ana", "c1")).toBe("");
  });

  const refusal = (reason?: string) => ({ ward: { enabled: true, linked: false }, ...(reason && { reason }) });

  /** The server refuses Ana's session, for `reason`. A lost answer rejects, where a refused one says "unauthorized". */
  function refuseTheSession(reason: string | undefined, answer: "lost" | "refused") {
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method === "POST" && answer === "lost") throw new TypeError("Failed to fetch");
      if (url.endsWith("/auth/session")) return Response.json({ user: null, session: null, ...refusal(reason) });
      return Response.json({ error: "unauthorized", reason }, { status: 401 });
    });
  }

  /** Until the session check has said why, and what waits for its answer is done. */
  async function sessionRefused(reason: string | undefined) {
    await waitFor(() => expect(getAuthClient().getState()).toEqual({ status: "signed_out", ...refusal(reason) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const actions = {
    "Unlink Ward": unlinkWard,
    "Sign out of Ward too": () => userEvent.click(screen.getByRole("button", { name: "Sign out of Ward too" })),
  };

  describe.each(Object.keys(actions) as (keyof typeof actions)[])("after %s", (action) => {
    it.each(["ward_unavailable", "ward_misconfigured", "session_check_failed"])(
      "stays while the server keeps the session but refuses it: %s",
      async (reason) => {
        await openSettings("ward");
        refuseTheSession(reason, "refused");
        await actions[action]();
        await sessionRefused(reason);
        expect(drafts.load("ana", "c1")).toBe("private");
      },
    );

    it.each([undefined, "ward_session_ended"])("is deleted when the session is over: %s", async (reason) => {
      await openSettings("ward");
      refuseTheSession(reason, "lost");
      await actions[action]();
      await sessionRefused(reason);
      expect(drafts.load("ana", "c1")).toBe("");
    });
  });

  it("stays when the password is refused", async () => {
    await openSettings("ward", true);
    await unlinkWard();
    await screen.findByText("That isn't your current password.");
    expect(drafts.load("ana", "c1")).toBe("private");
  });
});
