---
summary: How the web app looks and behaves. A conventional messenger (chat list, thread, composer, settings) with no metaphor; the Clay on graphite colour and type tokens for light and dark; the tick, "Seen" and failed-send states; the motion and its reduced-motion paths; phone-first layout and the PWA install. Read before any UI brief.
updated: 2026-12-24
---

# Design

The owner prefers familiar UI over a bold metaphor: navigation must look like
any messenger. The mockups are in the design artifact linked from
[overview.md](overview.md).

## Screens

- **Chats.** A list. The Ideas inbox is pinned first with Claude's avatar (a
  green circle with "C"), then the other conversations by latest message. Each
  row: avatar, name, last message preview, time, and either an unread badge
  or, when my message is last, its tick.
- **Thread.** Header with back arrow, avatar, name and a one-line subtitle
  ("Ideas inbox", or the member names of a group). Day separators ("Today",
  "Yesterday", then dates). My bubbles on the right in the accent colour,
  others on the left on the surface colour, with the sender's name in groups.
  Composer at the bottom: a text field that grows to five lines and a Send
  button, 48 px tall, the thread's one filled primary (empty, it is a pale clay
  wash with muted text). Enter sends on desktop; Shift+Enter is a new line.
- **Settings.** Signed-in name and Sign out, then Notifications (everyone),
  then Connect Claude (the owner only).

Phone first: the thread and the list are full-screen views on a phone, with
a bottom tab bar (Chats, Settings) that hides inside a thread. On the chat
list a 56 px clay New chat button sits bottom right, 16 px above the tab bar.
From 900px up, a 72px side rail (the clay S, Chats, Settings) sits left of a
340px list, and the thread or Settings fills the rest; there is no back arrow
and no tab bar, and the pencil is in the list header. See
[decisions.md](decisions.md), "The redesign: Clay on graphite".

## Message states

| State | Look |
|---|---|
| Sending | bubble at full colour; its meta line reads "Sending…", no tick |
| Sent, not seen by everyone | one drawn tick, spoken "Sent" |
| Seen by everyone else | two drawn ticks, spoken "Seen" |
| Not sent | surface-coloured bubble with a dashed border in `--bad`, and "Not sent. Tap to retry" under it; a refused one has the server's reason and "Delete" there |
| Seen line | small muted text under the last seen message: "Seen 21:40" (one other member) or "Seen by Maria, Andrei" (group) |

Group and one-to-one threads show a small centred pill at the top: "Claude has
no access to this chat". The inbox doesn't.

## Tokens

The tokens live in `@theme` in `web/src/styles/index.css`, the app's one
stylesheet. A colour is `--color-<name>` (so `bg-surface`, `text-muted`) and holds
both themes in one `light-dark()` value; `color-scheme` on `<html>` picks one.
Graphite neutrals, one clay accent. Light values first, dark in brackets.

```
bg        #F0F3F6  (#101419)    the thread, the forms' page
surface   #FCFEFF  (#1F2329)    the chat list, bars, composer, cards
sunk      #EAEDF2  (#151A1F)    input fill
control   #E1E5EA  (#2E333A)    secondary buttons, avatars, day pills
row-hover #F2F5F8  (#262B31)    a chat row under the pointer
line      #DBDEE3  (#363B41)    dividers, bar and bubble edges
outline   #70757C  (#81878D)    edges that must be seen: fields, checkbox, switch
ink       #181B1F  (#E6EAEE)    names and message text
ink-2     #3F4348  (#C4C8CC)    previews, secondary text
muted     #5C6167  (#A0A5AB)    times, hints, tab labels
accent    #9E4502  (#EB9C6A)    unread, links, Send, the New chat button
accent-ink #FFFDFC (#1E130E)    text on accent
accent-soft #F9E3D6 (#412A1E)   the current tab, a picked person, an empty Send
sent      #9E4502  (#7B3C17)    my bubbles (on-sent, on-sent-meta for text and ticks)
bubble-in #FCFEFF  (#282D34)    other people's bubbles
ok        #176E4A  (#66C093)    Claude's avatar (ok-soft, on-ok-soft: the Ideas inbox row)
bad       #B02B27  (#F98F87)    not-sent state, Sign out
rail, on-rail, rail-current, on-rail-current   the side rail
focus, focus-rail                              every focus ring
```

