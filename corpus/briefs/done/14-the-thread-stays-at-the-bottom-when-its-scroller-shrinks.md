# Brief 14: The thread stays at the bottom when its scroller shrinks, and the CLI reads the environment through config

After this, a thread read at the bottom stays at the bottom when its scroller gets shorter (a composer that grows to three
lines, the phone keyboard opening), and the CLI's entry no longer reads `process.env` itself, so `eslint.config.js`
drops its one lowered rule.

**Depends on:** [brief 13](../done/13-the-thread-stays-pinned-when-a-bubble-grows.md) (`followGrowth` and the
`ResizeObserver` on the message list).

**Builder:** Sonnet. A small observer change and a one-function move.

**Before you start:** run `brief-board guide`.

## Context

Two todos, one brief.

- **The scroller shrinks and nothing re-pins**
  ([todo](../../todos/the-thread-stays-pinned-when-the-scroller-shrinks.md), found by brief 13's builder on 2026-12-03).
  The `ResizeObserver` in [ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx) watches the list `<ol>`, so a
  growing list keeps the pin. When the scroller itself gets shorter, nothing fires on the list, and a reader at the
  bottom sees the last message slide under the composer until the next arrival. Measured on 2026-12-09 for this brief,
  headless Chromium at 390×844 with touch, a 40-message thread at the bottom, the composer grown from one line to three:
  the scroller goes from 715 to 669 px high, the scroll ends 46 px short of the bottom, and the gap between the last
  message's bottom and the composer's top goes from 12 px to −34 px (the message sits under the composer). The premise
  holds.
- **The CLI's entry reads the environment**
  ([todo](../../todos/the-rules-and-flags-left-lowered-for-now.md), its `eslint.config.js` item).
  [cli/src/index.ts](../../../cli/src/index.ts) passes `process.env` to `main()`, so `eslint.config.js` lowers
  `n/no-process-env` to a warning for that file. The house default turns the rule off in files named `config.ts` and
  makes it an error everywhere else. The CLI has its own [cli/src/config.ts](../../../cli/src/config.ts) (it is a
  separate workspace; the server's `config.ts` is not a runtime dependency of the CLI), and it already holds the `Context`
  that carries `env`.

## Decisions

All settled. None of them is open. The first four are the controller's calls of 2026-12-09.

- **Measure first.** If the last message does not slide under the composer, report BLOCKED with the numbers and a shot
  and build only the second item. It does (see Context), so both are built.
- **The fix.** The same `ResizeObserver` also watches the scroller. When the scroller's height shrinks while `atBottom`
  held before the shrink, it pins to the bottom again, with no pill. When the reader had scrolled up, nothing moves.
  `atBottom` is the ref the last scroll event left, as in brief 13: a shrink fires no scroll event, so the ref still
  holds the answer from before it, where re-testing the 48 px inside the callback would count the shrink itself.
- **The test.** The repo's tests run in Node with no DOM and no `ResizeObserver`, so a mocked observer can't drive the
  component. The decision goes in a pure function in `model.ts`, `followShrink(before, after, { atBottom })` returning
  `"pin"` or `"stay"`, tested like `followGrowth`. The evidence is the before and after measurement, kept with its shots
  in the scratch folder. See the unit test fail first.
- **The Android keyboard is the owner's test** and isn't emulated (Owner steps).
- **The CLI's environment.** `cli/src/config.ts` gains `environment()`, which returns `process.env`, and
  `index.ts` passes `environment()`. The rule in `eslint.config.js` goes back to the house default: the
  `satchel/process-env-warns` block is removed. The CLI's behaviour doesn't change.
  (The controller's wording named the server's `config.ts` or a CLI section of it; the CLI's own `config.ts` is that
  section, and it matches the default `**/config.ts` glob.)
- **The todos.** The scroller todo becomes `promoted`. The lowered-rules todo's only item is this one, so it becomes
  `done` with a dated line linking this brief when the brief ends.
- **No other change.**

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/model.ts`, `web/src/thread/model.test.ts`
- `cli/src/index.ts`, `cli/src/config.ts`, `eslint.config.js`
- the corpus: the two todos, `wiki/status.md`, `log.md`

## Files you must NOT touch

- `server/`, `shared/`, everything else in `web/` and `cli/`

## Steps

1. Measure (done once for the Context; repeat it after the fix with the same script): 390×844 with touch, a 40-message
   thread at the bottom, the composer grown to three lines; also scrolled up 300 px, shrink the composer and grow it
   again, and note the scroll offsets.
2. Write the `followShrink` tests first: a shrink at the bottom pins; a shrink scrolled up stays; the first measure, a
   growth and no change stay. See them fail, then add `followShrink` to `model.ts`.
3. In `ThreadScreen.tsx`, observe the scroller as well as the list: track the scroller's `clientHeight` beside the list's
   height, and pin on a shrink as `followShrink` says. Keep the list's growth rule as it is.
4. Measure again: the last message stays fully above the composer at three lines (gap 12 px, scroll 0 px from the
   bottom), and scrolled up nothing moves.
5. `cli/src/config.ts`: add `environment()`; `cli/src/index.ts`: use it; `eslint.config.js`: remove the lowering block.
   Run the CLI's tests (`npx vitest run cli/src/cli.test.ts`) and `node cli/dist/index.js help` before and after: same
   output.
6. `npm run check` once at the end; the status and log lines; the two todos.

## Acceptance

- [ ] At 390×844 with touch, at the bottom with the composer at three lines, the last message ends above the
      composer (gap 12 px, 0 px from the bottom), where before it was −34 px and 46 px short. Scrolled up, the shrink
      moves nothing and raises no pill.
- [ ] `followShrink`'s tests failed first and pass.
- [ ] The CLI reads no `process.env` outside `cli/src/config.ts`; `eslint.config.js` has no `process-env-warns` block;
      the CLI's tests and `help` output are unchanged.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes. End move `ready_for_deploy`.

## Owner steps

- From the vps-deploy checkout: `node cli.ts satchel deploy` (web only; the server image doesn't carry the CLI, so
  `server` and `all` have nothing new to ship).
- Rebuild the CLI where it's linked: `npm run build -w @satchel/cli`.
- On the Android phone, open a thread at the bottom and tap the composer: the last message stays above the keyboard.

## Outcome

Done 2026-12-09, ready for deploy (`node cli.ts satchel deploy`, web only; rebuild the CLI where it's linked). Commit `d9b5526`. `npm run check` exits 0; `followShrink`'s three tests failed first (it didn't exist), then passed. `bash corpus/lint.sh` passes.

**The pin.** `followShrink(before, after, { atBottom })` in [model.ts](../../../web/src/thread/model.ts) returns `"pin"` when the scroller's height shrank while the reader was at the bottom, else `"stay"`. The observer in [ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx) now watches the scroller as well as the list and pins on either rule. A mocked `ResizeObserver` can't drive the component (the tests run in Node with no DOM), so the decision is the pure function.

**Measured**, headless Chromium at 390×844 with touch, a 40-message thread at the bottom, a stubbed API:

| Check | Before | After |
|---|---|---|
| Composer at one line | gap 12 px, 0 px from the bottom | same |
| Composer at three lines (scroller 715 to 669 px) | gap −34 px (last message under the composer), 46 px short | gap 12 px, 0 px from the bottom |
| Scrolled up 300 px, composer shrinks, then grows | scroll offset unchanged by either | unchanged by either |

**The CLI.** `cli/src/config.ts` gains `environment()`, which returns `process.env`; `index.ts` passes it. It is the CLI's own `config.ts`, not the server's (the CLI doesn't depend on the server at run time), and the house default allows `process.env` in `config.ts`. The `satchel/process-env-warns` block is gone from `eslint.config.js`. `satchel help` output is identical before and after, and the CLI's 27 tests pass.

**Not checked: the Android keyboard**, which is the owner's test.
