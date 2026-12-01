import type { Message } from "@satchel/shared";
import type { StoredPushSubscription, Store } from "../../db/store.js";
import { pushPayloadFor, pushRecipients } from "./payload.js";
import type { SendPush } from "./sender.js";

export interface PushLog {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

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
  publicKey: string;
  send: SendPush;
  log: PushLog;
}

const GONE: ReadonlySet<number> = new Set([404, 410]);

function statusOf(error: unknown): number | undefined {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : undefined;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function pushServiceOf(endpoint: string): string {
  return URL.canParse(endpoint) ? new URL(endpoint).host : "unknown";
}

export function createPushNotifier({ store, publicKey, send, log }: PushNotifierDeps): PushNotifier {
  const pending = new Set<Promise<void>>();

  async function deliver(subject: string, sub: StoredPushSubscription, payload: string): Promise<void> {
    const details = { subject, pushService: pushServiceOf(sub.endpoint) };
    try {
      await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
    } catch (error) {
      const statusCode = statusOf(error);
      if (statusCode !== undefined && GONE.has(statusCode)) {
        store.forgetPushEndpoint(sub.endpoint);
        log.info({ ...details, statusCode }, "push subscription expired; deleted");
        return;
      }
      log.warn({ ...details, statusCode, reason: reasonOf(error) }, "push not delivered");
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
