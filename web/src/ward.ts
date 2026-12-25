import { configureAuth, getAuthClient } from "../vendor/ward/ward-auth-react.js";
import { accountKnown } from "./account-known";
import { API_BASE, appBase, REQUEST_TIMEOUT_MS } from "./base";

export const AUTH_BASE_PATH = `${API_BASE}/auth`;

export function setUpAuth(): void {
  configureAuth({ basePath: AUTH_BASE_PATH, fetch: ofThisAccount(oneAtATime(fetchInTime)) });
}

const SIGN_OUTS = new Set([`${AUTH_BASE_PATH}/logout`, `${AUTH_BASE_PATH}/ward/logout`]);

/**
 * A change to the account waits until it is known to be the one on the page. It waits before it queues, since the
 * question may need the queue itself. A sign-out goes at once: it must work when nobody can tell whose session it is.
 */
function ofThisAccount(request: typeof fetch): typeof fetch {
  return async (input, init) => {
    const changes = init?.method === "POST" && !(typeof input === "string" && SIGN_OUTS.has(input));
    if (changes) await accountKnown();
    return request(input, init);
  };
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
