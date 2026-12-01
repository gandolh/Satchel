import { CLAUDE_MEMBER, type ConversationSummary, type Message } from "@satchel/shared";
import type { Store } from "../../db/store.js";
import type { Hub, HubLog } from "./hub.js";

export interface LivePublisher {
  messageStored(message: Message): void;
  seenMoved(conversationId: string, member: string): void;
  conversationCreated(conversationId: string, creator: string): void;
}

export interface LivePublisherDeps {
  hub: Hub;
  store: Store;
  log: HubLog;
}

function recipients(conversation: ConversationSummary): string[] {
  return conversation.members.map((member) => member.id).filter((id) => id !== CLAUDE_MEMBER);
}

export function createLivePublisher({ hub, store, log }: LivePublisherDeps): LivePublisher {
  function safely(what: string, details: object, publish: () => void): void {
    try {
      publish();
    } catch (err) {
      log.warn({ err, ...details }, `live ${what} event not published`);
    }
  }

  function conversationOf(conversationId: string, member: string): ConversationSummary {
    const conversation = store.getConversation(conversationId, member);
    if (conversation === null) throw new Error(`${member} is not a member of ${conversationId}`);
    return conversation;
  }

  return {
    messageStored(message) {
      const { conversationId } = message;
      safely("message", { conversationId }, () => {
        const conversation = conversationOf(conversationId, message.sender);
        hub.publish({ type: "message", conversationId, message }, recipients(conversation));
      });
    },

    seenMoved(conversationId, member) {
      safely("seen", { conversationId }, () => {
        const conversation = conversationOf(conversationId, member);
        const marker = conversation.members.find((m) => m.id === member);
        if (marker === undefined || marker.seenAt === null) throw new Error(`no seen marker for ${member}`);
        hub.publish(
          { type: "seen", conversationId, member, seenUpTo: marker.seenUpTo, seenAt: marker.seenAt },
          recipients(conversation),
        );
      });
    },

    conversationCreated(conversationId, creator) {
      safely("conversation", { conversationId }, () => {
        for (const member of recipients(conversationOf(conversationId, creator))) {
          hub.publish({ type: "conversation", conversation: conversationOf(conversationId, member) }, [member]);
        }
      });
    },
  };
}