Also `control-hover`, `accent-press`, `on-accent-soft`, `on-ok`, two mixes
(`row-pinned-hover`, `row-pinned-current`) and one shadow (`float`: soft in light, a
hairline alone in dark, where the surface is lifted instead). Spacing is
Tailwind's own scale (4 px a step). Radii: `sm` 6, `md` 10, `bubble` 18, `pill`.
Sizes: `--width-list` (the 340 px column beside the 72 px rail) and
`--height-bar` (56 px). The type scale: `small` 12/16, `compact` 14/20, `body` and
`input` 16/24, `heading` 20/28 at 700, `hero` 28 (the large brand mark). Tailwind's
own colour, text, radius, shadow and breakpoint scales are cleared, so `text-sm`
yields nothing.

Type: Rethink Sans (400, 600, 700; latin and latin-ext) for everything, IBM Plex
Mono only in Settings for the token. Self-host the font files with the build
(`@fontsource/rethink-sans`, pinned); don't load Google Fonts at runtime.
Motion is in its own section below.

Theme: a Light / Dark / System choice in Settings, kept on the device
(`localStorage`, key `satchel.theme`; a choice under the older bare `theme`
key is carried over once), light on a first visit even when the system is dark. The store
and its boot script come from the vendored `theme` 1.1.0 library (since 2026-12-20), with the options in
`web/src/settings/theme-options.ts`; the boot script, which `themeBoot` in `web/vite.config.ts` puts in the
page's `<head>`, sets `data-theme` on `<html>` and the `color-scheme` meta before the first paint, and the
browser bar's colour (the accent of each theme: `THEME_COLOR`, the boot script, the manifest) follows it. A dark theme is the same tokens, not `dark:`
classes. The rail layout starts at 900 px: the `wide:` variant, and
`WIDE_QUERY` in `web/src/polling.ts`, which a test keeps equal.

## Motion

Until 2026-12-02 this page said: "Motion is colour only, 120 ms, and none under
reduced motion." Brief 10 overrode the first half on 2026-12-02, after the owner
asked for more life in the interactions with the layout kept as it is. The
last part stays, and is wider now: nothing moves under reduced motion.

- Motion uses `transform` and `opacity` only. No element moves, grows or is
  added for it, so the pinned scroll and the composer's height never shift.
- The tokens are in `@theme`: `--duration-fast` 120 ms, `--duration-base`
  200 ms, `--ease-out` `cubic-bezier(0.16, 1, 0.3, 1)` and `--ease-in`
  `cubic-bezier(0.7, 0, 0.84, 0)`. Tailwind's own easings are cleared, so
  these are the app's. Keyframes are `--animate-*` tokens beside them.
- A sent bubble rises 12 px over 200 ms. A bubble that arrives while you are
  at the bottom rises 8 px over 180 ms; higher up, nothing moves and the "New
  messages" pill shows instead. A tick draws its stroke over 160 ms, the
  second one when the message is seen. The "Seen" line and the offline line
  fade in over 160 ms. The pill scales in from 0.96 over 160 ms and out over
  120 ms on `--ease-in`. The Send button, pressed, scales to 0.96 in 90 ms
  and back in 120 ms: `Button`'s `press` prop, which swaps the colour fade
  for the `press` utility (the same 120 ms colour fade plus the scale). Every
  `Button` presses since brief 11 (`press` defaults to on); the new-chat button
  does too. Colour changes keep their 120 ms fade.
- Screens move with a View Transition (`withTransition` in `web/src/motion.ts`,
  called by `navigate` and the `popstate` handler in `router.ts`; it sets
  `data-nav` on `<html>` while it runs). On a phone a screen slides in from the
  right over 280 ms on `--ease-nav` (`cubic-bezier(0.32, 0.72, 0, 1)`) while
  the list moves left 30% and dims, and back reverses over 240 ms; the tab bar
  stays still between Chats and Settings. On a wide screen only the pane
  crossfades over 140 ms. The tab pill scales in from 0.6 over 160 ms and the
  old one fades out over 120 ms. An unread badge pops from 0.8 over 160 ms when
  its count rises. When a message reorders the list, each moved row slides to
  its place over 200 ms (a FLIP on `transform`; none on the first load). The
  Switch thumb moves over 160 ms. Where `startViewTransition` is missing, every
  change is instant. Not animated: the theme switch, sign-in, the first paint,
  the empty pane.
