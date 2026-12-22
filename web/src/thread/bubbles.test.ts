import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PendingBubble } from "./bubbles";
import type { PendingMessage } from "./model";

function draw(status: PendingMessage["status"]): string {
  const bubble: PendingMessage = { clientId: "a", text: "hello", status, error: undefined };
  return renderToStaticMarkup(
    createElement(PendingBubble, { bubble, corners: "", onRetry: () => {}, onDelete: () => {} }),
  );
}

describe("an unsent bubble", () => {
  it("offers Delete for a refused message alone", () => {
    expect(draw("rejected")).toContain(">Delete</button>");
    expect(draw("failed")).not.toContain("Delete");
    expect(draw("sending")).not.toContain("Delete");
  });
});
