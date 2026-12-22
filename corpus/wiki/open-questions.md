---
summary: Genuinely unresolved questions. One is open since 2026-12-22, whether a person's send still marks everything before it as seen, when the checked model shows that some of it can be missing from their screen. Delete an entry the moment it is answered.
updated: 2026-12-22
---

# Open questions

On 2026-10-28 the owner answered the two earlier ones: Satchel is used on
Android and iPhone, Android first, with a share target on Android only; and
Claude may reply in the Ideas inbox, through a `satchel reply` command. Both
are in [decisions.md](decisions.md).

The 2026-10-28 question (should Claude's reply mark the inbox seen?) was
answered the same day: keep it as built, a reply leaves Claude's marker alone
([decisions.md](decisions.md)).

## Does your own message still mark the ones before it as seen?
_2026-12-22_, from brief 24. When you send a message, the server moves your
marker to it. A friend's message stored a moment earlier may not be on your
screen yet: it is on its way, or your connection was down. It is marked as seen
all the same. Your friend reads "Seen", and if you close Satchel right then,
your chat list doesn't count it as unread.

- **Recommended:** a person's send leaves the marker alone, as Claude's reply
  does. The chat already marks what is on the screen, so an answer still turns
  the ticks a moment later. `CatchUp.fixed-your-message.cfg` holds with it.
- Or keep it: it goes wrong only when two people write at nearly the same time,
  or when you send while your chat is behind.

It changes "Sending marks seen" in
[messages-and-seen.md](messages-and-seen.md), so it needs the owner's word.
