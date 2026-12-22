# Brief 32: An unsent message is still there when you come back

**Depends on:** brief 27, whose store of half-typed text this one copies. Build it after brief 31, because briefs 27
to 31 change the same file and the same model.

**Builder:** Opus: a part of the thread's state moves, and a checked model follows it.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

You write an idea with no signal and press Send. "Not sent. Tap to retry" appears. You go back to the list, and later
you open the chat again. The message is still there, and one tap sends it.

Today it is gone, and nothing says so. `ThreadScreen.tsx` keeps unsent messages in its own `useReducer` state (`:59`),
and the screen is thrown away when you leave the chat. The same happens in three more cases:

- You press Back while it says "Sending…", and then the send fails.
- You turn a phone that is 900 px or more long. The app changes to the wide layout, which builds the screen anew.
- The page reloads. A tap on a notification for another chat does that too, through `focused.navigate(url)` in
  `web/src/sw.ts:59`.

`corpus/wiki/decisions.md` says "A failed send stays in the chat with Retry". That is the rule this brief makes true.

## Decisions

All settled. None is open.

- **Unsent messages live in a module, `web/src/thread/unsent.ts`**, with a copy in the tab's `sessionStorage`, one
  list per account and conversation. Brief 27 keeps half-typed text the same way.
- **The module also does the sending.** So an answer that comes after you left the chat still counts: a success
  removes the message, a failure marks it "Not sent".
- **After a reload a message that was "Sending…" shows as "Not sent. Tap to retry".** Its client ID stays the same, so
  a retry never stores it twice.
- **Nothing is sent by itself.** There is still no outbox.
- **A message the server has is never shown as unsent.** `reconcilePending` in `model.ts` already takes it away when
  the stored one arrives. The module's list follows.
- **The Sign out button deletes the lists.** A session that ran out keeps them, and only the same account sees them
  again.
- **The chat list shows no mark for an unsent message.** Nobody asked for one.

## Files you OWN

- A new `web/src/thread/unsent.ts` with its test, `web/src/thread/ThreadScreen.tsx`, `web/src/thread/model.ts`,
  `web/src/thread/model.test.ts`, `web/src/thread/catch-up.replay.test.ts`
- The place where brief 27 clears its drafts at sign-out
- `.claude/skills/verify-thread-catch-up/`, `docs/user-flows.md`, `corpus/`

## Files you must NOT touch

- `server/`, `web/src/live.ts`, `web/src/sw.ts`, `web/src/share/`

## What to do

1. Follow the verify-thread-catch-up skill. `ThreadScreen.tsx` and `model.ts` are covered, and `Sending.tla` holds the
   two rules that matter here: a message is stored once, and it is there once.
2. Write the module with its tests, storage that is blocked or full included.
3. Let the screen start with the module's list and follow its changes. `post` moves into the module.
4. Test the retry with the real screen: the second request has the same client ID as the first. No test checks that
   today. With a new ID in `retry` all 245 web tests still pass.
5. Update the first chart and the sentence "It is kept only as long as the chat is open" in `docs/user-flows.md`, and
   "Nothing is kept across a page reload" in `corpus/wiki/messages-and-seen.md`.

## Acceptance

- With the network off: send, press Back, open the chat. The message is there with "Not sent. Tap to retry". The same
  holds after a reload and at 412x915 turned to 915x412.
- Press Back while a send is under way and let it fail. The message is there when you come back.
- Let the answer get lost after the server stored the message, leave and come back. The message is there once, with a
  tick.
- Sign out and sign in as somebody else in the same tab. Nothing of the first account is there.
- The model's runs give their recorded results, and the replay passes.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 32)". `web/src/thread/unsent.ts` holds the unsent messages of the tab, sends them and
keeps a copy in `sessionStorage` under `satchel:unsent:<account>:<conversation>`. The open chat follows it through the
reducer's own actions. The sign-out in `web/src/thread/drafts.ts` deletes these copies with the drafts, in every tab.

- **One message, stored once.** The client ID is made at Send and kept with the text, also over a reload. `messages.client_id`
  is unique, and the server answers a second try with the stored row. The replay presses "Tap to retry" on the real screen
  and compares the two IDs.
- **What the server may have isn't called unsent.** A message kept from an earlier visit shows once the last page is in, or
  can't be had. With no network the chat shows "Couldn't load this chat. Retrying." with the message below it.
- **A message the server refused is kept too**, with its reason and without a retry, until the sign-out or the tab closes.
- **The model.** `Sending.tla` has leaving the chat, coming back and a reload. `Sending.today.cfg` holds, and
  `Sending.screen-only.cfg` breaks `YourMessageIsThereOnce` with the message held by the screen, as before.

Walked in Chromium with a stubbed API at 412x915, turned to 915x412. Ready for deploy: `node cli.ts satchel deploy` from
vps-deploy.
