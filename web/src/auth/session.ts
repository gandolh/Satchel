import type { MeResponse } from "@satchel/shared";
import { createContext, useContext } from "react";
import { getAuthClient, type SessionState } from "../../vendor/ward/ward-auth-react.js";
import { accountKnown } from "../account-known";
import { getMe, SignedOut } from "../api";
import { closeAllNotifications } from "../push/shown";
import { drafts } from "../thread/drafts";

export type GateState = { kind: "checking" } | { kind: "signed-in"; me: MeResponse } | { kind: "unreachable" };

/**
 * "checking" is for a session that is over, since the sign-in page is taking over. While the session client says it
 * lives, a refusal was for a moment: one more try, and then the gate's own.
 */
export async function checkSession(tryOnceMore = true): Promise<GateState> {
  try {
    return { kind: "signed-in", me: await getMe() };
  } catch (error) {
    if (!(error instanceof SignedOut)) return { kind: "unreachable" };
    if ((await askSession())?.status !== "signed_in") return { kind: "checking" };
    return tryOnceMore ? checkSession(false) : { kind: "unreachable" };
  }
}

/** What the session client hears from the server now, or null when it can't ask. */
async function askSession(): Promise<SessionState | null> {
  try {
    return await getAuthClient().refresh();
  } catch {
    return null;
  }
}

/** After a sign-out the device keeps nothing for the next person to read: no unsent text, no notification. */
export function clearDevice(): void {
  drafts.signOut();
  void closeAllNotifications();
}

/**
 * False too for a session the server refuses and keeps. While it can't ask Ward about one that began there, it says
 * signed out with another reason, and the session works again later.
 */
export function hasEnded(session: SessionState): boolean {
  return session.status === "signed_out" && (session.reason === undefined || session.reason === "ward_session_ended");
}

/**
 * For a sign-out whose answer was lost or was an error: the server may have ended the session all the same. A failed
 * ask changes nothing. The session client is asked second, since it takes the whole app away when it gets no answer.
 * Says whether the session is known to be over.
 */
export async function clearIfSessionEnded(): Promise<boolean> {
  try {
    await getMe();
    return false;
  } catch (error) {
    if (!(error instanceof SignedOut)) return false;
    const session = await askSession();
    const ended = session !== null && hasEnded(session);
    if (ended) clearDevice();
    return ended;
  }
}

/**
 * Whether the server still takes this page for the account it shows. When it doesn't, the session client looks, and the
 * gate goes over to whoever is signed in. It is asked second here too: a lost answer leaves the open chat where it is.
 */
export async function stillThisAccount(signal?: AbortSignal): Promise<boolean> {
  const session = getAuthClient().getState();
  const { subject } = await getMe({ signal });
  if (session.status === "signed_in" && session.user.id === subject) return true;
  await askSession();
  return false;
}

/** How long a sign-out waits to hear whose session it would end. */
const SIGN_OUT_ASKS_MS = 2000;

/**
 * Whether a sign-out here would end somebody else's session, and the gate then goes over to them. It must work when
 * nobody can tell whose session it is, so without an answer in time, or with the account in doubt already, it goes on.
 */
export async function wouldSignOutAnother(): Promise<boolean> {
  if (getAuthClient().getState().status !== "signed_in") return false;
  const inDoubt = accountKnown();
  if (inDoubt !== undefined) {
    inDoubt.catch(() => undefined);
    return false;
  }
  try {
    return !(await stillThisAccount(AbortSignal.timeout(SIGN_OUT_ASKS_MS)));
  } catch {
    return false;
  }
}

export const MeContext = createContext<MeResponse | null>(null);

export function useMe(): MeResponse {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe() was called outside the auth gate");
  return me;
}
