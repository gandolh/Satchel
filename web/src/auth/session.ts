import type { MeResponse } from "@satchel/shared";
import { createContext, useContext } from "react";
import { getMe, SignedOut } from "../api";

export type GateState = { kind: "checking" } | { kind: "signed-in"; me: MeResponse } | { kind: "unreachable" };

export async function checkSession(): Promise<GateState> {
  try {
    return { kind: "signed-in", me: await getMe() };
  } catch (error) {
    return error instanceof SignedOut ? { kind: "checking" } : { kind: "unreachable" };
  }
}

export const MeContext = createContext<MeResponse | null>(null);

export function useMe(): MeResponse {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe() was called outside the auth gate");
  return me;
}
