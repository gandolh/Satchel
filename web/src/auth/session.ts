import type { MeResponse } from "@satchel/shared";
import { createContext, useContext } from "react";
import { getAuthClient, type SessionState } from "../../vendor/ward/ward-auth-react.js";
import { getMe, SignedOut } from "../api";
import { closeAllNotifications } from "../push/shown";
import { drafts } from "../thread/drafts";

export type GateState = { kind: "checking" } | { kind: "signed-in"; me: MeResponse } | { kind: "unreachable" };

export async function checkSession(): Promise<GateState> {
  try {
    return { kind: "signed-in", me: await getMe() };
  } catch (error) {
    return error instanceof SignedOut ? { kind: "checking" } : { kind: "unreachable" };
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
 */
export async function clearIfSessionEnded(): Promise<void> {
  try {
    await getMe();
  } catch (error) {
    if (!(error instanceof SignedOut)) return;
    const session = await getAuthClient()
      .refresh()
      .catch(() => null);
    if (session !== null && hasEnded(session)) clearDevice();
  }
}

export const MeContext = createContext<MeResponse | null>(null);

export function useMe(): MeResponse {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe() was called outside the auth gate");
  return me;
}
