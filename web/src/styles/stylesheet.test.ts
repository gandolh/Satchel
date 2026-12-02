import { describe, expect, it } from "vitest";
import { DURATION_FAST_MS } from "../motion";
import { WIDE_QUERY } from "../polling";
import css from "./index.css?inline";

const FIXTURE = {
  cleared: ["bg-red-500", "text-sm", "rounded-xl", "shadow-md", "max-w-lg", "md:flex", "font-sans"],
  tokens: [
    "bg-surface",
    "text-muted",
    "text-small",
    "text-hero",
    "rounded-pill",
    "shadow-float",
    "w-list",
    "font-title",
    "motion-safe:press",
    "motion-safe:animate-bubble-in",
    "motion-safe:animate-bubble-arrive",
    "motion-safe:animate-tick-draw",
    "motion-safe:animate-fade-in",
    "motion-safe:animate-pill-in",
    "motion-safe:animate-pill-out",
  ],
  motion: ["--duration-fast", "--duration-base", "--ease-out", "--ease-in"],
};

function selector(name: string): RegExp {
  return new RegExp(`\\.${name.replace(":", "\\\\:")}(?![\\w-])`);
}

function rootRules(): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => (selectors ?? "").split(",").some((s) => ["html", ":root"].includes(s.trim())))
    .map(([, , body]) => body ?? "");
}

describe("styles/index.css", () => {
  it("generates nothing for Tailwind's cleared default scales", () => {
    for (const name of FIXTURE.cleared) expect(css, name).not.toMatch(selector(name));
  });

  it("generates the app's colour, type, radius, shadow, width and font tokens", () => {
    for (const name of FIXTURE.tokens) expect(css, name).toMatch(selector(name));
  });

  it("defines the motion tokens the keyframes and the press read", () => {
    for (const name of FIXTURE.motion) expect(css, name).toMatch(new RegExp(`${name}:`));
  });

  it("keeps the exit timer in step with --duration-fast, which the pill's exit animation reads", () => {
    expect(css).toMatch(new RegExp(`--duration-fast:\\s*${DURATION_FAST_MS}ms`));
  });

  it("keeps the 900px breakpoint in step with WIDE_QUERY, which the shell reads in JavaScript", () => {
    const px = /--breakpoint-wide:\s*(\d+)px/.exec(css)?.[1];
    expect(px).toBeDefined();
    expect(WIDE_QUERY).toBe(`(min-width: ${px}px)`);
  });

  it("keeps the 16px on body and leaves the root at the browser's size", () => {
    expect(css).toMatch(/--text-body:\s*1rem/);
    expect(css).toMatch(/body\s*\{[^}]*font-size:\s*var\(--text-body\)/);
    for (const body of rootRules()) expect(body).not.toMatch(/(^|;|\s)font-size:/);
  });
});
