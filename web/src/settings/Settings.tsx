import type { ComponentType } from "react";
import { SignOutButton } from "../auth/AuthGate";
import { useSession } from "../../vendor/ward/ward-auth-react.js";
import { useMe } from "../auth/session";
import { Avatar } from "../layout/Avatar";
import { ScreenHeader } from "../layout/ScreenHeader";
import { Notifications } from "./Notifications";
import { SignInMethods } from "./SignInMethods";
import { ThemeSwitch } from "./ThemeSwitch";
import { Card } from "../layout/Card";
import { safeX, screen, screenBody } from "../layout/looks";
import { cn } from "../lib/cn";

const slot = import.meta.glob<{ ConnectClaude?: ComponentType }>("./ConnectClaude.tsx", { eager: true });
const ConnectClaude = Object.values(slot)[0]?.ConnectClaude;

export function Settings() {
  const me = useMe();
  const session = useSession();
  const name = session.status === "signed_in" ? session.user.username : me.displayName;
  return (
    <section className={screen}>
      <ScreenHeader title="Settings" large />
      <div className={screenBody}>
        <div className={cn("mx-auto grid w-full max-w-160 content-start gap-4 p-4 wide:px-6 wide:py-8", safeX)}>
          <Card title="Account" titleId="settings-account">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={name} size="lg" />
              <div className="grid min-w-0 gap-0.5">
                <p className="overflow-hidden text-input font-semibold text-ellipsis whitespace-nowrap">{name}</p>
                <p className="text-compact text-muted">{me.inboxId === null ? "Friend" : "Owner"}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <SignOutButton />
            </div>
          </Card>
          <SignInMethods />
          <Notifications />
          <ThemeSwitch />
          {ConnectClaude && <ConnectClaude />}
        </div>
      </div>
    </section>
  );
}
