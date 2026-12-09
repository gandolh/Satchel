---
title: The thread stays pinned when the scroller shrinks
created: 2026-12-03
status: promoted
tags: [thread, scroll, phone]
---

# The thread stays pinned when the scroller shrinks

Found by brief 13's builder (2026-12-03) and left alone, since that brief scoped the fix to the message list. The
`ResizeObserver` in `web/src/thread/ThreadScreen.tsx` watches the list `<ol>`, so it keeps the thread at the bottom when
the list grows. When the scroller itself gets shorter, nothing re-pins: a composer that grows a line, or the phone
keyboard opening on Android. A reader at the bottom then sees the last message slide under the composer or the
keyboard until the next arrival.

Not measured yet. Before it becomes a brief: measure it at 390×844 with touch (a composer grown to three lines), and on
Android with the keyboard opening, the owner's main phone. The likely shape is the same observer also watching the
scroller and pinning on a shrink while `atBottom` holds, with no pill.

Promoted 2026-12-09 to [brief 14](../briefs/done/14-the-thread-stays-at-the-bottom-when-its-scroller-shrinks.md); measured there at 390×844 with touch: the last message ends 34 px under the composer at three lines.
