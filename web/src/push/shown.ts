import type { ConversationSummary } from "@satchel/shared";

/**
 * Closes the notifications this app shows whose tag `matches`. Where there is no service worker, no permission or no
 * way to list them, nothing happens.
 */
async function closeWhere(matches: (tag: string) => boolean): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration === undefined) return;
    for (const notification of await registration.getNotifications()) {
      if (matches(notification.tag)) notification.close();
    }
  } catch {
    // The notifications stay, as they did before the page looked.
  }
}

/**
 * Takes away the notification of every chat with no unread message: each one's tag is its conversation. `chats` is read
 * once the notifications are listed, so a message that came meanwhile counts.
 */
export function closeReadNotifications(
  chats: () => readonly Pick<ConversationSummary, "id" | "unreadCount">[],
): Promise<void> {
  return closeWhere((tag) => chats().some((chat) => chat.id === tag && chat.unreadCount === 0));
}

export function closeAllNotifications(): Promise<void> {
  return closeWhere(() => true);
}
