import { CLAUDE_MEMBER, LIVE_CLOSE_TOO_MANY_SOCKETS, liveEventSchema, type LiveEvent } from "@satchel/shared";

export const SOCKET_OPEN = 1;

export const LIVE_SOCKETS_PER_SUBJECT = 10;

export interface LiveSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface HubLog {
  warn(details: object, message: string): void;
}

export interface Hub {
  add(subject: string, socket: LiveSocket): () => void;
  publish(event: LiveEvent, subjects: readonly string[]): string[];
  socketCount(subject: string): number;
}

export function createHub(log?: HubLog): Hub {
  const sockets = new Map<string, Set<LiveSocket>>();

  return {
    add(subject, socket) {
      const mine = sockets.get(subject) ?? new Set<LiveSocket>();
      while (mine.size >= LIVE_SOCKETS_PER_SUBJECT) {
        const oldest = mine.values().next().value;
        if (oldest === undefined) break;
        mine.delete(oldest);
        try {
          oldest.close(LIVE_CLOSE_TOO_MANY_SOCKETS, "too many open sockets");
        } catch (err) {
          log?.warn({ err, subject }, "closing the oldest live socket failed");
        }
      }
      mine.add(socket);
      sockets.set(subject, mine);
      return () => {
        const current = sockets.get(subject);
        if (current === undefined) return;
        current.delete(socket);
        if (current.size === 0) sockets.delete(subject);
      };
    },

    publish(event, subjects) {
      const data = JSON.stringify(liveEventSchema.parse(event));
      const missed: string[] = [];
      for (const subject of new Set(subjects)) {
        if (subject === CLAUDE_MEMBER) continue;
        let reached = false;
        for (const socket of sockets.get(subject) ?? []) {
          if (socket.readyState !== SOCKET_OPEN) continue;
          try {
            socket.send(data);
            reached = true;
          } catch (err) {
            log?.warn({ err, subject, type: event.type }, "live event not sent to one socket");
          }
        }
        if (!reached) missed.push(subject);
      }
      return missed;
    },

    socketCount(subject) {
      let open = 0;
      for (const socket of sockets.get(subject) ?? []) if (socket.readyState === SOCKET_OPEN) open += 1;
      return open;
    },
  };
}
