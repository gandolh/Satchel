# User flows

The four flows Satchel exists for, in the words on the screen. They were read from the code at `6c6b9c0` (2026-12-22) and
drawn with `/statechart`: TLC walked every order of steps in each. What happens when two of these steps overlap is in the
[verify-thread-catch-up skill](../.claude/skills/verify-thread-catch-up/SKILL.md). The parts behind the screen are in
[architecture.md](architecture.md).

## Write down an idea

```mermaid
stateDiagram-v2
  s0: Ideas inbox, nothing typed
  s1: Text typed, Send is on
  s2: Sending…
  s3: Over 4000 characters, Send is off
  s4: Not sent. Tap to retry
  s5: In the inbox, one tick
  s6: The idea is gone
  [*] --> s0
  s0 --> s1: you type
  s1 --> s0: you leave the chat, and the text is gone
  s1 --> s2: you press Send
  s1 --> s3: you type on
  s2 --> s4: you are offline, or no answer comes in 10 seconds
  s2 --> s5: the server has stored it
  s3 --> s0: you leave the chat, and the text is gone
  s3 --> s1: you shorten it
  s4 --> s2: you tap it
  s4 --> s6: you leave the chat or reload [it never arrived]
  s4 --> s5: it had arrived after all, and shows up by itself
```

A message that failed keeps its place in the chat. A tap sends the same one again, so it is never stored twice. It is
kept only as long as the chat is open, and nothing sends it again by itself.

Left out: text shared from another app, which opens the inbox with the text in the field, and a message the server
refuses, which shows the reason and can't be sent again.
[Task 27](../corpus/briefs/todo/27-a-half-typed-message-is-still-there-when-you-come-back.md) keeps what you typed when
you leave the chat.

## Claude reads the inbox and marks it as seen

```mermaid
stateDiagram-v2
  s0: One tick
  s1: One tick, and Claude says it can't read the inbox
  s2: One tick, and Claude tells you what it read
  s3: Two ideas with one tick each, Claude has read the first
  s4: Claude's answer below, still one tick
  s5: Two ticks, and Seen with the time
  s6: Claude's answer below, two ticks and Seen with the time
  s7: Two ticks on the first idea, one on the second
  [*] --> s0
  s0 --> s1: you ask Claude, and Satchel is down or the token was revoked
  s0 --> s2: you ask Claude, and it runs satchel unread
  s1 --> s2: you ask again, and it works
  s2 --> s0: the session ends before satchel seen
  s2 --> s3: you write another idea
  s2 --> s4: it runs satchel reply
  s2 --> s5: it runs satchel seen
  s3 --> s7: it runs satchel seen for the first
  s4 --> s6: it runs satchel seen
  s5 --> s6: it runs satchel reply
  s7 --> s2: you ask Claude again
```

Reading changes nothing on your screen. The second tick comes when Claude marks what it read, which is a separate
command, so an idea you write in between keeps its one tick. An answer from Claude leaves the ticks alone too. It has
the AI tag, and comes as a notification if you turned those on.

Left out: what Claude does with the idea, `satchel history`, and creating or revoking the token in Settings.

## A chat between two people

```mermaid
stateDiagram-v2
  s0: Chats
  s1: The chat
  s2: New chat
  s3: Sending…
  s4: Not sent. Tap to retry
  s5: One tick
  s6: Two ticks, and Seen with the time
  s7: Their answer below
  s8: One tick, and Seen by Maria
  s9: Two ticks, and Seen by Maria, Andrei
  [*] --> s0
  s0 --> s1: you open one
  s0 --> s2: you press New chat
  s1 --> s3: you write and press Send
  s2 --> s1: you pick one person or several people and a group name
  s3 --> s4: you are offline, or no answer comes in 10 seconds
  s3 --> s5: the server has stored it
  s4 --> s3: you tap it
  s5 --> s6: your friend has the chat open
  s6 --> s7: they answer
  s5 --> s8: in a group, Maria has the chat open
  s7 --> s3: you write and press Send
  s8 --> s9: the last one has it open too
  s9 --> s7: they answer
```

One tick means that Satchel has the message. Two mean that everybody else in the chat has it on their screen, or wrote
something after it. In a group the names under your last message say who. Your friend gets a notification if they turned
those on, and an unread number beside the chat until they open it.

Left out: "New messages", the button that appears when something arrives while you are scrolled up, and two faults.
A chat of more than 2000 messages opens without its newest ones
([task 28](../corpus/briefs/todo/28-a-chat-shows-all-its-messages-however-long-it-is.md)). A message that arrives while a
chat of more than 200 is still loading can bring the second tick too early
([task 29](../corpus/briefs/todo/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md)).

## The connection drops and comes back

```mermaid
stateDiagram-v2
  s0: Chat open, messages come at once
  s1: Satchel is in the background
  s2: No sign, messages come every 3 seconds
  s3: No sign, it fetches what is missing
  s4: Can't reach Satchel. Trying again.
  s5: Can't reach Satchel. Trying again. It fetches what is missing
  s6: Live again, but it still says Can't reach Satchel. Trying again.
  [*] --> s0
  s0 --> s1: you leave Satchel for more than 5 seconds
  s0 --> s2: the connection drops
  s1 --> s3: you come back
  s2 --> s3: the connection opens again
  s2 --> s4: a request fails, or gets no answer in 10 seconds
  s3 --> s0: everything is there
  s3 --> s4: a request fails, or gets no answer in 10 seconds
  s4 --> s2: a request works
  s4 --> s5: the connection opens again
  s5 --> s0: everything is there
  s5 --> s4: a request fails, or gets no answer in 10 seconds
  s0 --> s6: a request from before that fails
  s6 --> s4: the connection drops
  classDef breaks fill:#ffecee,stroke:#e72e3b,stroke-width:2.5px,color:#cd2834
  class s6 breaks
```

The red state is a mistake in the app: everything works, and the sign stays until the connection drops again or you
leave the chat. [Task 31](../corpus/briefs/todo/31-the-sign-goes-away-when-the-connection-is-back.md) removes it.

Meanwhile the messages you already have stay on the screen. When the connection is back, the chat fetches everything
after the newest message it has, 200 at a time, and the list of chats is fetched whole. A message you sent meanwhile says
"Not sent. Tap to retry", as in the first chart.

Left out: a session that ended, which opens the sign-in page, more than ten open connections for one account, and a page
of messages that is refused
([task 30](../corpus/briefs/todo/30-a-refused-page-of-messages-is-asked-for-again.md)).
