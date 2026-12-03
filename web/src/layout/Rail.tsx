import { cn } from "../lib/cn";
import { CHATS, SETTINGS } from "../router";
import { ChatsIcon, SettingsIcon } from "./icons";
import { Link } from "./Link";
import { Mark } from "./Mark";
import { NavPill } from "./NavPill";

const item = cn(
  "relative isolate grid size-14 place-content-center justify-items-center gap-0.5 rounded-md text-small font-semibold text-on-rail no-underline [&_svg]:size-6",
  "hover:bg-control-hover focus-visible:outline-focus-rail motion-safe:transition-colors motion-safe:duration-120",
  "aria-[current=page]:text-on-rail-current aria-[current=page]:hover:bg-transparent",
);

export function Rail({ active }: { active: "chats" | "settings" }) {
  return (
    <nav
      className="flex min-h-0 flex-col items-center gap-2 border-r border-line bg-rail py-4 text-on-rail"
      aria-label="Main"
    >
      <Mark className="mb-4 size-10 rounded-md text-heading" />
      <Link to={CHATS} className={item} aria-current={active === "chats" ? "page" : undefined}>
        <NavPill
          active={active === "chats"}
          className="rounded-md bg-rail-current shadow-[0_0_0_1px_var(--color-line)]"
        />
        <ChatsIcon />
        <span>Chats</span>
      </Link>
      <Link to={SETTINGS} className={item} aria-current={active === "settings" ? "page" : undefined}>
        <NavPill
          active={active === "settings"}
          className="rounded-md bg-rail-current shadow-[0_0_0_1px_var(--color-line)]"
        />
        <SettingsIcon />
        <span>Settings</span>
      </Link>
    </nav>
  );
}
