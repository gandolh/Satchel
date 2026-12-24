import { CLAUDE_MEMBER, seenLine, tickState, type Message } from "@satchel/shared";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type AnimationEvent } from "react";
import { listMessages, markSeen, SignedOut, ApiError } from "../api";
import { useMe } from "../auth/session";
import { conversationSubtitle, conversationTitle, hasClaude, withNewerMarkers } from "../chats/conversation";
import { refreshConversations, useConversationSummary, useLiveChats } from "../chats/conversations";
import { clearDraft, draftFor } from "../share/share";
import { clockTime } from "../chats/time";
import { AiTag } from "../layout/AiTag";
import { Avatar } from "../layout/Avatar";
import { ScreenHeader } from "../layout/ScreenHeader";
import { Tick } from "../layout/Tick";
import { DURATION_FAST_MS, jumpToBottom, usePresence } from "../motion";
import { isLiveConnected, useLiveCatchUp, useLiveEvents } from "../live";
import { usePageVisible, usePolling } from "../polling";
import { bubbleClass, bubbleMeta, bubbleText, joinedCorners, PendingBubble, SeenLine } from "./bubbles";
import { Composer } from "./Composer";
import { linkify } from "./linkify";
import {
  bubbleCount,
  buildTimeline,
  entranceOf,
  followAdded,
  followGrowth,
  followShrink,
  initialThreadState,
  runPlace,
  sentHere,
  threadReducer,
  type Entrance,
} from "./model";
import { SEND_TIMEOUT_MS, unsent } from "./unsent";
import { cn } from "../lib/cn";
import { safeX, screen, screenBody } from "../layout/looks";
import { Button } from "../components/ui/Button";

export interface ThreadScreenProps {
  conversationId: string;
}

export const THREAD_POLL_MS = 3000;
const PAGE = 200;

