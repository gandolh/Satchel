import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from "react";

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function isVisible(): boolean {
  return document.visibilityState === "visible";
}

export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, isVisible, () => true);
}

export interface PollingOptions {
  intervalMs: number;
  enabled?: boolean;
  resetKey?: string | number;
}

export function usePolling(task: () => unknown, { intervalMs, enabled = true, resetKey }: PollingOptions): void {
  const runTask = useEffectEvent(task);

  useEffect(() => {
    if (!enabled) return;
    let running = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const run = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      try {
        await runTask();
      } catch {
        // The task shows its own errors; the next tick tries again.
      } finally {
        running = false;
      }
    };
    const restart = () => {
      clearInterval(timer);
      timer = setInterval(() => void run(), intervalMs);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      void run();
      restart();
    };

    void run();
    restart();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, intervalMs, resetKey]);
}

export const WIDE_QUERY = "(min-width: 900px)";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
