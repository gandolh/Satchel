import type { ConversationSummary } from "@satchel/shared";

/**
 * Takes away the notification of every chat with no unread message: each one's tag is its conversation. Where there is
 * no service worker, no permission or no way to list them, nothing happens.
 */
export async function closeReadNotifications(
  conversations: readonly Pick<ConversationSummary, "id" | "unreadCount">[],
): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration === undefined) return;
    const read = new Set(conversations.filter((chat) => chat.unreadCount === 0).map((chat) => chat.id));
    for (const notification of await registration.getNotifications()) {
      if (read.has(notification.tag)) notification.close();
    }
  } catch {
    // The notification stays, as it did before the page looked.
  }
}