- Nothing plays when a thread opens, for day pills, or for a failed bubble,
  which only changes colour. The thread model keeps each key's entrance (none
  for what the first load rendered) and the keys whose entrance has ended:
  the li's `animationend` marks it played and the class goes, so a bubble
  enters once even when the list moves it (a held or failed bubble moves below
  each newly confirmed one). A pending bubble and its stored message share one
  `li`, so a confirmation inside the rise doesn't restart it. The tick still
  draws in for a bubble sent from this device, which the model tells apart
  from the played set.
- Reduced motion has two paths. CSS motion sits under `motion-safe:`, and the
  stylesheet's `prefers-reduced-motion` rule sets `transition: none` on every
  element, so a layout change lands in the frame it happens, and cuts any
  animation left to 0.01 ms, so code waiting for `animationend` still hears
  it (since 2026-12-03; it used to give every element a 0.01 ms transition,
  which moved layout a frame late). Script
  asks `motionOk()` in `web/src/motion.ts`, which reads the media query on each
  call: the pill is removed at once, and "New messages" jumps with
  `behavior: "auto"`.
- No animation library. CSS keyframes and transitions only.

## PWA

Installable: a manifest with name "Satchel", the accent as theme colour, icons
at 192 and 512 px, `display: standalone`, scope and start URL the build's base:
`/` in production on `satchel.<domain>`, `/satchel/` in local dev.
The service worker caches the app shell only. It never caches API responses:
messages always come from the server.

On Android the manifest's `share_target` (a GET to `<base>share`, since 2026-10-28)
puts Satchel in the share sheet. A share opens the Ideas inbox with the text
or link in the composer, unsent; a friend's goes to the first chat they open.
Safari ignores it, so the iPhone has no share entry and loses nothing.
`web/src/share/share.ts` turns the share's query into one message at start-up
and keeps it in the tab's sessionStorage, which survives the "Sign in with
Ward" round trip (that returns to the bare `/share`, since a share can be
longer than the 512-character `returnTo`). Signed in, it becomes an in-memory
draft the composer shows once, in a chat of the account it was given to; the text
never goes to the server, and the composer isn't focused, so Android's keyboard
doesn't cover the thread.

A half-typed message is kept in the tab's sessionStorage, one per account and
conversation (`web/src/thread/drafts.ts`), so Back, another chat or a tab Android
closed don't lose it. A shared text takes the field, and the draft under it comes
back once that is sent. Sending or emptying the field deletes it. Sign out,
"Sign out of Ward too" and an unlink from Ward that ends the session delete them
all, and leave a random mark in localStorage that makes other tabs drop theirs. A
chat still open in such a tab keeps nothing more. A session that ran out keeps them
for the same account, and so does one the server refuses while Ward doesn't answer
(`hasEnded` in `web/src/auth/session.ts`). The chat list doesn't mark them.

"Can't reach Satchel" tries again by itself: when the browser is back online, when the page is shown again, and every
ten seconds while it is visible. The screen stays as it is while it tries. The sign-in page does the same while the
server can't ask Ward, and keeps what is typed there. A sign-out that fails says so under its button and turns the
device's notifications on again, or says that they are off now; the switch looks again, and "Sign out" waits for that.

An unsent message is kept the same way (`web/src/thread/unsent.ts`), and deleted with the drafts. When a chat is
opened, one from an earlier visit shows only once the last page is in or can't be had, since the server may have it.
With no network it is there under "Couldn't load this chat. Retrying.".

The service worker is built with `injectManifest` and registered as `prompt`:
a new version applies the next time the page is hidden, so nobody is reloaded
mid-typing. A thread's first load pages forward 200 messages at a time until a
page isn't full; there is no "load older" control.

## Where the Base UI wrappers live
`web/src/components/ui/` holds `Switch.tsx` and `Checkbox.tsx`, the only files that import Base UI. Features import the wrappers.
