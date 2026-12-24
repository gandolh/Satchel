# Brief 38: A web address in a message is a link

**Depends on:** none.

**Builder:** Sonnet: one small function that exists in another app, and the line that draws a message.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the questions the improvements sweep left for the owner. The owner's answer, 2026-12-23: yes, web
addresses in messages are links. Line numbers are from that day.

## Context

A friend sends "The map: https://example.com/map." You tap the address and the page opens. Today a message is plain
text, so you hold the address down, copy it and paste it into the browser.

The text of a stored message is drawn in one place, `web/src/thread/ThreadScreen.tsx:308`. A message on its way and one
that failed are drawn in `web/src/thread/bubbles.tsx:34` and `:42`; the failed one is itself a button (`:48`).

almanac does this already for an event's place and notes, in `web/src/event/linkify.tsx`, with its tests beside it.

## Decisions

All settled. None is open.

- **almanac's `linkify.tsx` and its test come over as they are**, into `web/src/thread/`. Its rules were tested there,
  and two apps that find links differently would surprise the person who uses both. What it does: only addresses that
  begin with `http://` or `https://` become links; the full stop, the comma or the bracket behind an address stays out
  of it; a link opens in a new tab with `rel="noopener noreferrer"`.
- **`example.com` without `https://` stays text**, and so does a mail address. Guessing at them makes links of things
  that aren't ("see notes.md").
- **Only a stored message has links.** A message on its way is stored a moment later, and the one that failed is a
  button that sends it again.
- **A link has the colour of the text around it and an underline.** Your own bubble is filled with the accent colour,
  so an accent-coloured link would not be seen there. The colour of the text is already checked against both bubbles
  in `web/src/styles/contrast.test.ts`.
- **The focus ring of a link has the colour of the text too** (`focus-visible:outline-current`). The app's own ring
  colour has a contrast of 1.15 to 1 on your own bubble in the light theme, measured from the tokens.
- **The stored text doesn't change**, and neither does what the server, a notification or `satchel unread` gives.

## Files you OWN

- `web/src/thread/linkify.tsx`, `web/src/thread/linkify.test.ts` (both new), `web/src/thread/ThreadScreen.tsx` (the
  line that draws the text)
- `.claude/skills/verify-thread-catch-up/model.json` (by `sync` only), `corpus/`

## Files you must NOT touch

- `web/src/thread/bubbles.tsx`, `web/src/styles/`, `web/e2e/fixtures.ts`, `server/`, `cli/`

## What to do

1. Copy the function and its test. Give the link the classes
   `text-inherit underline focus-visible:outline-current`.
2. Draw `message.text` through it in `ThreadScreen.tsx`.
3. `ThreadScreen.tsx` is a file of the catch-up model. What the model describes doesn't change, so run
   `node vendor/house-style/bin/check-models.mjs run verify-thread-catch-up`, and then the same command with `sync`.

## Acceptance

- almanac's test cases pass here. The two that compare the whole tag change by the class alone.
- `web/src/thread/catch-up.replay.test.ts` passes unchanged.
- In a browser at 390 px, in light and dark, with a message of yours and one from a friend that both hold an address:
  a picture of each, the address underlined and in the text's colour, and Tab puts a visible ring around it. The page's
  own stubs in `web/e2e/fixtures.ts` can be answered differently from the test for this; the drawn screens stay.
- A tap on the address opens it in a new tab, and the chat is still where it was.
- An address of 300 characters stays inside its bubble at 390 px.
- `npm run check` exits 0, and `npm run test:e2e -w @satchel/web` passes. Deploy step: `satchel deploy`, the owner's.

## Outcome (2026-12-24)

Built in the commit ending in "(brief 38)". `web/src/thread/linkify.tsx` and its test are the ones from `almanac`, with
the classes on the link; `ThreadScreen.tsx` draws a stored message's text through it. The test was seen failing before
the function was there; a link without `noreferrer` fails two of its cases, and a rule that also takes `javascript:` or
a bare domain fails one. The catch-up replay test passes unchanged, and every model run gave its recorded result before
the `sync`.

Seen at 390 px in light and dark: the address is underlined in the text's colour in both bubbles, Tab puts a 2 px ring
of that colour round it, an address of 300 characters wraps inside its bubble, a tap opens a new tab with no opener and
no referrer while the chat stays, and a message that was not stored has no link. The browser spec passed (136, 59
skipped). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
