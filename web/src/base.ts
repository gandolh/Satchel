export function appBase(): string {
  const base = import.meta.env.BASE_URL || "/";
  return base.endsWith("/") ? base : `${base}/`;
}

export const API_BASE = "/satchel-api";

/** How long a request to Satchel may take before the app gives it up. */
export const REQUEST_TIMEOUT_MS = 10_000;
