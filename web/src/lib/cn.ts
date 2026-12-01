import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["small", "compact", "body", "input", "heading", "hero"],
      radius: ["bubble", "pill"],
      shadow: ["float"],
      font: ["title", "body", "mono"],
    },
    classGroups: {
      w: [{ w: ["list"] }],
      h: [{ h: ["bar"] }],
      "min-h": [{ "min-h": ["bar"] }],
    },
  },
  override: {
    conflictingClassGroups: { "font-size": [] },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
