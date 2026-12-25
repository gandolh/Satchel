let wait: () => Promise<void> | undefined = () => undefined;

/** `next` is what every request waits for that must not go out with another account's cookie. */
export function holdRequests(next: () => Promise<void> | undefined): void {
  wait = next;
}

/** Undefined while the cookie is known to be that of the account the page shows, so a request goes out at once. */
export function accountKnown(): Promise<void> | undefined {
  return wait();
}