export function ThreadScreen({ conversationId }: ThreadScreenProps) {
  const me = useMe();
  const visible = usePageVisible();
  const connected = useLiveChats();
  const [state, dispatch] = useReducer(threadReducer, initialThreadState);
  const summary = useConversationSummary(conversationId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [draft] = useState(() => draftFor(me.subject, conversationId));
  useEffect(() => clearDraft(me.subject, conversationId), [me.subject, conversationId]);

  const conversation = useMemo(
    () =>
      state.conversation && summary ? withNewerMarkers(state.conversation, summary) : (state.conversation ?? summary),
    [state.conversation, summary],
  );
  const title = conversation ? conversationTitle(conversation, me.subject) : "Chat";
  const subtitle = conversation ? conversationSubtitle(conversation, me.subject) : "";
  const members = conversation?.members ?? [];
  const isInbox = conversation?.kind === "inbox";
  const isGroup = conversation?.kind === "group";

  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const atBottom = useRef(true);

  const fetchNew = async () => {
    let cursor = state.cursor;
    let more = true;
    while (more) {
      const response = await listMessages(
        conversationId,
        { after: cursor, limit: PAGE },
        { signal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
      );
      more = response.messages.length === PAGE;
      dispatch({
        type: "loaded",
        conversation: response.conversation,
        messages: response.messages,
        more,
        quiet: !atBottom.current,
      });
      cursor = response.messages.at(-1)?.seq ?? cursor;
    }
    setOffline(false);
    setLoadError(null);
  };
  const showLoadFailure = (error: unknown) => {
    if (error instanceof SignedOut) return;
    if (state.loaded) setOffline(true);
    else setLoadError(error instanceof ApiError ? error.message : "Couldn't load this chat. Retrying.");
  };

  const poll = () => fetchNew().catch(showLoadFailure);
  usePolling(poll, { intervalMs: THREAD_POLL_MS, resetKey: conversationId, enabled: !connected });

  useLiveCatchUp(async () => {
    try {
      await fetchNew();
    } catch (error) {
      showLoadFailure(error);
      const noSuchChat = error instanceof ApiError && error.status === 404;
      if (!(error instanceof SignedOut) && !noSuchChat) throw error;
    }
  }, conversationId);

  useLiveEvents((event) => {
    if (event.type === "message" && event.conversationId === conversationId) {
      dispatch({ type: "received", message: event.message, quiet: !atBottom.current });
    } else if (event.type === "seen" && event.conversationId === conversationId) {
      dispatch({ type: "seenMoved", member: event.member, seenUpTo: event.seenUpTo, seenAt: event.seenAt });
    }
  });

  const mine = members.find((member) => member.id === me.subject);
  const newestFromOthers = useMemo(
    () => state.messages.reduce((top, m) => (m.sender === me.subject ? top : Math.max(top, m.seq)), 0),
    [state.messages, me.subject],
  );
  const marked = useRef(0);
  const seenBase = mine?.seenUpTo ?? 0;
  const [seenRetry, setSeenRetry] = useState(0);
  const seenTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(seenTimer.current), []);
  useEffect(() => {
    if (!visible || !state.settled) return;
    if (newestFromOthers <= Math.max(seenBase, marked.current)) return;
    const upTo = newestFromOthers;
    marked.current = upTo;
    markSeen(conversationId, { upTo }, { signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }).then(
      () => void (isLiveConnected() || refreshConversations()),
      () => {
        marked.current = Math.min(marked.current, upTo - 1);
        clearTimeout(seenTimer.current);
        seenTimer.current = setTimeout(() => setSeenRetry((n) => n + 1), THREAD_POLL_MS);
      },
    );
  }, [visible, state.settled, newestFromOthers, seenBase, conversationId, seenRetry]);

  useEffect(() => unsent.follow(me.subject, conversationId, dispatch), [me.subject, conversationId]);
  useEffect(
    () => unsent.stored(me.subject, conversationId, state.messages),
    [me.subject, conversationId, state.messages],
  );

  const forceBottom = useRef(false);
  const send = (text: string) => {
    forceBottom.current = true;
    unsent.send(me.subject, conversationId, text);
  };

  // The server may have a message kept from an earlier visit. The last page tells, or no page can be had.
  const unsentIsSure = state.settled || offline || loadError !== null;
  const pending = state.pending.filter((bubble) => unsentIsSure || sentHere(state, bubble.clientId));
  const count = bubbleCount({ messages: state.messages, pending });
  const listed = state.loaded || count > 0;

  const lastCount = useRef<number | null>(null);
  const [newBelow, setNewBelow] = useState(false);
  const newMessagesPill = usePresence(newBelow, DURATION_FAST_MS);

  const now = new Date();
  const timeline = buildTimeline(state.messages, pending, now);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !listed) return;
    const follow = followAdded(lastCount.current, count, { forced: forceBottom.current, atBottom: atBottom.current });
    lastCount.current = count;
    if (follow === "pin") {
      el.scrollTop = el.scrollHeight;
      forceBottom.current = false;
      setNewBelow(false);
    } else if (follow === "pill") {
      setNewBelow(true);
    }
  }, [count, listed]);

  useLayoutEffect(() => {
    const el = scroller.current;
    const ol = list.current;
    if (!el || !ol) return;
    let height: number | null = null;
    let viewport: number | null = null;
    const observer = new ResizeObserver(() => {
      const next = ol.offsetHeight;
      const shown = el.clientHeight;
      const grew = followGrowth(height, next, { atBottom: atBottom.current }) === "pin";
      const shrank = followShrink(viewport, shown, { atBottom: atBottom.current }) === "pin";
      if (grew || shrank) el.scrollTop = el.scrollHeight;
      height = next;
      viewport = shown;
    });
    observer.observe(ol);
    observer.observe(el);
    return () => observer.disconnect();
  }, [listed]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (atBottom.current) setNewBelow(false);
  };
  const onNewMessages = () => {
    if (scroller.current) jumpToBottom(scroller.current);
  };

  const line = seenLine(state.messages, members, me.subject);
  const lineSeq = line?.seq ?? null;
  const [lineAtLoad, setLineAtLoad] = useState<{ seq: number | null } | null>(null);
  if (state.settled && lineAtLoad === null) setLineAtLoad({ seq: lineSeq });
  const lineMoved = lineAtLoad !== null && lineSeq !== lineAtLoad.seq;
  const senderName = (message: Message) => members.find((member) => member.id === message.sender)?.displayName ?? "";
  const otherMember = members.find((member) => member.id !== me.subject);
  const loading = !state.loaded && (
    <p className="mx-auto my-8 px-4 text-center text-compact text-ink-2" role={loadError ? "alert" : "status"}>
      {loadError ?? "Loading messages…"}
    </p>
  );

  return (
    <section className={cn(screen, "relative bg-bg")}>
      <ScreenHeader
        back
        title={title}
        subtitle={subtitle || undefined}
        tag={conversation && hasClaude(conversation) && <AiTag />}
        leading={conversation && <Avatar name={title} claude={isInbox} size="sm" />}
      />
      <div className={screenBody} ref={scroller} onScroll={onScroll}>
        {!listed ? (
          loading
        ) : (
          <ol
            ref={list}
            className={cn("flex min-h-full flex-col justify-end gap-0.5 py-3 wide:px-6 wide:py-4", safeX)}
            aria-label="Messages"
          >
            {conversation && conversation.kind !== "inbox" && (
              <li className="my-2 flex justify-center">
                <span className={pill}>Claude has no access to this chat</span>
              </li>
            )}
            {loading && <li>{loading}</li>}
            {count === 0 && (
              <li className="mx-auto my-8 px-4 text-center text-compact text-ink-2">
                {isInbox ? "Write down an idea. Claude reads it next time you ask." : "No messages yet."}
              </li>
            )}
            {timeline.map((item, index) => {
              if (item.kind === "day") {
                return (
                  <li key={item.key} className="my-2 flex justify-center">
                    <span className={pill}>{item.label}</span>
                  </li>
                );
              }
              const entrance = entranceOf(state, item.key);
              const onAnimationEnd =
                entrance === "none"
                  ? undefined
                  : (event: AnimationEvent) => {
                      if (event.target === event.currentTarget) dispatch({ type: "entered", key: item.key });
                    };
              const { startsRun, endsRun, gap } = runPlace(timeline, index, me.subject);
              if (item.kind === "pending") {
                return (
                  <li
                    key={item.key}
                    className={cn(messageRow, "items-end", gap && "mt-2", ENTRANCE[entrance])}
                    onAnimationEnd={onAnimationEnd}
                  >
                    <PendingBubble
                      bubble={item.pending}
                      corners={joinedCorners(true, startsRun, endsRun)}
                      onRetry={({ clientId }) => unsent.retry(me.subject, conversationId, clientId)}
                      onDelete={({ clientId }) => unsent.discard(me.subject, conversationId, clientId)}
                    />
                  </li>
                );
              }
              const { message } = item;
              const own = message.sender === me.subject;
              const claude = message.sender === CLAUDE_MEMBER;
              return (
                <li
                  key={item.key}
                  className={cn(messageRow, own ? "items-end" : "items-start", gap && "mt-2", ENTRANCE[entrance])}
                  onAnimationEnd={onAnimationEnd}
                >
                  <div
                    className={cn(
                      bubbleClass,
                      own && "bg-sent text-on-sent shadow-none",
                      joinedCorners(own, startsRun, endsRun),
                    )}
                  >
                    {isGroup && !own && startsRun && (
                      <span className="block text-compact font-semibold text-accent">
                        {senderName(message)}
                        {claude && <AiTag />}
                      </span>
                    )}
                    <p className={bubbleText}>{linkify(message.text)}</p>
                    <span className={cn(bubbleMeta, own && "text-on-sent-meta")}>
                      {clockTime(new Date(message.sentAt))}
                      {own && (
                        <Tick
                          state={tickState(message, members, me.subject)}
                          onAccent
                          draw={sentHere(state, item.key) ? "all" : "changes"}
                        />
                      )}
                    </span>
                  </div>
                  {line?.seq === message.seq && (
                    <SeenLine
                      line={line}
                      avatarName={otherMember?.displayName ?? title}
                      claude={claude || isInbox}
                      fadeIn={lineMoved}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {offline && !connected && (
        <p
          className="flex-none bg-control px-4 py-2 text-center text-compact text-ink-2 motion-safe:animate-fade-in"
          role="status"
        >
          Can’t reach Satchel. Trying again.
        </p>
      )}
      {newMessagesPill !== "hidden" && (
        <Button
          className={cn(
            "absolute right-4 bottom-21 shadow-float",
            newMessagesPill === "leaving" ? "motion-safe:animate-pill-out" : "motion-safe:animate-pill-in",
          )}
          onClick={onNewMessages}
        >
          New messages
        </Button>
      )}
      <Composer account={me.subject} conversationId={conversationId} onSend={send} sharedText={draft} />
    </section>
  );
}

const pill = "rounded-pill bg-control px-3 py-1 text-small font-semibold text-muted";
const messageRow = "flex flex-col";
const ENTRANCE: Record<Entrance, string | undefined> = {
  none: undefined,
  sent: "motion-safe:animate-bubble-in",
  received: "motion-safe:animate-bubble-arrive",
};
