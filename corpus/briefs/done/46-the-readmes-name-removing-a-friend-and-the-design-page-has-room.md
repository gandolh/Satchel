# Brief 46: The READMEs name "Removing a friend", and the design page has room again

**Depends on:** none.

**Builder:** Sonnet: two lines of docs and one corpus page split in two.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

The owner's setup page got a section "Removing a friend" with brief 41, and the two READMEs that describe the page
still end their lists at "inviting a friend". The corpus page about the design is at the lint's limit of 200 body
lines, so the next brief that adds a line to it fails the lint. Both are put right here; nothing in the app changes.

- `README.md:83-87` lists three parts of the page, and `docs/README.md:10` says "first deploy, Claude token and CLI,
  push notifications, inviting a friend". The section is at `docs/owner-setup.md:186`.
- `corpus/wiki/design.md` has 204 lines, 4 of them frontmatter, and `corpus/lint.sh` fails a page above
  `MAX_BODY_LINES=200`. This second item comes from `corpus/todos/what-the-link-page-and-ward-button-briefs-left.md`.

## Decisions

All settled. None is open.

- **`README.md` gets a fourth bullet,** in the shape of the three above it:
  `- **Removing a friend.** One command on the server switches a friend's account off; their messages stay`
- **The row in `docs/README.md` ends** "push notifications, inviting a friend, removing a friend".
- **The section "Motion" of the design page moves to a page of its own beside it,** whole. It is the largest part that
  is one concept (lines 103 to 157 today). The design page keeps the heading and one line that links to the new page.
  Every line is kept and none is reworded.
- **The new page gets its own `summary:` and `updated:`,** and the design page's summary names the new page for the
  motion.
- **The two links that say "design.md, Motion"** in `corpus/wiki/status.md` (lines 35 and 39) point to the new page.
- **The catalog is generated** with `bash corpus/lint.sh --index`, never written by hand.
- **Stored data stays as it is:** documents only.

## Files you OWN

- `README.md`, `docs/README.md`
- `corpus/wiki/design.md`, the new page beside it, `corpus/wiki/status.md` (the two links), `corpus/index.md`
  (generated), `corpus/log.md`

## Files you must NOT touch

- `docs/owner-setup.md`, `web/DESIGN.md`, `server/`, `web/src/`

## What to do

1. The two README lines.
2. Move the section, then the links, then generate the catalog.

## Acceptance

- `bash corpus/lint.sh` exits 0, and the design page has fewer than 150 body lines.
- Every line taken out of `corpus/wiki/design.md` is in the new page: `git diff` of the design page shows only
  removed lines and the one new link line, and each removed line is found in the new page by `grep -F`.
- `README.md` and `docs/README.md` both name removing a friend, and their links open.
- `npm run check` exits 0.

## Outcome (2026-12-25)

Built in the commit ending in "(brief 46)". The section "Motion" is [motion.md](../../wiki/motion.md), every line as it
was, under one new line that says where it came from (the section says "this page" and means the design page).
`corpus/wiki/design.md` keeps the heading and one line with the link, and has 148 body lines, down from 200. The two
links in `corpus/wiki/status.md` go to the new page, and the catalog is generated.

One difference from the brief: `README.md` was written anew between the filing and the build, and its list of three
bullets is gone. The page is now described in one line under "Docs", which ends "inviting a friend"; that line got
"removing a friend" instead of a fourth bullet.

`bash corpus/lint.sh` and `npm run check` exit 0. Nothing to deploy.
