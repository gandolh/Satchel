---
title: Unslop Satchel's UI text and look
created: 2026-12-01
status: done
---

The findings and the reasons are in [the wiki page](../wiki/ai-tells.md). Promoted to
[brief 15](../briefs/done/15-unslop-the-ui-text-and-look.md) on 2026-12-11 (owner's go 2026-12-09) and built the same day. Quoted strings keep the source's apostrophes. Paths are under `web/src/`
unless they start with `server/`.

## The words

### Sign-in and Ward messages

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `auth/messages.ts:40` | `Ward is unreachable right now. Sign in with your password.` | `Ward isn’t answering right now. Sign in with your password.` | 11 |
| `auth/AuthGate.test.ts:96` | `Ward is unreachable right now. Sign in with your password.` | `Ward isn’t answering right now. Sign in with your password.` | 11 (test moves with the string) |
| `auth/messages.ts:61` | `That round trip expired. Try again.` | `That sign-in expired. Try again.` | 11 |
| `auth/messages.ts:91` | `Something went wrong. Try again.` | `Couldn’t finish that. Try again.` | 25, 27 |
| `auth/AuthGate.test.ts:150` | `Something went wrong. Try again.` | `Couldn’t finish that. Try again.` | 25, 27 (test moves) |
| `auth/AuthGate.test.ts:152` | `Something went wrong. Try again.` | `Couldn’t finish that. Try again.` | 25, 27 (test moves) |

### Settings

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `settings/SignInMethods.tsx:128` | `so you can still get in when Ward isn&rsquo;t reachable.` | `so you can still get in when Ward isn&rsquo;t answering.` | 11 |
| `settings/ConnectClaude.tsx:153` | `Couldn't copy. The line is selected: copy it yourself.` | `Couldn't copy. The line is selected. Copy it yourself.` | 14 |
| `settings/Notifications.tsx:79` | `Retry` | `Try again` | 11 |
| `settings/Notifications.test.ts:31` | `toContain("Retry")` | `toContain("Try again")` | 11 (test moves) |

### Gate, chats and thread

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `auth/AuthGate.tsx:101` | `<Button onClick={onRetry}>Retry</Button>` | `<Button onClick={onRetry}>Try again</Button>` | 11 |
| `auth/AuthGate.test.ts:73` | `toContain(">Retry</button>")` | `toContain(">Try again</button>")` | 11 (test moves; its title at `:70` says `offers Retry`) |
| `people/NewChat.tsx:18` | `Something went wrong. Try again.` | `Couldn’t finish that. Try again.` | 25, 27 |
| `people/NewChat.tsx:213` | `` `. That's the most a group can have (${GROUP_MEMBERS_MAX}).` `` | `` `. That’s the most a group can have (${GROUP_MEMBERS_MAX}).` `` | 19 (the board draws it curly) |
| `thread/ThreadScreen.tsx:287` | `Can't reach Satchel. Trying again.` | `Can’t reach Satchel. Trying again.` | 19 (the board draws it curly) |

### Server

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `server/src/plugins/errors.ts:13` | `Something went wrong on the server.` | `The server hit an error. Try again later.` | 25, 27 |
| `server/src/features/conversations/routes.ts:19` | `No such conversation` | `No such chat.` | 11 (nothing asserts it) |
| `server/src/app.test.ts:145` | `Something went wrong on the server.` | `The server hit an error. Try again later.` | 25, 27 (test moves) |

## The look

### Settings

| File and line | Today | Fix | Rule |
|---|---|---|---|
| `settings/ConnectClaude.tsx:170` | Each token row is `rounded-md border border-line p-3` inside the card | Drop the per-row box; put a `border-t border-line` between rows (the list becomes `divide-y`) | Cards in cards |
