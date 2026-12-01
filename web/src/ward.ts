import { configureAuth, getAuthClient } from "../vendor/ward/ward-auth-react.js";
import { API_BASE, appBase } from "./base";

export const AUTH_BASE_PATH = `${API_BASE}/auth`;

export function setUpAuth(): void {
  configureAuth({ basePath: AUTH_BASE_PATH });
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
