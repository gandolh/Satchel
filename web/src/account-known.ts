let account: string | null = null;

/** Whom the auth gate has let in, by the account's id, or null for nobody. Every request made from then on names it. */
export function setPageAccount(id: string | null): void {
  account = id;
}

/** Read it when a request is made, before any wait, which can outlast the page the request was made on. */
export function pageAccount(): string | null {
  return account;
}

let wait: () => Promise<void> | undefined = () => undefined;

/** `next` is what every request waits for that must not go out with another account's cookie. */
export function holdRequests(next: () => Promise<void> | undefined): void {
  wait = next;
}

/** Undefined while the cookie is known to be that of the account the page shows, so a request goes out at once. */
export function accountKnown(): Promise<void> | undefined {
  return wait();
}
