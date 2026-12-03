import { useState } from "react";
import { usePresence } from "../motion";
import { cn } from "../lib/cn";

export function NavPill({ active, className }: { active: boolean; className: string }) {
  const presence = usePresence(active, 120);
  const [was, setWas] = useState(active);
  const [changed, setChanged] = useState(false);
  if (was !== active) {
    setWas(active);
    setChanged(true);
  }
  if (presence === "hidden") return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute inset-0 -z-10",
        className,
        presence === "leaving" ? "motion-safe:animate-pill-out" : changed && "motion-safe:animate-tab-pill-in",
      )}
    />
  );
}
