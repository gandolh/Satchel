import { describe, expect, it } from "vitest";
import { DURATION_FAST_MS, EASE_OUT } from "../motion";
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
    "motion-safe:animate-tab-pill-in",
    "motion-safe:animate-badge-pop",
  ],
  motion: ["--duration-fast", "--duration-base", "--ease-out", "--ease-in", "--ease-nav"],
};

function selector(name: string): RegExp {
  return new RegExp(`\\.${name.replace(":", "\\\\:")}(?![\\w-])`);
}

function rootRules(): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => (selectors ?? "").split(",").some((s) => ["html", ":root"].includes(s.trim())))
    .map(([, , body]) => body ?? "");
}

function reducedMotionRule(): string {
  const rule = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{([^{}]*)\}/.exec(
    css,
  );
  expect(rule, "the reduced-motion rule for every element").not.toBeNull();
  return rule?.[1] ?? "";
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

  it("keeps the slide on the nav easing and the pane crossfade on the ease-out the script shares", () => {
    expect(css).toMatch(/--ease-nav:\s*cubic-bezier\(0\.32, 0\.72, 0, 1\)/);
    expect(css).toContain(`--ease-out: ${EASE_OUT}`);
    expect(css).toMatch(/\[data-nav="forward"\]::view-transition-new\(root\)\s*\{[^}]*280ms var\(--ease-nav\)/);
    expect(css).toMatch(/\[data-nav="back"\]::view-transition-old\(root\)\s*\{[^}]*240ms var\(--ease-nav\)/);
    expect(css).toMatch(/\[data-nav="pane"\]::view-transition-new\(pane\)\s*\{[^}]*140ms var\(--ease-out\)/);
  });

  it("drops every transition under reduced motion, so layout lands in the frame it changes", () => {
    const body = reducedMotionRule();
    expect(body).toMatch(/(^|;|\s)transition:\s*none\s*!important/);
    expect(body).not.toMatch(/transition-duration/);
  });

  it("keeps animations ending under reduced motion, since the thread's entrances wait for animationend", () => {
    expect(reducedMotionRule()).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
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
