import type { ReactNode } from "react";

export type TextPart = { text: string; href?: undefined } | { text: string; href: string };

const ADDRESS = /\bhttps?:\/\/[^\s<>"'`]+/gi;
const SENTENCE_END = ".,;:!?";
const OPENER_OF: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

function trimAddress(candidate: string): string {
  let address = candidate;
  while (address.length > 0) {
    const last = address.slice(-1);
    const opener = OPENER_OF[last];
    if (opener !== undefined) {
      if (count(address, opener) >= count(address, last)) break;
    } else if (!SENTENCE_END.includes(last)) break;
    address = address.slice(0, -1);
  }
  return address;
}

function count(text: string, char: string): number {
  let found = 0;
  for (const each of text) if (each === char) found += 1;
  return found;
}

function safeHref(address: string): string | null {
  try {
    const url = new URL(address);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function findLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let plainFrom = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const start = match.index;
    const address = trimAddress(match[0]);
    const href = safeHref(address);
    if (href === null) continue;
    if (start > plainFrom) parts.push({ text: text.slice(plainFrom, start) });
    parts.push({ text: address, href });
    plainFrom = start + address.length;
  }
  if (plainFrom < text.length) parts.push({ text: text.slice(plainFrom) });
  return parts;
}

export function linkify(text: string): ReactNode[] {
  return findLinks(text).map((part, index) =>
    part.href === undefined ? (
      part.text
    ) : (
      <a
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-inherit underline focus-visible:outline-current"
      >
        {part.text}
      </a>
    ),
  );
}
