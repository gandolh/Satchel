import type { TickState } from "@satchel/shared";
import { useState } from "react";
import { cn } from "../lib/cn";

const DRAW = "motion-safe:animate-tick-draw";

export type TickDraw = "all" | "changes";

export function Tick({ state, onAccent = false, draw }: { state: TickState; onAccent?: boolean; draw?: TickDraw }) {
  const seen = state === "seen";
  const [seenAtMount] = useState(seen);
  const drawFirst = draw === "all";
  const drawSecond = draw === "all" || (draw === "changes" && !seenAtMount);
  return (
    <span
      className={cn("inline-flex flex-none", !onAccent && "text-muted")}
      role="img"
      aria-label={seen ? "Seen" : "Sent"}
    >
      <svg
        className={seen ? "h-3.5 w-4.5" : "size-3.5"}
        viewBox={seen ? "0 0 28 24" : "0 0 24 24"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className={drawFirst ? DRAW : undefined}
          pathLength={1}
          d={seen ? "M3 12.5l4.5 4.5L17 7.5" : "M5 12.5l4.5 4.5L19 7.5"}
        />
        {seen && <path className={drawSecond ? DRAW : undefined} pathLength={1} d="M13.5 15.5l1.5 1.5L25 7.5" />}
      </svg>
    </span>
  );
}
