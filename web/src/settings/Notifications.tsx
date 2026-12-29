import { useEffect, useId, useRef, useState } from "react";
import {
  disablePush,
  enablePush,
  isIos,
  readEnvironment,
  readPushState,
  type PushState,
} from "../../vendor/push/push.js";
import { Switch } from "../components/ui/Switch";
import { ApiError, NetworkError, SignedOut } from "../api";
import { sessionIsSomebodyElses } from "../auth/session";
import { onPush, push, readDevice, sayPush, type DevicePush } from "../push/account";
import { Button } from "../components/ui/Button";
import { Card } from "../layout/Card";

export type NotificationsView =
  | { kind: "loading" }
  | { kind: "ios-home-screen" }
  | { kind: "ios-update" }
  | { kind: "unsupported" }
  | { kind: "server-off" }
  | { kind: "check-failed" }
  | { kind: "ready"; on: boolean; blocked: boolean; ios: boolean };

export const IOS_HOME_SCREEN_MESSAGE =
  "Add Satchel to your Home Screen first (Share → Add to Home Screen), then turn this on there.";

export function deniedHelp(ios: boolean): string {
  return ios
    ? "Notifications are blocked for Satchel. Turn them back on in the iPhone's Settings → Notifications → Satchel, then come back here."
    : "Notifications are blocked for Satchel in this browser. Allow them in the browser's site settings (on a computer, the icon at the left of the address bar; on Android, Chrome's ⋮ menu → Settings → Site settings → Notifications), then come back here.";
}

const SWITCH_LABEL = "New messages";

function errorMessage(error: unknown, turningOn: boolean): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  if (error instanceof DOMException) return "This browser couldn't set up notifications. Try again later.";
  return turningOn ? "Couldn't turn notifications on. Try again." : "Couldn't turn notifications off. Try again.";
}

/** What the last press failed on. `noAnswer`: only on Satchel not answering, so it is over once Satchel answers. */
interface Failure {
  message: string;
  noAnswer: boolean;
}

function failureOf(error: unknown, turningOn: boolean): Failure {
  // Satchel's own errors have a code. One without is a proxy's page, or an answer of 200 that this app can't read.
  const proxy = error instanceof ApiError && error.code === null && error.status >= 300;
  return { message: errorMessage(error, turningOn), noAnswer: proxy || error instanceof NetworkError };
}

export interface NotificationsCardProps {
  view: NotificationsView;
  busy?: boolean;
  error?: string | null;
  note?: string | null;
  onToggle?: (on: boolean) => void;
  onRetry?: () => void;
}

