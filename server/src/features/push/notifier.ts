import type { Message } from "@satchel/shared";
import type { PushSession, StoredPushSubscription, Store } from "../../db/store.js";
import { deliverPush, pushServiceOf } from "../../../vendor/push/push-server.js";
import { pushPayloadFor, pushRecipients } from "./payload.js";
import type { SendPush } from "./sender.js";

export interface PushLog {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

/** Whether a push has to stay away from a device, by the session its subscription was saved in. */
export type SessionEnded = (subject: string, session: PushSession | null) => Promise<boolean>;

export interface PushNotifier {
  readonly publicKey: string | null;
  messageStored(message: Message): void;
  whenIdle(): Promise<void>;
}

export const pushOff: PushNotifier = {
  publicKey: null,
  messageStored() {},
  whenIdle: () => Promise.resolve(),
};

export interface PushNotifierDeps {
  store: Store;
  sessionEnded: SessionEnded;
  publicKey: string;
  send: SendPush;
  log: PushLog;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createPushNotifier({ store, sessionEnded, publicKey, send, log }: PushNotifierDeps): PushNotifier {
  const pending = new Set<Promise<void>>();

  async function deliver(subject: string, sub: StoredPushSubscription, payload: string): Promise<void> {
    const details = { subject, pushService: pushServiceOf(sub.endpoint) };
    if (await sessionEnded(subject, sub.session)) {
      store.forgetPushOfSession(sub.endpoint, sub.session?.idHash ?? null);
      log.info(details, "the session of a push subscription has ended; deleted");
      return;
    }
    const target = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
    const outcome = await deliverPush(send, target, payload);
    if (outcome.kind === "gone") {
      store.forgetPushEndpoint(sub.endpoint);
      log.info({ ...details, statusCode: outcome.statusCode }, "push subscription expired; deleted");
      return;
    }
    if (outcome.kind === "failed") {
      log.warn({ ...details, statusCode: outcome.statusCode, reason: outcome.reason }, "push not delivered");
      return;
    }
    store.markPushDelivered(sub.endpoint);
  }

  async function notify(message: Message): Promise<void> {
    const conversation = store.getConversation(message.conversationId, message.sender);
    if (conversation === null) return;
    const recipients = pushRecipients(conversation, message.sender).filter((subject) => store.isAccountActive(subject));
    if (recipients.length === 0) return;
    const payload = JSON.stringify(pushPayloadFor(conversation, message));
    await Promise.all(
      recipients.flatMap((subject) =>
        store.listPushSubscriptions(subject).map((sub) => deliver(subject, sub, payload)),
      ),
    );
  }

  return {
    publicKey,

    messageStored(message) {
      const task = new Promise<void>((resolve) => setImmediate(resolve))
        .then(() => notify(message))
        .catch((error: unknown) => {
          log.warn({ conversationId: message.conversationId, reason: reasonOf(error) }, "push notifications not sent");
        });
      pending.add(task);
      void task.finally(() => pending.delete(task));
    },

    async whenIdle() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },
  };
}
