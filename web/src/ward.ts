import { ACCOUNT_HEADER, errorResponseSchema } from "@satchel/shared";
import { configureAuth, getAuthClient } from "../vendor/ward/ward-auth-react.js";
import { accountKnown, pageAccount } from "./account-known";
import { API_BASE, appBase, REQUEST_TIMEOUT_MS } from "./base";

export const AUTH_BASE_PATH = `${API_BASE}/auth`;

export function setUpAuth(): void {
  configureAuth({ basePath: AUTH_BASE_PATH, fetch: ofThisAccount(oneAtATime(fetchInTime)) });
}

const SIGN_OUTS = new Set([`${AUTH_BASE_PATH}/logout`, `${AUTH_BASE_PATH}/ward/logout`]);

/**
 * Every change names the account of the page it was made on, and the server refuses it for another one. A change to the
 * account also waits until it is known to be the one on the page. It waits before it queues, since the question may need
 * the queue itself. The two sign-outs aren't held back here: they must work when nobody can tell whose session it is,
 * and their buttons ask first.
 */
function ofThisAccount(request: typeof fetch): typeof fetch {
  return async (input, init) => {
    if (init?.method !== "POST") return request(input, init);
    const headers = new Headers(init.headers);
    const account = pageAccount();
    if (account !== null) headers.set(ACCOUNT_HEADER, account);
    if (!(typeof input === "string" && SIGN_OUTS.has(input))) await accountKnown();
    const response = await request(input, { ...init, headers });
    // The gate goes over to whoever is signed in before the button hears of the refusal.
    if (await refusedForAnother(response)) await getAuthClient().refresh();
    return response;
  };
}

/** The library has 409s of its own, such as a username that is taken. */
async function refusedForAnother(response: Response): Promise<boolean> {
  if (response.status !== 409) return false;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  return errorResponseSchema.safeParse(body).data?.error.code === "other_account";
}

/**
 * The session client's requests wait for each other. The answer to a session check from before a sign-in would
 * otherwise undo the sign-in when it comes after it.
 */
function oneAtATime(request: typeof fetch): typeof fetch {
  let last: Promise<unknown> = Promise.resolve();
  return (input, init) => {
    const answer = last.then(() => request(input, init));
    last = answer.catch(() => undefined);
    return answer;
  };
}

/**
 * `fetch` under the app's time limit. It reads the whole answer here, so one that stops halfway fails like a lost
 * connection, which the session client knows what to do with.
 */
async function fetchInTime(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const body = await response.arrayBuffer();
  return new Response(body.byteLength === 0 ? null : body, { status: response.status, headers: response.headers });
}

export function sessionEnded(): void {
  try {
    void getAuthClient()
      .refresh()
      .catch(() => undefined);
  } catch {
    // Not configured (a test that never ran `setUpAuth`): nothing is listening.
  }
}

const MAX_RETURN_LENGTH = 512;

export function returnToFor(location: Pick<Location, "pathname">, base: string = appBase()): string {
  const path = location.pathname;
  const fits =
    path.startsWith(base) && !path.startsWith("//") && path.length <= MAX_RETURN_LENGTH && !/[\\\s]/.test(path);
  return fits ? path : base;
}
