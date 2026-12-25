import { CLAUDE_MEMBER, seenLine, tickState, type Message } from "@satchel/shared";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type Ref,
} from "react";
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
  type ThreadAction,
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

/** `latest` is the thread after the last action, for code that can't wait for the next render. */
function useThread() {
  const [state, setState] = useState(initialThreadState);
  const latest = useRef(state);
  const dispatch = useCallback((action: ThreadAction) => {
    latest.current = threadReducer(latest.current, action);
    setState(latest.current);
  }, []);
  return { state, latest, dispatch };
}

export function ThreadScreen({ conversationId }: ThreadScreenProps) {
  const me = useMe();
  const visible = usePageVisible();
  const connected = useLiveChats();
  const { state, latest, dispatch } = useThread();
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

  const olderRow = useRef<HTMLLIElement>(null);
  const olderButton = useRef<HTMLButtonElement>(null);
  const [olderState, setOlderState] = useState<OlderState>("button");
  const olderUnderWay = useRef(0);
  const focusWasInRow = useRef(false);
  const noteFocus = () => {
    focusWasInRow.current = olderRow.current?.contains(document.activeElement) === true;
  };

  const ask = async (query: { after?: number; before?: number }) => {
    const { conversation, messages, older } = await listMessages(
      conversationId,
      { ...query, limit: PAGE },
      { signal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
    );
    if (query.before !== undefined && older === undefined)
      throw new Error("This server has no pages of older messages.");
    if (query.before !== undefined) noteFocus();
    const more = older === undefined && messages.length === PAGE;
    dispatch({
      type: "loaded",
      conversation,
      messages,
      before: query.before,
      older,
      seenUpTo: conversation.members.find((member) => member.id === me.subject)?.seenUpTo,
      more,
      quiet: !atBottom.current,
    });
    return more || latest.current.cursor < (messages.at(-1)?.seq ?? 0);
  };
  const askOlder = async () => {
    const show = (next: OlderState) => {
      noteFocus();
      setOlderState(olderUnderWay.current > 0 ? "loading" : next);
    };
    olderUnderWay.current += 1;
    show("loading");
    let outcome: OlderState = "failed";
    try {
      await ask({ before: latest.current.oldest });
      outcome = "button";
    } finally {
      olderUnderWay.current -= 1;
      show(outcome);
    }
  };
  const loadOlder = () => {
    if (!latest.current.older || olderUnderWay.current > 0) return;
    askOlder().catch(() => {
      // The row above the first message says so.
    });
  };

  const fetchNew = async () => {
    let more = true;
    while (more) more = await ask(latest.current.loaded ? { after: latest.current.cursor } : {});
    while (!latest.current.settled) await askOlder();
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

  useEffect(() => unsent.follow(me.subject, conversationId, dispatch), [me.subject, conversationId, dispatch]);
  useEffect(
    () => unsent.stored(me.subject, conversationId, state.messages),
    [me.subject, conversationId, state.messages],
  );

  const forceBottom = useRef(false);
  const send = (text: string) => {
    forceBottom.current = true;
    unsent.send(me.subject, conversationId, text);
  };

  // The server may have a message kept from an earlier visit. A settled thread tells, or no page can be had.
  const unsentIsSure = state.settled || offline || loadError !== null;
  const pending = state.pending.filter((bubble) => unsentIsSure || sentHere(state, bubble.clientId));
  const count = bubbleCount({ ...state, pending });
  const listed = state.loaded || count > 0;

  const lastCount = useRef<number | null>(null);
  const [newBelow, setNewBelow] = useState(false);
  const newMessagesPill = usePresence(newBelow, DURATION_FAST_MS);

  const now = new Date();
  const timeline = buildTimeline(state.messages, pending, now);

  const firstRow = useRef<HTMLLIElement>(null);
  const firstPlace = useRef<{ row: HTMLLIElement; bottom: number } | null>(null);
  const noteFirstPlace = () => {
    const row = firstRow.current;
    firstPlace.current = row && { row, bottom: bottomInList(row) };
  };
  // What comes in or changes its height above the first message moves the scroller by as much, and the text stays.
  useLayoutEffect(() => {
    const was = firstPlace.current;
    if (scroller.current && was?.row.isConnected) scroller.current.scrollTop += bottomInList(was.row) - was.bottom;
  }, [state.oldest, state.older, olderState]);
  useLayoutEffect(noteFirstPlace);

  useLayoutEffect(() => {
    if (!focusWasInRow.current) return;
    focusWasInRow.current = false;
    (olderButton.current ?? olderRow.current ?? list.current)?.focus({ preventScroll: true });
  }, [state.older, olderState]);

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
      noteFirstPlace();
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
    if (el.scrollTop < el.clientHeight && olderState !== "failed") loadOlder();
  };
  const onNewMessages = () => {
    if (scroller.current) jumpToBottom(scroller.current);
  };

  const line = seenLine(state.messages, members, me.subject);
  const lineSeq = line?.seq ?? null;
  const [lineAtLoad, setLineAtLoad] = useState<{ seq: number | null; oldest: number } | null>(null);
  if (state.settled && lineAtLoad?.oldest !== state.oldest) setLineAtLoad({ seq: lineSeq, oldest: state.oldest });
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
      <div className={cn(screenBody, "[overflow-anchor:none]")} ref={scroller} onScroll={onScroll}>
        {!listed ? (
          loading
        ) : (
          <ol
            ref={list}
            className={cn("flex min-h-full flex-col justify-end gap-0.5 py-3 outline-none wide:px-6 wide:py-4", safeX)}
            aria-label="Messages"
            tabIndex={-1}
          >
            {state.older && <OlderRow state={olderState} row={olderRow} button={olderButton} onLoad={loadOlder} />}
            {!state.older && conversation && conversation.kind !== "inbox" && (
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
                  ref={message === state.messages[0] ? firstRow : undefined}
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

type OlderState = "button" | "loading" | "failed";

interface OlderRowProps {
  state: OlderState;
  row: Ref<HTMLLIElement>;
  button: Ref<HTMLButtonElement>;
  onLoad: () => void;
}

/**
 * Above the first message while the server has older ones. One height in every state, but for a failure on a phone,
 * whose words need a line of their own.
 */
function OlderRow({ state, row, button, onLoad }: OlderRowProps) {
  return (
    <li
      ref={row}
      tabIndex={-1}
      className="my-2 flex min-h-12 flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center text-compact text-ink-2"
    >
      {state === "loading" && <p role="status">Loading older messages…</p>}
      {state === "failed" && <p role="alert">Couldn’t load older messages.</p>}
      {state !== "loading" && (
        <Button ref={button} variant="quiet" onClick={onLoad}>
          Load older messages
        </Button>
      )}
    </li>
  );
}

/** How far the bottom of a row is from the top of its list. */
function bottomInList(row: HTMLLIElement): number {
  return row.getBoundingClientRect().bottom - (row.parentElement?.getBoundingClientRect().top ?? 0);
}

const pill = "rounded-pill bg-control px-3 py-1 text-small font-semibold text-muted";
const messageRow = "flex flex-col";
const ENTRANCE: Record<Entrance, string | undefined> = {
  none: undefined,
  sent: "motion-safe:animate-bubble-in",
  received: "motion-safe:animate-bubble-arrive",
};
