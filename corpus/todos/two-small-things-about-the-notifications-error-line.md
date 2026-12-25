---
title: Two small things about the error line of the Notifications card
created: 2026-12-25
status: open
tags: [web, notifications]
---

# Two small things about the error line of the Notifications card

Noticed by the builder of [brief 47](../briefs/done/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md) and
read in the code, not run. Both are in `web/src/settings/Notifications.tsx`. What a person reads would change, so each needs the
owner's yes first.

- **An offline phone gets the general sentence.** "Satchel isn't answering right now." shows when a proxy answers for the server.
  A phone that has no network itself gets "Couldn't turn notifications on. Try again."
- **The line stays after the server is back,** until the switch is used again.
