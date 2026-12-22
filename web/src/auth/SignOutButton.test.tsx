// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { configureAuth } from "../../vendor/ward/ward-auth-react.js";
import { drafts } from "../thread/drafts";
import { SignOutButton } from "./AuthGate";

beforeAll(() => configureAuth({ basePath: "/auth" }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function pressSignOut(status: number) {
  const fetch = vi.fn(async () => Response.json(status === 200 ? {} : { error: "internal" }, { status }));
  vi.stubGlobal("fetch", fetch);
  drafts.save("ana", "c1", "private");
  render(createElement(SignOutButton));
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await screen.findByRole("button", { name: "Sign out" });
}

/** The answer to the sign-out is lost. The server may have ended the session all the same. */
async function pressSignOutUnanswered(session: "over" | "still on") {
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/auth/logout")) throw new TypeError("Failed to fetch");
    return session === "over"
      ? Response.json({ error: { code: "unauthorized", message: "Sign in." } }, { status: 401 })
      : Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
  });
  vi.stubGlobal("fetch", fetch);
  drafts.load("ana", "c1");
  drafts.save("ana", "c1", "private");
  sessionStorage.setItem("satchel:unsent:ana:c1", "[]");
  render(createElement(SignOutButton));
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(1));
  await screen.findByRole("button", { name: "Sign out" });
}

describe("the Sign out button", () => {
  it("deletes what wasn't sent when the answer is lost and the session is over", async () => {
    await pressSignOutUnanswered("over");
    await waitFor(() => expect(sessionStorage.getItem("satchel:unsent:ana:c1")).toBeNull());
    expect(drafts.load("ana", "c1")).toBe("");
  });

  it("keeps it when the answer is lost and the session still lives", async () => {
    await pressSignOutUnanswered("still on");
    expect(drafts.load("ana", "c1")).toBe("private");
  });

  it("deletes the half-typed messages", async () => {
    await pressSignOut(200);
    await waitFor(() => expect(drafts.load("ana", "c1")).toBe(""));
  });

  it("keeps them when the sign-out didn't happen", async () => {
    await pressSignOut(500);
    expect(drafts.load("ana", "c1")).toBe("private");
  });
});
