import { useEffect, useState, type ReactNode } from "react";
import { useLogout, useSession } from "../../vendor/ward/ward-auth-react.js";
import { conversationsBelongTo } from "../chats/conversations";
import { Button } from "../components/ui/Button";
import { Gate, GateMessage } from "../layout/Gate";
import { live } from "../live";
import { forgetPushSubscription, rebindPushSubscription } from "../push/account";
import { drafts } from "../thread/drafts";
import { LoginPage } from "./LoginPage";
import { checkSession, dropIfSessionEnded, MeContext, type GateState } from "./session";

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

  const waiting = state.kind === "unreachable";
  useEffect(() => {
    if (!waiting) return;
    let checking = false;
    const retry = () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      void checkSession().then((next) => {
        checking = false;
        setState(next);
      });
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [waiting]);

  if (state.kind === "signed-in") {
    return <MeContext value={state.me}>{children}</MeContext>;
  }

  return (
    <GateScreen
      state={state}
      onRetry={() => {
        setState({ kind: "checking" });
        void checkSession().then(setState);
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
  const { logout, pending } = useLogout();
  return (
    <Button
      variant="danger"
      disabled={pending}
      onClick={() => {
        void forgetPushSubscription()
          .catch(() => undefined)
          .then(() => logout())
          .then((ok) => (ok ? drafts.signOut() : dropIfSessionEnded()));
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
