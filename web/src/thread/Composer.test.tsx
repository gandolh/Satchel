// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Composer } from "./Composer";

const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });

/** Leaving a chat unmounts its composer. */
function open(conversationId: string, sharedText?: string) {
  cleanup();
  const onSend = vi.fn<(text: string) => void>();
  render(createElement(Composer, { account: "ana", conversationId, onSend, sharedText }));
  return onSend;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the composer's draft", () => {
  it("is there after another chat, and gone once it is sent", async () => {
    open("c1");
    await userEvent.type(field(), "half typed");
    open("c2");
    expect(field().value).toBe("");

    const onSend = open("c1");
    expect(field().value).toBe("half typed");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledWith("half typed");
    open("c1");
    expect(field().value).toBe("");
  });

  it("gives way to a shared text, and comes back after that is sent", async () => {
    open("c3");
    await userEvent.type(field(), "mine");
    const onSend = open("c3", "shared");
    expect(field().value).toBe("shared");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledWith("shared");
    expect(field().value).toBe("mine");
  });

  it("works with sessionStorage blocked", async () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const onSend = open("c4");
    await userEvent.type(field(), "hello{Enter}");
    expect(onSend).toHaveBeenCalledWith("hello");
    expect(field().value).toBe("");
  });
});
