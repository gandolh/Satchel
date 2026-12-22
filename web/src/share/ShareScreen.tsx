import { useLayoutEffect } from "react";
import { useMe } from "../auth/session";
import { CHATS, navigate, threadRoute } from "../router";
import { offerDraft, takeSharedText } from "./share";

export function ShareScreen() {
  const { subject, inboxId } = useMe();
  useLayoutEffect(() => {
    const text = takeSharedText();
    if (text !== null) offerDraft(subject, inboxId, text);
    navigate(inboxId === null ? CHATS : threadRoute(inboxId), { replace: true });
  }, [subject, inboxId]);
  return null;
}
