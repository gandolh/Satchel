import { z } from "zod";
import { MAX_TEXT_LENGTH } from "./limits.js";

const timestamp = z.iso.datetime();

export const CONVERSATION_KINDS = ["inbox", "direct", "group"] as const;
export const conversationKindSchema = z.enum(CONVERSATION_KINDS);
export type ConversationKind = z.infer<typeof conversationKindSchema>;

export const memberSchema = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  seenUpTo: z.number().int().nonnegative(),
  seenAt: timestamp.nullable(),
});
export type Member = z.infer<typeof memberSchema>;

export const messageSchema = z.object({
  seq: z.number().int().positive(),
  conversationId: z.string().min(1),
  sender: z.string().min(1),
  clientId: z.uuid(),
  text: z.string(),
  sentAt: timestamp,
});
export type Message = z.infer<typeof messageSchema>;

export const conversationSummarySchema = z.object({
  id: z.string().min(1),
  kind: conversationKindSchema,
  title: z.string().nullable(),
  members: z.array(memberSchema),
  lastMessage: messageSchema.nullable(),
  unreadCount: z.number().int().nonnegative(),
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const personSchema = z.object({
  subject: z.string().min(1),
  displayName: z.string(),
});
export type Person = z.infer<typeof personSchema>;

export const messageTextSchema = z
  .string()
  .overwrite((text) => text.replace(/\r\n?/g, "\n"))
  .max(MAX_TEXT_LENGTH, `A message can be at most ${MAX_TEXT_LENGTH} characters.`)
  .regex(/\S/, "A message can't be empty or only spaces.");
export type MessageText = z.infer<typeof messageTextSchema>;