export function NotificationsCard({
  view,
  busy = false,
  error = null,
  note = null,
  onToggle,
  onRetry,
}: NotificationsCardProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const hintId = `${id}-hint`;
  return (
    <Card title="Notifications" titleId={titleId} aria-busy={view.kind === "loading" || busy}>
      {view.kind === "loading" && <p className="text-muted">Checking this device…</p>}
      {view.kind === "ios-home-screen" && (
        <p className="rounded-md bg-accent-soft p-3 text-compact text-on-accent-soft">{IOS_HOME_SCREEN_MESSAGE}</p>
      )}
      {view.kind === "ios-update" && (
        <p className="rounded-md bg-accent-soft p-3 text-compact text-on-accent-soft">
          Notifications need iOS 16.4 or later. Update the iPhone, then turn this on here.
        </p>
      )}
      {view.kind === "unsupported" && <p className="text-muted">This browser can't show notifications from Satchel.</p>}
      {view.kind === "check-failed" && (
        <>
          <p className="text-muted">Couldn't check notifications. Try again.</p>
          <Button variant="quiet" onClick={onRetry}>
            Try again
          </Button>
        </>
      )}
      {view.kind === "server-off" && (
        <p className="text-muted">Notifications aren't set up on this Satchel server yet.</p>
      )}
      {view.kind === "ready" && (
        <>
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
            <span className="grid min-w-0 gap-0.5 text-compact">
              <span className="text-body font-semibold">{SWITCH_LABEL}</span>
              <span className="text-muted" id={hintId}>
                Notify this device when someone writes to you.
              </span>
            </span>
            <Switch
              checked={view.on}
              aria-describedby={hintId}
              disabled={busy || view.blocked}
              onCheckedChange={(checked) => onToggle?.(checked)}
            />
          </label>
          {view.blocked && (
            <p className="rounded-md bg-accent-soft p-3 text-compact text-on-accent-soft">{deniedHelp(view.ios)}</p>
          )}
        </>
      )}
      {note && <p className="text-muted">{note}</p>}
      {error && (
        <p className="text-compact text-bad" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}

/** "on-unsaved" reads as on: the server didn't take the device this time, and the next look here sends it again. */
function viewOf(state: PushState): NotificationsView {
  switch (state) {
    case "on":
    case "on-unsaved":
      return { kind: "ready", on: true, blocked: false, ios: isIos(readEnvironment()) };
    case "off":
    case "blocked":
      return { kind: "ready", on: false, blocked: state === "blocked", ios: isIos(readEnvironment()) };
    default:
      return { kind: state };
  }
}

async function readView(): Promise<NotificationsView> {
  try {
    return viewOf(await readPushState(push));
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_found") return { kind: "server-off" };
    throw error;
  }
}

/** The view after a look the server didn't answer. A switch shown before stays where the device can't tell. */
function viewWithoutServer(device: DevicePush, shown: NotificationsView): NotificationsView {
  if (device !== "unsure") return viewOf(device);
  return shown.kind === "ready" && !shown.blocked ? shown : { kind: "check-failed" };
}

export function Notifications() {
  const [view, setView] = useState<NotificationsView>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);
  /** Goes up as a use of the switch begins and ends: a check that was under way then shows what was true before. */
  const uses = useRef(0);

  useEffect(() => {
    let live = true;
    const check = () => {
      const before = uses.current;
      readView().then(
        (next) => {
          if (!live || uses.current !== before) return;
          setView(next);
          setFailure((shown) => (shown?.noAnswer ? null : shown));
        },
        (e: unknown) => {
          if (!live || e instanceof SignedOut) return;
          void readDevice().then((device) => {
            if (live && uses.current === before) setView((shown) => viewWithoutServer(device, shown));
          });
        },
      );
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    const stopListening = onPush((signal) => {
      if (signal !== "touched") return;
      uses.current += 1;
      check();
    });
    return () => {
      live = false;
      stopListening();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [attempt]);

  useEffect(() => {
    if (view.kind === "ready" && view.on) sayPush("on");
  }, [view]);

  if (view.kind !== "ready") {
    return (
      <NotificationsCard
        view={view}
        error={failure?.message}
        onRetry={() => {
          setView({ kind: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  const begin = () => {
    uses.current += 1;
    setBusy(true);
    setFailure(null);
    setNote(null);
  };
  const end = () => {
    uses.current += 1;
    setBusy(false);
  };

  const turnOn = async () => {
    begin();
    try {
      const result = await enablePush(push);
      if (result === "no-worker") setView({ kind: "unsupported" });
      else setView({ ...view, on: result === "on", blocked: result === "blocked" });
      if (result === "dismissed")
        setNote("Satchel needs your permission to notify you. Turn this on again to be asked.");
    } catch (e) {
      if (!(e instanceof SignedOut)) setFailure(failureOf(e, true));
    } finally {
      end();
    }
  };

  const turnOff = async () => {
    begin();
    try {
      // The browser has one subscription for everybody who signs in here, and it goes before the server is told.
      if (await sessionIsSomebodyElses()) return;
      await disablePush(push);
      setView({ ...view, on: false });
    } catch (e) {
      if (!(e instanceof SignedOut)) setFailure(failureOf(e, false));
    } finally {
      end();
    }
  };

  return (
    <NotificationsCard
      view={view}
      busy={busy}
      error={failure?.message}
      note={note}
      onToggle={(on) => void (on ? turnOn() : turnOff())}
    />
  );
}
