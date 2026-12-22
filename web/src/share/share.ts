import { appBase } from "../base";
import { matchRoute, pathFor, SHARE } from "../router";
import { drafts } from "../thread/drafts";

export interface SharedFields {
  title?: string | null;
  text?: string | null;
  url?: string | null;
}

/**
 * One message from a share: the text (or the title, only when there is no
 * text), then the URL on its own line unless the text already holds it.
 * Chrome on Android often puts a page's link in `text` and leaves `url`
 * empty; the containment check keeps it from appearing twice. Null when
 * nothing was shared. Nothing is cut: the composer shows an over-long text
 * as over the limit, as it does a typed one.
 */
export function shareMessage({ title, text, url }: SharedFields): string | null {
  const body = clean(text) || clean(title);
  const link = clean(url);
  const parts = body === "" ? [] : [body];
  if (link !== "" && !body.includes(link)) parts.push(link);
  return parts.length === 0 ? null : parts.join("\n");
}

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function sharedFields(search: string): SharedFields {
  const params = new URLSearchParams(search);
  return { title: params.get("title"), text: params.get("text"), url: params.get("url") };
}

export const SHARE_STASH_KEY = "satchel:shared-text";

type StashStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createShareStash(storage: StashStorage | null) {
  let memory: string | null = null;
  return {
    put(text: string): void {
      memory = text;
      try {
        storage?.setItem(SHARE_STASH_KEY, text);
      } catch {
        // Memory alone: enough unless the page reloads before sign-in.
      }
    },
    take(): string | null {
      let text = memory;
      memory = null;
      try {
        text ??= storage?.getItem(SHARE_STASH_KEY) ?? null;
        storage?.removeItem(SHARE_STASH_KEY);
      } catch {
        // Nothing more to read or clear.
      }
      return text;
    },
  };
}

function sessionStore(): StashStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const stash = createShareStash(sessionStore());

export interface ShareCapturePlace {
  location: Pick<Location, "pathname" | "search" | "hash">;
  history: Pick<History, "state" | "replaceState">;
}

export function captureShare(
  place: ShareCapturePlace = window,
  base: string = appBase(),
  into: { put(text: string): void } = stash,
): void {
  const { location, history } = place;
  if (matchRoute(location.pathname, base).name !== "share") return;
  const text = shareMessage(sharedFields(location.search));
  if (text !== null) into.put(text);
  if (location.search !== "" || location.hash !== "") history.replaceState(history.state, "", pathFor(SHARE, base));
}

export function takeSharedText(): string | null {
  return stash.take();
}

let draft: { conversationId: string | null; text: string } | null = null;
// The stash stays: a text shared before anybody signed in still arrives.
drafts.onDrop(() => {
  draft = null;
});

export function offerDraft(conversationId: string | null, text: string): void {
  draft = { conversationId, text };
}

export function draftFor(conversationId: string): string | undefined {
  if (draft === null) return undefined;
  return draft.conversationId === null || draft.conversationId === conversationId ? draft.text : undefined;
}

export function clearDraft(conversationId: string): void {
  if (draftFor(conversationId) !== undefined) draft = null;
}
