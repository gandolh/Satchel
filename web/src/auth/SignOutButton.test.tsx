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
  localStorage.clear();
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

describe("the Sign out button", () => {
  it("deletes the half-typed messages", async () => {
    await pressSignOut(200);
    await waitFor(() => expect(drafts.load("ana", "c1")).toBe(""));
  });

  it("keeps them when the sign-out didn't happen", async () => {
    await pressSignOut(500);
    expect(drafts.load("ana", "c1")).toBe("private");
  });
});
