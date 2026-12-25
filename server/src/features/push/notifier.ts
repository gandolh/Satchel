import type { Message, SignInAgainPush } from "@satchel/shared";
import type { StoredPushSubscription, Store } from "../../db/store.js";
import { deliverPush, pushServiceOf } from "../../../vendor/push/push-server.js";
import { pushPayloadFor, pushRecipients } from "./payload.js";
import type { SendPush } from "./sender.js";

export interface PushLog {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

/** What became of the session a device saved its subscription in. When it is over, the device gets no message. */
export type SessionCheck = (
  subject: string,
  sub: StoredPushSubscription,
) => Promise<"goes-on" | "over" | "over-at-ward">;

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
  checkSession: SessionCheck;
  publicKey: string;
  send: SendPush;
  log: PushLog;
}

/** The last push comes once, so it waits longer than a text for a device that is off. */
const LAST_PUSH_TTL_SECONDS = 14 * 24 * 60 * 60;

const lastPush = JSON.stringify({ kind: "sign-in-again" } satisfies SignInAgainPush);

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createPushNotifier({ store, checkSession, publicKey, send, log }: PushNotifierDeps): PushNotifier {
  const pending = new Set<Promise<void>>();

  /** Whether the device is still the account's, in the session it was checked in. */
  function stillSubscribed(subject: string, checked: StoredPushSubscription): boolean {
    return store
      .listPushSubscriptions(subject)
      .some((sub) => sub.endpoint === checked.endpoint && sub.session?.idHash === checked.session?.idHash);
  }

  /** The last push goes out for a subscription that is deleted, a text only for one that is still there. */
  async function deliver(subject: string, sub: StoredPushSubscription, payload: string): Promise<void> {
    const details = { subject, pushService: pushServiceOf(sub.endpoint) };
    const target = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
    const session = await checkSession(subject, sub);
    if (session !== "goes-on") {
      // Deleted before the last push goes out, so it goes out once however many messages come at the same time.
      if (!store.forgetPushOfSession(sub.endpoint, sub.session?.idHash ?? null)) return;
      log.info(details, "the session of a push subscription has ended; deleted");
      if (session === "over") return;
    } else if (!stillSubscribed(subject, sub)) {
      return;
    }
    const outcome =
      session === "goes-on"
        ? await deliverPush(send, target, payload)
        : await deliverPush(send, target, lastPush, LAST_PUSH_TTL_SECONDS);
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
