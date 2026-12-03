import { CHATS, SETTINGS } from "../router";
import { ChatsIcon, SettingsIcon } from "./icons";
import { Link } from "./Link";
import { NavPill } from "./NavPill";

const item =
  "group grid min-h-14 content-center justify-items-center gap-0.5 text-small font-semibold text-muted no-underline aria-[current=page]:text-ink";
const icon =
  "relative isolate grid h-8 w-14 place-items-center rounded-pill motion-safe:transition-colors motion-safe:duration-120 group-aria-[current=page]:text-on-accent-soft [&_svg]:size-6";

export function TabBar({ active }: { active: "chats" | "settings" }) {
  return (
    <nav
      className="grid flex-none grid-cols-2 border-t border-line bg-surface pt-2 pb-[max(--spacing(3),env(safe-area-inset-bottom,0px))]"
      aria-label="Main"
      data-nav-tabbar=""
    >
      <Link to={CHATS} className={item} aria-current={active === "chats" ? "page" : undefined}>
        <span className={icon}>
          <NavPill active={active === "chats"} className="rounded-pill bg-accent-soft" />
          <ChatsIcon />
        </span>
        <span>Chats</span>
      </Link>
      <Link to={SETTINGS} className={item} aria-current={active === "settings" ? "page" : undefined}>
        <span className={icon}>
          <NavPill active={active === "settings"} className="rounded-pill bg-accent-soft" />
          <SettingsIcon />
        </span>
        <span>Settings</span>
      </Link>
    </nav>
  );
}
