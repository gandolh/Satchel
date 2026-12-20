# Brief 21: The theme store comes from the vendored theme library

**Depends on:** my-personal-skills task 75 (`theme` 1.1.0 in the `libraries` repository, with the
`colorSchemeMeta` option).

**Builder:** Sonnet: a vendored copy, a store module rewritten on it, one test case retargeted.

**Before you start:** run `brief-board guide`.

Filed 2026-12-18 by my-personal-skills' second look at shared code.

## Context

The Light / Dark / System store and its boot script were copied into most of the estate's web apps from the base-ui
skill. The `libraries` repository holds them as one library, `theme` (its README there is the contract):
`createThemeStore(options)` with `getTheme`, `setTheme`, `subscribe`, `useTheme` and `useResolvedTheme`; `isTheme`;
the ES5 boot script `themeBootScript(options)`; and `themeBoot(options)`, a Vite plugin that puts that script in the
page's `<head>`. Six apps use 1.0.0. Version 1.1.0 adds `colorSchemeMeta: true`, which sets
`<meta name="color-scheme">` to `light dark` for System and to the choice otherwise: the one thing Satchel's store
does that 1.0.0 didn't.

Satchel's store today, `web/src/settings/theme.ts` (76 lines): the key `satchel.theme`, the bare `theme` key carried
over once (read, never written or deleted), `THEME_COLOR` `{ light: "#9e4502", dark: "#eb9c6a" }` on
`<meta name="theme-color">`, and the `color-scheme` meta rewritten. `web/index.html` carries the same logic as an
inline script. Only `settings/ThemeSwitch.tsx` (`setTheme`, `useTheme`, `Theme`) and the test import it.

## Decisions

All settled. None of them is open.

- **The copy:** `npm run vendor -- theme satchel/web`, run from the libraries checkout, writes `web/vendor/theme/`
  (version 1.1.0 or newer). Never edit it.
- **The options** live in a new `web/src/settings/theme-options.ts` with no imports, so the store and the Vite plugin
  share them without `vite.config.ts` loading React (Lantern's and Gazette's form):
  `export const THEME_COLOR = { light: "#9e4502", dark: "#eb9c6a" } as const;` and
  `export const THEME_OPTIONS = { app: "satchel", themeColor: THEME_COLOR, carryOverBareKey: true,
  colorSchemeMeta: true };`.
- **`web/src/settings/theme.ts`** becomes:
  `export const { setTheme, useTheme } = createThemeStore(THEME_OPTIONS)` from `../../vendor/theme/theme.js`,
  `export type { Theme }` from the same file, and `export { THEME_COLOR } from "./theme-options"`.
- **`web/vite.config.ts`** adds `themeBoot(THEME_OPTIONS)` from `./vendor/theme/theme-vite.js` to its plugins, before
  `VitePWA`, with `THEME_OPTIONS` from `./src/settings/theme-options.ts`. **`web/index.html`** loses its inline
  script; its `color-scheme` and `theme-color` metas stay as they are. The manifest's `theme_color` stays.
- **`web/src/settings/theme.test.ts`** keeps every case as written but one. The store cases need no change: the
  library reads `localStorage`, `matchMedia`, `window` and `document` as globals, which the test stubs, and sets
  both metas with `setAttribute`. "The accent, written three times" reads the boot script's two colours from
  `themeBootScript(THEME_OPTIONS)` (its `dark ? "<dark>" : "<light>"`) rather than the `colors = { ... }` object in
  `index.html`, and checks them against `THEME_COLOR` as today; the stylesheet and meta checks stay.
- **Nothing a user sees changes:** the same key and carry-over, the same switch and labels, light on a first visit,
  the same metas.

## Files you OWN

- `web/vendor/theme/` (generated), `web/src/settings/theme.ts`, `web/src/settings/theme-options.ts` (new),
  `web/src/settings/theme.test.ts`, `web/index.html`, `web/vite.config.ts`
- `corpus/wiki/design.md` (the sentence that says the boot script is in `index.html`), `corpus/wiki/status.md`,
  `corpus/log.md`

## Files you must NOT touch

- `web/src/settings/ThemeSwitch.tsx` and its test, `web/src/sw.ts`, `web/e2e/`, the other vendored copies, other
  repos.

## Steps

1. Vendor the library; write `theme-options.ts`, `theme.ts`, `vite.config.ts` and `index.html` as decided.
2. Retarget the one test case as decided.
3. `npm run check`; build the web client and check that `web/dist/index.html` carries the boot script inside
   `<head>`, with the carry-over and the `color-scheme` line in it.
4. Run `web/e2e/theme.spec.ts` the way the repo runs its e2e specs (`npm run test:e2e -w @satchel/web --
   theme.spec.ts`).

## Acceptance

- [ ] `npm run check` exits 0, `theme.test.ts` and `ThemeSwitch.test.ts` included.
- [ ] `web/e2e/theme.spec.ts` passes unchanged.
- [ ] `web/index.html` has no inline script; the built page has the boot script in `<head>`.
- [ ] `web/vendor/theme/README.md` names `theme` 1.1.0 or newer.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts satchel deploy` from the vps-deploy checkout (the web client only).

## Owner decisions

- Asked 2026-12-18 (owner): more of the estate's shared code as vendored libraries. The option and this switch are
  my-personal-skills task 75's calls; no user sees a change.

## Outcome (2026-12-20)

Built in 892f47f. `theme` 1.1.0 is vendored into `web/vendor/theme/`, built from the libraries branch
`claude/serene-lamport-lltlpq` (not yet merged there, as with brief 20). `theme-options.ts`, `theme.ts`, `index.html`
without its inline script and `themeBoot(THEME_OPTIONS)` before `VitePWA` are as decided. The store cases pass
unchanged; the accent case reads the boot script's `dark ? "<dark>" : "<light>"` from `themeBootScript(THEME_OPTIONS)`.

**One deviation.** `vite.config.ts` imports `./src/settings/theme-options` without the `.ts` the brief wrote: with
the extension the web typecheck fails with TS5097 (`allowImportingTsExtensions` is off, and `web/tsconfig.json` was not
this brief's file). Vite loads the extensionless import, but warns that its future `configLoader: 'native'` default
wants an extension. To follow the brief's form, set `"allowImportingTsExtensions": true` in `web/tsconfig.json` and
add the `.ts`.

**Checks run:** `theme.test.ts` and `ThemeSwitch.test.ts` pass; `npm run build` puts the boot script in the built
`<head>`, with the carry-over and the `color-scheme` line in it; `npm run test:e2e -w @satchel/web -- theme.spec.ts`
passes unchanged (3), on the container's Chromium through `CHROME`; `npm run check` exits 0 (693 tests);
`bash corpus/lint.sh` is clean. **Checks skipped:** `brief-board guide` (not installed here). **Owner steps:**
`node cli.ts satchel all` covers this with brief 20; alone, this brief needs only `node cli.ts satchel deploy`.
