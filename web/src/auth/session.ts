import type { MeResponse } from "@satchel/shared";
import { createContext, useContext } from "react";
import { getMe, SignedOut } from "../api";
import { drafts } from "../thread/drafts";

export type GateState = { kind: "checking" } | { kind: "signed-in"; me: MeResponse } | { kind: "unreachable" };

export async function checkSession(): Promise<GateState> {
  try {
    return { kind: "signed-in", me: await getMe() };
  } catch (error) {
    return error instanceof SignedOut ? { kind: "checking" } : { kind: "unreachable" };
  }
}

/**
 * For a sign-out whose answer was lost or was an error: the server may have ended the session all the same. It asks
 * once, and a failed ask changes nothing.
 */
export async function dropIfSessionEnded(): Promise<void> {
  try {
    await getMe();
  } catch (error) {
    if (error instanceof SignedOut) drafts.signOut();
  }
}

export const MeContext = createContext<MeResponse | null>(null);

export function useMe(): MeResponse {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe() was called outside the auth gate");
  return me;
}
