# Brief 19: The VAPID test key is always 43 characters

**Depends on:** nothing.

**Builder:** Sonnet: one test helper and a proof that it no longer flakes.

**Before you start:** run `brief-board guide`.

Filed 2026-12-15 from the todo [vapid-test-key-flaky](../../todos/vapid-test-key-flaky.md).

## Context

`vapidPair()` in `server/src/config.test.ts` builds a fresh key pair for the push-settings tests:

```ts
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
return { publicKey: ecdh.getPublicKey("base64url"), privateKey: ecdh.getPrivateKey().toString("base64url") };
```

`getPrivateKey()` returns the key without its leading zero bytes, so about one key in 256 is 31 bytes, which
encodes as 42 base64url characters instead of 43. `loadConfig` then rejects it ("VAPID_PRIVATE_KEY must be the
privateKey ... (43 base64url characters)", `server/src/config.ts:95`), and three push-settings tests fail. It
happened once in the Brief 17 gate on 2026-12-14; six reruns of the file passed.

The app's own check is right: `npx web-push generate-vapid-keys` always pads the key to 32 bytes. Only the test's
helper is wrong.

## Decisions

All settled. None is open.

- **Pad in the helper, not in `loadConfig`.** A real key from web-push is always 43 characters, and the check that
  says so stays as it is.
- **Left-pad the private key to 32 bytes** before encoding (`Buffer.alloc(32 - key.length)` concatenated in front,
  or `padStart` on the hex form). The public key is uncompressed and always 65 bytes, so it needs nothing.

## What to do

1. In `vapidPair()`, left-pad `ecdh.getPrivateKey()` to 32 bytes, then encode it as base64url.
2. Add one test beside the helper that feeds it a key with a leading zero byte and checks the encoded key is 43
   characters. A key with a leading zero is easy to make: `createECDH("prime256v1").setPrivateKey(Buffer.concat([Buffer.alloc(1), randomBytes(31)]))`,
   retried if `setPrivateKey` refuses it.
3. Run `server/src/config.test.ts` 20 times in a row (`for i in $(seq 20); do npx vitest run server/src/config.test.ts || break; done`).
4. Run `npm run check`.

## Files you OWN

- `server/src/config.test.ts`
- `corpus/log.md`

## Files you must NOT touch

- `server/src/config.ts` and every other source file
- The dependencies and their lockfile

## Acceptance

- `vapidPair()` returns a 43-character private key whatever the key's first byte is, and the new test proves it
  for a key that starts with a zero byte.
- The 20 runs of `server/src/config.test.ts` all pass.
- `npm run check` exits 0, with one test more than before.
- `bash corpus/lint.sh` is clean.
- Nothing to deploy: only a test changes. The end move is to done.

## Outcome (2026-12-15)

Commit 7124010. `vapidPair()` now left-pads the private key to 32 bytes before encoding, through a small `vapidPairOf(ecdh)` helper. A new test builds a key with a leading zero byte, checks the encoded key is 43 characters and that `loadConfig` accepts the pair; with the pad removed it fails (42 characters). `server/src/config.test.ts` passed 20 runs in a row. `npm run check` exit 0 with 693 tests (692 before). Nothing to deploy.
