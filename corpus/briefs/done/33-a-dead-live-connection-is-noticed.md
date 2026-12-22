# Brief 33: A dead live connection is noticed

**Depends on:** none. Build it after brief 31, because briefs 28 to 31 change the same model.

**Builder:** Opus: a timer in the live client, and a model that follows it.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

You have a chat open and the live connection dies, but nobody tells the page. That can happen when a router restarts,
or when the signal is gone for a minute and the phone doesn't say that it is offline. After this brief the page
notices within a minute, connects again and shows what it missed.

Today the page waits for as long as you look at it. It believes that it is live, so it doesn't poll, and no sign
appears. Your friend's messages are missing. When you then write something yourself, the server moves your marker past
them. Your friend reads "Seen", and your list shows no unread message.

The server does check: `server/src/features/live/socket.ts:61-69` pings every 25 seconds and drops a socket that
doesn't answer. But a browser answers pings by itself and never shows them to the page, so `web/src/live.ts` can't
tell a quiet connection from a dead one. `corpus/wiki/status.md` lists this under "Known", and the model of the chat
leaves it out.

## Decisions

All settled. None is open.

- **The server also sends a small text message with each ping**, `{"type":"beat"}`, every 25 seconds. The ping stays.
- **It isn't a live event.** `liveEventSchema` doesn't change. An older page ignores a type it doesn't know
  (`parseLiveFrame` returns null).
- **The page closes a connection that has been silent for 60 seconds** and connects again at once, the way it does
  after it was away. Every message from the server restarts the count.
- **The count starts with the first beat on that connection.** A page that is newer than its server works as today.
- **A hidden page doesn't reconnect**, as today. It does so when it is shown again.
- **No new text on the screen.**

## Files you OWN

- `shared/src/api.ts` (one constant), `server/src/features/live/socket.ts`, `server/src/features/live/hub.test.ts`,
  `server/src/features/live/live.test.ts`
- `web/src/live.ts`, `web/src/live.test.ts`, `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `docs/architecture.md`, `corpus/`

## Files you must NOT touch

- `web/src/thread/ThreadScreen.tsx`, `web/src/polling.ts`, `server/src/features/live/hub.ts`

## What to do

1. Follow the verify-thread-catch-up skill. `web/src/live.ts` is covered. Add the dead connection to the model as a
   step, first without the fix and then with it, and take the point out of "What it covers, and what it doesn't".
2. Write the client's tests with a made-up socket and clock: silence after a beat reconnects, silence without any beat
   doesn't, an event counts as a sign of life, a hidden page waits.
3. Add the beat to the server's timer and the count to the client.
4. Test that "seen" isn't sent while the page is hidden. No test checks that today: without the `visible` condition at
   `ThreadScreen.tsx:140` all 245 web tests still pass.
5. Remove the first point under "Known" in `corpus/wiki/status.md`.

## Acceptance

- A replay on the real chat screen: the socket stops delivering without a close event, a friend's message is stored,
  and it is on the screen after at most 60 seconds and one reconnect.
- With a server that sends no beat, ten quiet minutes cause no reconnect.
- The model's runs give their recorded results.
- `npm run check` exits 0. Deploy step: `all`, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 33)". `LIVE_BEAT` in the contract is the text of the beat. `socket.ts` sends it, and
`web/src/live.ts` closes a connection that was silent for 60 seconds after a beat and opens a new one at once. A hidden
page drops the silent connection and opens the new one when it is shown.

- **One beat more than decided:** the server also sends one as the socket opens. With the pings alone, a connection that
  dies in its first 25 seconds has had no beat, so the count never starts and the page waits for ever. The model shows
  that path in `CatchUp.late-beat.cfg`. A phone opens a new connection each time it comes back to Satchel, so this is a
  common moment.
- **The model** has the dead connection as a step. `CatchUp.no-beat.cfg` breaks `EveryMessageIsOnTheScreen`, as the code
  did, and `CatchUp.today-dead.cfg` holds. `socket.ts` is a covered file now.
- **Tests.** The replay stops the socket without a close event, and the message is there after 60 seconds and one
  reconnect. Ten quiet minutes without a beat cause none. "Seen" isn't sent while the page is hidden.

Ready for deploy: `node cli.ts satchel all` from vps-deploy. Either half works with an older other half.
