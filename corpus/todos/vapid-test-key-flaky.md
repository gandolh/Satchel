---
title: The VAPID test key is flaky
created: 2026-12-14
status: promoted
tags: [tests]
---

# The VAPID test key is flaky

Promoted 2026-12-15 to [brief 19](../briefs/todo/19-the-vapid-test-key-is-always-43-characters.md).

`vapidPair()` in `server/src/config.test.ts` builds the private key with `createECDH("prime256v1").getPrivateKey()`. Node drops a leading zero byte, so about one key in 128 comes out as 42 base64url characters, and three push-settings tests then fail with "VAPID_PRIVATE_KEY must be the privateKey ... (43 base64url characters)". Seen once in the brief 17 gate on 2026-12-14; six reruns of the file passed.

Fix: left-pad the private key to 32 bytes before encoding it.
