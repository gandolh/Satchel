import {
  CLAUDE_MEMBER,
  PUSH_BODY_MAX_LENGTH,
  type ConversationSummary,
  type Message,
  type PushPayload,
} from "@satchel/shared";

export function pushRecipients(conversation: ConversationSummary, sender: string): string[] {
  return conversation.members.map((member) => member.id).filter((id) => id !== sender && id !== CLAUDE_MEMBER);
}

export function pushPayloadFor(conversation: ConversationSummary, message: Message): PushPayload {
  const sender = conversation.members.find((member) => member.id === message.sender)?.displayName ?? message.sender;
  const title = conversation.kind === "group" && conversation.title ? `${sender} in ${conversation.title}` : sender;
  const body = Array.from(message.text).slice(0, PUSH_BODY_MAX_LENGTH).join("");
  return { conversationId: conversation.id, title, body };
}
