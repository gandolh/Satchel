import { useLayoutEffect } from "react";
import { useMe } from "../auth/session";
import { CHATS, navigate, threadRoute } from "../router";
import { offerDraft, takeSharedText } from "./share";

export function ShareScreen() {
  const { inboxId } = useMe();
  useLayoutEffect(() => {
    const text = takeSharedText();
    if (text !== null) offerDraft(inboxId, text);
    navigate(inboxId === null ? CHATS : threadRoute(inboxId), { replace: true });
  }, [inboxId]);
  return null;
}
