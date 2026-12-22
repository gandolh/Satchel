import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useLogout, useSession } from "../../vendor/ward/ward-auth-react.js";
import { CHAT_LIST_POLL_MS, conversationsBelongTo } from "../chats/conversations";
import { Button } from "../components/ui/Button";
import { Gate, GateMessage } from "../layout/Gate";
import { errorLine } from "../layout/looks";
import { live } from "../live";
import { forgetPushSubscription, rebindPushSubscription } from "../push/account";
import { LoginPage } from "./LoginPage";
import { checkSession, clearDevice, clearIfSessionEnded, MeContext, type GateState } from "./session";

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

export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const signedOut = session.status === "signed_out";

  useEffect(() => {
    if (signedOut) live.stop();
  }, [signedOut]);

  // Undefined while nobody can tell: a session check under way or one that failed keeps the list.
  const account = session.status === "signed_in" ? session.user.id : signedOut ? null : undefined;
  useEffect(() => {
    if (account !== undefined) conversationsBelongTo(account);
  }, [account]);

  useTryAgain(session.status === "error", session.refresh);

  switch (session.status) {
    case "loading":
      return <GateScreen state={{ kind: "checking" }} onRetry={() => {}} />;
    case "error":
      return <GateScreen state={{ kind: "unreachable" }} onRetry={() => void session.refresh()} />;
    case "signed_out":
      return <LoginPage />;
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
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="danger"
        disabled={pending}
        onClick={() => {
          reset();
          void forgetPushSubscription()
            .catch(() => undefined)
            .then(() => logout())
            .then((ok) => (ok ? clearDevice() : clearIfSessionEnded()));
        }}
      >
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error !== null && (
        <p className={errorLine} role="alert">
          Couldn&rsquo;t sign out. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
