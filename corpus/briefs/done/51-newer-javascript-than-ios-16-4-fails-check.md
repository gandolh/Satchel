# Brief 51: A JavaScript function newer than iOS 16.4 fails Satchel's type check

**Depends on:** none

**Builder:** Sonnet: one type config split in two, as Vite's own template does it.

**Before you start:** run `brief-board guide`.

Filed 2026-12-29 from the open todos of this project, after each was read again in the code. Line numbers are from
that day.

## Context

The web app promises the JavaScript of 2023, which iOS 16.4 has. A newer function in the page's code still passes the
type check today, and would only fail on an older iPhone. After this it is an error in `npm run check`.

From a list kept outside this repo. `web/tsconfig.json` names `ES2023` as its library, but checks the page, the tests
and the config files as one program, and one program has one library. Two things bring newer parts into it:

- `web/vite.config.ts` imports the PWA plugin. The plugin's types import those of `workbox-build`, which import
  `type-fest`, and that package asks for the whole `esnext` library. The build info of the last check lists
  `lib.esnext.d.ts` and `lib.es2024.promise.d.ts`.
- `"types": ["vite/client", "node"]` brings Node's types, which ask for two newer parts of their own.

So `Promise.withResolvers` passes, which iOS has only since 17.4. It has three uses, all in tests:
`web/src/api.test.ts:133`, `web/src/auth/AuthGate.live.test.tsx:88` and `web/src/ward.test.ts:36`. A search for other
newer functions in `web/src` found none. Read in the files. The type check was not run.

## Decisions

All settled. None is open.

- **Two programs, in the shape of Vite's own template.** `web/tsconfig.json` becomes `"files": []` with two
  references. `web/tsconfig.app.json` checks `src` without its tests, with `"types": ["vite/client"]`.
  `web/tsconfig.node.json` checks the tests, `e2e`, `web/vite.config.ts` and `web/playwright.config.ts`, with `node`
  added.
- **This shape and not a second file beside today's,** because the typed lint finds a file's program through the
  references of `web/tsconfig.json` (the `house-style` skill says so). A test in a file that nothing refers to would
  be a lint error.
- **Every other option stays as it is in both,** `lib`, `jsx` and `strict` among them. Each has a build info file of
  its own.
- **The tests may use newer functions.** They run in Node and never reach a phone, so the three uses stay.
- **The command is `tsc -b && tsc -b web`.** The root config keeps its three references: `npm run build` and `pretest`
  use it to write files, and the web folder writes none.
- **What this doesn't catch:** a newer function of the browser itself, such as one on `document`. TypeScript has one
  library for all of those, with no year in it. The `web-platform` skill stays the rule there.
- **Nothing that is shipped changes.**

## Files you OWN

- `web/tsconfig.json`, `web/tsconfig.app.json` (new), `web/tsconfig.node.json` (new), `package.json` (the `typecheck`
  script)
- `CLAUDE.md` (the line on the two runs of the type check), `docs/getting-started.md` (line 106)
- `corpus/wiki/decisions-tooling.md`, `corpus/log.md`

## Files you must NOT touch

- `tsconfig.base.json`, `tsconfig.json`, `vendor/house-style/`, `web/vite.config.ts`, and every file in `web/src`
  unless step 3 finds an error in it

## What to do

1. Put `Promise.withResolvers` into `web/src/polling.ts` and see that the type check passes. Take it out again.
2. The three config files and the script.
3. Run the type check. An error in the page's code that was hidden so far is repaired there, without a change in what
   the page does, and named in the outcome.
4. Put the same call back, see the error, and take it out.

## Acceptance

- The outcome has the error of step 4, with its code and the name of the function, and `git diff` shows
  `web/src/polling.ts` unchanged.
- `npx tsc -p web/tsconfig.app.json --listFilesOnly` lists no file of `@types/node`, of `type-fest`, or of a
  TypeScript library newer than 2023.
- The files that the two programs check together are all that the one checked before: compare the two lists.
- An unknown name in a test, in `web/e2e/fixtures.ts` and in `web/vite.config.ts` each still fails the type check.
  Each is tried once and taken out.
- `npm run build` exits 0, and `npm run check` exits 0. Deploy step: none.

## Outcome (2026-12-29)

Built in the commit whose subject ends in "(brief 51)". `web/tsconfig.json` only refers to `web/tsconfig.app.json` (the
page) and `web/tsconfig.node.json` (the tests, `e2e` and the two config files), and `npm run typecheck` is
`tsc -b && tsc -b web`. The stricter check found nothing in the page's code, so no file in `web/src` changed.

**The error of step 4.** `Promise.withResolvers` in `web/src/polling.ts` passed the type check before. After, it fails:

```
web/src/polling.ts(79,30): error TS2550: Property 'withResolvers' does not exist on type 'PromiseConstructor'. Do you
need to change your target library? Try changing the 'lib' compiler option to 'es2024' or later.
```

It fails again on a second run, so the saved build info doesn't hide it. The line is out, and `git diff` shows no change
in that file.

**The file lists.** The page's program has 316 files, none of `@types/node`, of `type-fest`, or of a TypeScript library
newer than 2023, and no test. The other has 746. Together they are the same 785 files that the one program had.

**Unknown names.** One in `web/src/api.test.ts`, one in `web/e2e/fixtures.ts` and one in `web/vite.config.ts` each gave
TS2304, in one run of the type check. All are out.

**The build.** `npm run build` exits 0, and its 23 files are the same, byte for byte, as those of a build with the old
`web/tsconfig.json`.

**Checks.** `npm run check:fast`, knip, and ESLint on seven web files (the page, the service worker, two tests, a
Playwright helper and both config files) passed. The full `npm run check` was not run for this brief alone.

**The line in the root `CLAUDE.md`** was changed in the commit after this one: it names `tsc -b web` for the second run
of the type check, and says that `tsc -p web --noEmit` now checks no file.

Nothing to deploy.
