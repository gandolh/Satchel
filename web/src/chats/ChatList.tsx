import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { NetworkError, Unavailable } from "../api";
import { useMe } from "../auth/session";
import { Link } from "../layout/Link";
import { ScreenHeader } from "../layout/ScreenHeader";
import { usePolling } from "../polling";
import { NEW_CHAT } from "../router";
import { CHAT_LIST_POLL_MS, refreshConversations, useConversations, useLiveChats } from "./conversations";
import { ChatRow } from "./ChatRow";
import { Button } from "../components/ui/Button";
import { cn } from "../lib/cn";
import { motionOk, movedKeys, slideRows } from "../motion";
import { NewChatIcon } from "../layout/icons";
import { iconButton, listNote, screen, screenBody } from "../layout/looks";

function describe(error: Error): string {
  if (error instanceof Unavailable) return "Satchel can’t reach sign-in right now.";
  if (error instanceof NetworkError) return "You’re offline, or Satchel can’t be reached.";
  return "Satchel couldn’t load your chats.";
}

export function ChatList({ selectedId }: { selectedId?: string }) {
  const me = useMe();
  const { conversations, error } = useConversations();
  const connected = useLiveChats();
  usePolling(refreshConversations, { intervalMs: CHAT_LIST_POLL_MS, enabled: !connected });
  const list = useRef<HTMLUListElement>(null);
  const registerRow = useRowSlide(list, conversations?.map((conversation) => conversation.id) ?? null);

  return (
    <section className={cn(screen, "relative")}>
      <ScreenHeader
        title="Chats"
        level={1}
        large
        actions={
          <Link
            to={NEW_CHAT}
            className={cn(iconButton, "-mr-2 ml-auto motion-safe:press max-wide:hidden")}
            aria-label="New chat"
          >
            <NewChatIcon />
          </Link>
        }
      />
      <div className={cn(screenBody, "max-wide:pb-22")}>
        {conversations === null ? (
          error ? (
            <ListError message={describe(error)} />
          ) : (
            <ListLoading />
          )
        ) : (
          <>
            {error && (
              <p
                className="border-b border-line bg-control px-4 py-2 text-center text-compact text-ink-2"
                role="status"
              >
                {describe(error)} Trying again.
              </p>
            )}
            {conversations.length === 0 ? (
              <p className={listNote}>No chats yet. Start one with the New chat button.</p>
            ) : (
              <ul className="bg-surface" ref={list}>
                {conversations.map((conversation) => (
                  <li key={conversation.id} ref={(el) => registerRow(conversation.id, el)}>
                    <ChatRow conversation={conversation} me={me.subject} selected={conversation.id === selectedId} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <Link
        to={NEW_CHAT}
        className="absolute right-[max(--spacing(4),env(safe-area-inset-right,0px))] bottom-4 grid size-14 place-items-center rounded-bubble bg-accent text-accent-ink shadow-float hover:bg-accent-press motion-safe:press wide:hidden [&_svg]:size-6"
        aria-label="New chat"
      >
        <NewChatIcon />
      </Link>
    </section>
  );
}

function useRowSlide(list: RefObject<HTMLUListElement | null>, keys: string[] | null) {
  const items = useRef(new Map<string, HTMLLIElement>());
  const before = useRef<{ keys: string[]; tops: Map<string, number> } | null>(null);
  const order = keys?.join("\n") ?? null;

  useLayoutEffect(() => {
    const ul = list.current;
    if (order === null || ul === null) {
      before.current = null;
      return;
    }
    for (const li of items.current.values()) for (const animation of li.getAnimations()) animation.cancel();
    const base = ul.getBoundingClientRect().top;
    const tops = new Map([...items.current].map(([key, li]) => [key, li.getBoundingClientRect().top - base]));
    const nextKeys = order.split("\n");
    const previous = before.current;
    before.current = { keys: nextKeys, tops };
    if (previous === null || !motionOk()) return;
    const deltas = new Map<string, number>();
    for (const key of movedKeys(previous.keys, nextKeys)) {
      const was = previous.tops.get(key);
      const now = tops.get(key);
      if (was !== undefined && now !== undefined && was !== now) deltas.set(key, was - now);
    }
    slideRows(items.current, deltas);
  });

  return (key: string, el: HTMLLIElement | null) => {
    if (el) items.current.set(key, el);
    else items.current.delete(key);
  };
}

function ListLoading() {
  return (
    <div aria-busy="true" aria-label="Loading chats">
      {[0, 1, 2].map((row) => (
        <div className="flex min-h-19 items-center gap-3 border-b border-line px-4 py-3" key={row} aria-hidden="true">
          <span className="size-12 flex-none rounded-pill bg-control" />
          <span className="grid flex-1 gap-2">
            <span className={cn("h-2.5 rounded-pill bg-control", row === 0 ? "w-2/5" : "w-[55%]")} />
            <span className="h-2.5 w-3/4 rounded-pill bg-control" />
          </span>
        </div>
      ))}
    </div>
  );
}

function ListError({ message }: { message: string }) {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className={listNote} role="alert">
      <p>{message}</p>
      <Button
        variant="quiet"
        disabled={retrying}
        onClick={() => {
          setRetrying(true);
          void refreshConversations().finally(() => setRetrying(false));
        }}
      >
        {retrying ? "Trying…" : "Try again"}
      </Button>
    </div>
  );
}
