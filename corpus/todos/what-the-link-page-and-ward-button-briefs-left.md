---
title: What the link, message-page and Ward button briefs left
created: 2026-12-24
status: promoted
---

# What the link, message-page and Ward button briefs left

Promoted on 2026-12-24 to [brief
47](../briefs/blocked/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md) (waits for its
drawing).

Seen by the builder of briefs 38, 39 and 42 on 2026-12-24. Nothing here was changed.

- **A look at the notifications fails whenever the server is down.** `readPushState` asks the server for its key before
  it reads the device. Brief 42 made a failed look fall back to what the browser says.
- **The catch-up model's check failed once and passed twice.** During brief 39 the first run printed "1 skill(s)
  failed". Only the end of its output was kept, so the failing configuration is unknown. Two later runs were clean.
- **`corpus/wiki/design.md` is at its 200-line limit.** Brief 42's note there is one clause. Split the page before the
  next brief adds to it.
- **Brief 39's server has to be live before brief 40's page asks it.** An older server ignores `before` and answers
  with no `older`.

**Not tried by briefs 38, 39 and 42:** a real phone, a real Ward, a real push service, the image build.
