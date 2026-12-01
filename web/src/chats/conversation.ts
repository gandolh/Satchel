import {
  CLAUDE_DISPLAY_NAME,
  CLAUDE_MEMBER,
  tickState,
  type ConversationSummary,
  type LiveEvent,
  type Member,
  type TickState,
} from "@satchel/shared";

export function hasClaude(conversation: ConversationSummary): boolean {
  return conversation.members.some((member) => member.id === CLAUDE_MEMBER);
}

export const INBOX_SUBTITLE = "Ideas inbox";

function others(conversation: ConversationSummary, me: string): Member[] {
  return conversation.members.filter((member) => member.id !== me);
}

export function conversationTitle(conversation: ConversationSummary, me: string): string {
  if (conversation.kind === "inbox") return CLAUDE_DISPLAY_NAME;
  if (conversation.title) return conversation.title;
  const names = others(conversation, me).map((member) => member.displayName);
  if (conversation.kind === "direct") return names[0] ?? "Chat";
  return names.join(", ") || "Group";
}

export function conversationSubtitle(conversation: ConversationSummary, me: string): string {
  if (conversation.kind === "inbox") return INBOX_SUBTITLE;
  if (conversation.kind === "group") {
    return ["You", ...others(conversation, me).map((member) => member.displayName)].join(", ");
  }
  return "";
}

export interface MessagePreview {
  sender: string | null;
  text: string;
  tick: TickState | null;
}

export function lastMessagePreview(conversation: ConversationSummary, me: string): MessagePreview | null {
  const message = conversation.lastMessage;
  if (message === null) return null;
  const text = message.text.replace(/\s+/gu, " ").trim();
  if (message.sender === me) {
    return { sender: "You", text, tick: tickState(message, conversation.members, me) };
  }
  const sender =
    conversation.kind === "group"
      ? (conversation.members.find((member) => member.id === message.sender)?.displayName ?? null)
      : null;
  return { sender, text, tick: null };
}

export function sortConversations(conversations: readonly ConversationSummary[]): ConversationSummary[] {
  return [...conversations].sort((a, b) => {
    const aInbox = a.kind === "inbox";
    const bInbox = b.kind === "inbox";
    if (aInbox !== bInbox) return aInbox ? -1 : 1;
    return (b.lastMessage?.seq ?? 0) - (a.lastMessage?.seq ?? 0);
  });
}

export function withMarker(members: readonly Member[], id: string, seenUpTo: number, seenAt: string): Member[] {
  const index = members.findIndex((member) => member.id === id);
  const current = members[index];
  if (current === undefined || seenUpTo <= current.seenUpTo) return members as Member[];
  const next = [...members];
  next[index] = { ...current, seenUpTo, seenAt };
  return next;
}

export function withNewerMarkers(base: ConversationSummary, other: ConversationSummary): ConversationSummary {
  let members = base.members;
  for (const member of other.members) {
    if (member.seenAt !== null) members = withMarker(members, member.id, member.seenUpTo, member.seenAt);
  }
  return members === base.members ? base : { ...base, members };
}

export interface LiveListUpdate {
  conversations: ConversationSummary[];
  stale: boolean;
}

export function applyLiveEvent(conversations: ConversationSummary[], event: LiveEvent, me: string): LiveListUpdate {
  if (event.type === "conversation") {
    const others = conversations.filter((conversation) => conversation.id !== event.conversation.id);
    return { conversations: sortConversations([...others, event.conversation]), stale: false };
  }

  const index = conversations.findIndex((conversation) => conversation.id === event.conversationId);
  const current = conversations[index];
  if (current === undefined) return { conversations, stale: true };

  let next: ConversationSummary;
  let stale = false;
  if (event.type === "message") {
    const { message } = event;
    if (current.lastMessage !== null && message.seq <= current.lastMessage.seq) return { conversations, stale: false };
    next = {
      ...current,
      lastMessage: message,
      members: withMarker(current.members, message.sender, message.seq, message.sentAt),
      unreadCount: message.sender === me ? 0 : current.unreadCount + 1,
    };
  } else {
    const members = withMarker(current.members, event.member, event.seenUpTo, event.seenAt);
    if (members === current.members) return { conversations, stale: false };
    next = { ...current, members };
    if (event.member === me) {
      if (current.lastMessage === null || event.seenUpTo >= current.lastMessage.seq) next.unreadCount = 0;
      else stale = true;
    }
  }

  const updated = [...conversations];
  updated[index] = next;
  return { conversations: event.type === "message" ? sortConversations(updated) : updated, stale };
}
