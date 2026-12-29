import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { forgetPush } from "../../vendor/push/push.js";
import { useLogout, useSession, type SessionState } from "../../vendor/ward/ward-auth-react.js";
import { setPageAccount } from "../api";
import { CHAT_LIST_POLL_MS, conversationsBelongTo } from "../chats/conversations";
import { Button } from "../components/ui/Button";
import { Gate, GateMessage } from "../layout/Gate";
import { errorLine } from "../layout/looks";
import { live } from "../live";
import { hasPush, push, rebindPushSubscription, restorePush, onPush, sayPush } from "../push/account";
import { LoginPage, type LoginPageProps } from "./LoginPage";
import {
  checkSession,
  clearDevice,
  clearIfSessionEnded,
  hasEnded,
  MeContext,
  sessionIsSomebodyElses,
  waitLimit,
  watchAccount,
  type GateState,
} from "./session";

/**
 * While `waiting`, tries again by itself: when the browser is back online, when the page is shown again, and every ten
 * seconds while it is visible. One try at a time.
 */
function useTryAgain(waiting: boolean, tryAgain: () => Promise<unknown>): void {
  const run = useEffectEvent(tryAgain);
  useEffect(() => {
    if (!waiting) return;
    let trying = false;
    const attempt = () => {
      if (trying || document.visibilityState !== "visible") return;
      trying = true;
      void run().finally(() => {
        trying = false;
      });
    };
    window.addEventListener("online", attempt);
    document.addEventListener("visibilitychange", attempt);
    const timer = setInterval(attempt, CHAT_LIST_POLL_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", attempt);
      document.removeEventListener("visibilitychange", attempt);
    };
  }, [waiting]);
}

/** What the sign-in page says, or null without one. A failed try keeps the page, and with it what is typed there. */
function useSignInPage(session: SessionState): LoginPageProps | null {
  const [kept, keep] = useState<LoginPageProps | null>(null);
  let page: LoginPageProps | null = null;
  if (session.status === "signed_out") page = { wardEnabled: session.ward.enabled, reason: session.reason };
  else if (session.status === "error") page = kept;
  if (page?.wardEnabled !== kept?.wardEnabled || page?.reason !== kept?.reason) keep(page);
  return page;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const signInPage = useSignInPage(session);

  // Undefined while nobody can tell: a session check under way or one that failed keeps the list.
  const account = session.status === "signed_in" ? session.user.id : session.status === "signed_out" ? null : undefined;
  useEffect(() => {
    if (account === undefined) return;
    setPageAccount(account);
    // A connection belongs to the account whose cookie opened it.
    live.stop(account);
    conversationsBelongTo(account);
  }, [account]);

  const refusedForNow = session.status === "signed_out" && !hasEnded(session);
  useTryAgain(session.status === "error" || refusedForNow, session.refresh);

  if (signInPage !== null) return <LoginPage {...signInPage} />;
  switch (session.status) {
    case "loading":
    case "signed_out":
      return <GateScreen state={{ kind: "checking" }} onRetry={() => {}} />;
    case "error":
      return <GateScreen state={{ kind: "unreachable" }} onRetry={() => void session.refresh()} />;
    case "signed_in":
      return <SignedInGate key={session.user.id}>{children}</SignedInGate>;
  }
}

function SignedInGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ kind: "checking" });
  // Two tries can be under way, and the older one may answer last: once somebody is in, no answer closes the app.
  const settle = (next: GateState) => setState((now) => (now.kind === "signed-in" ? now : next));

  useEffect(() => {
    let current = true;
    void checkSession().then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, []);

  const signedIn = state.kind === "signed-in";
  useEffect(() => {
    if (signedIn) void rebindPushSubscription();
  }, [signedIn]);

  useTryAgain(state.kind === "unreachable", () => checkSession().then(settle));

  if (state.kind === "signed-in") {
    return <MeContext value={state.me}>{children}</MeContext>;
  }

  return (
    <GateScreen
      state={state}
      onRetry={() => {
        setState({ kind: "checking" });
        void checkSession().then(settle);
      }}
    />
  );
}

export interface GateScreenProps {
  state: Exclude<GateState, { kind: "signed-in" }>;
  onRetry: () => void;
}

export function GateScreen({ state, onRetry }: GateScreenProps) {
  switch (state.kind) {
    case "checking":
      return (
        <Gate busy>
          <GateMessage>Loading…</GateMessage>
        </Gate>
      );
    case "unreachable":
      return (
        <Gate title="Can’t reach Satchel">
          <GateMessage role="alert">Satchel isn&rsquo;t answering. Check your connection and try again.</GateMessage>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Button onClick={onRetry}>Try again</Button>
          </div>
        </Gate>
      );
  }
}

export function SignOutButton() {
  const { logout, pending, error, reset } = useLogout();
  const [pushLost, setPushLost] = useState(false);
  /** The request is only the middle of it: a press while the notifications go or come back would lose them. */
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onPush((signal) => {
        if (signal === "on") setPushLost(false);
      }),
    [],
  );

  /**
   * The notifications go first, because the server's delete needs the session. When the sign-out fails they come back.
   * It is for the account it was pressed on: a page that has gone over to another one sends and restores nothing.
   * The question and the delete share one limit. A delete that isn't through by then is no loss: the server deletes the
   * device together with the session.
   */
  async function signOut(): Promise<void> {
    const goneOver = watchAccount();
    const timeIsUp = waitLimit();
    if (await sessionIsSomebodyElses(timeIsUp)) return;
    const hadPush = await hasPush();
    const forgotten = forgetPush(push);
    await Promise.race([forgotten, timeIsUp]);
    if (goneOver()) return;
    if (await logout()) {
      clearDevice();
      return;
    }
    if (goneOver()) return;
    const ended = await clearIfSessionEnded();
    if (hadPush && !ended) {
      // An unsubscribe that is still under way would end the new subscription.
      await forgotten;
      if (goneOver()) return;
      setPushLost(!(await restorePush()));
      sayPush("touched");
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="danger"
        disabled={pending || busy}
        onClick={() => {
          reset();
          setBusy(true);
          void signOut().finally(() => setBusy(false));
        }}
      >
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error !== null && (
        <p className={errorLine} role="alert">
          Couldn&rsquo;t sign out. Check your connection and try again.
        </p>
      )}
      {pushLost && (
        <p className={errorLine} role="alert">
          Notifications are off on this device now.
        </p>
      )}
    </div>
  );
}
