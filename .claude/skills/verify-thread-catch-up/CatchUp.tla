------------------------------ MODULE CatchUp ------------------------------
(***************************************************************************)
(* One open chat catches up: the newest page when it opens, older pages     *)
(* down to what you have seen, pages upwards when it reconnects, one by    *)
(* one over the live connection, and by polling while that is down. The    *)
(* page and the server each run one thing at a time, so only an await lets *)
(* something else in. The messages of the chat are 1, 2, 3, ... here; the  *)
(* real seq has gaps, because all chats share one counter.                 *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  StoredAtOpen,  \* messages in the chat when it is opened, all of them from others
  SeenAtOpen,    \* how many of those you had seen before
  MaxStored,     \* messages at the end
  YouWrite,      \* TRUE: you write some of the new ones
  PageSize,      \* messages in a page (200 in the code)
  Requests,      \* the fetchNew and loadOlder runs that can be under way at once
  Failures,      \* TRUE: a request for messages can fail: no network, a timeout, a 5xx
  Refusals,      \* TRUE: it can also fail with an error the page doesn't retry: a 4xx, an answer it can't read
  Seen,          \* when "seen" is sent: "after a page" or "after all pages" (the code today), which is once everything
                 \* you hadn't seen is there
  SeenBefore,    \* what you had seen, down to which the page loads:
                 \*   "your marker"       as the last answer has it, also when a message of yours moved it
                 \*   "at the opening"    as the first answer had it, and never a message written here (the code today)
  Gap,           \* a newest page above everything that is there, so that something between them can be missing:
                 \*   "is merged"         as if it touched
                 \*   "starts again"      the list begins at this page, whatever was there
                 \*   "starts again until settled"  after that the page asks upwards instead (the code today)
  Merge,         \* "by seq" (the code today) or "at the end"
  Refused,       \* a catch-up that failed with such an error "is over" or "drops the connection" (the code
                 \* today), as after any other failure
  Sign,          \* "Can't reach Satchel. Trying again.", while the live connection is up,
                 \* "stays" or "is hidden" (the code today)
  WritingMarks,  \* TRUE: your marker moves to a message you write (the code today)
  Deaths,        \* TRUE: the live connection can die without a close, and nobody tells the page
  Beat,          \* the server's sign of life: "none", "with each ping", 25 seconds after the opening at the
                 \* earliest, or "also at the opening" (the code today)
  Others,        \* somebody else can sign in in another tab, and you again after them: "never", "while the page is
                 \* away", or "at any moment", also while it is in sight and sure of its account
  Asks,          \* what waits after a break until the server says that this is still the same account:
                 \* "the connection" or "every request" (the code today)
  Answers,       \* which answer counts: "any", or the one to a question "since the break" (the code today)
  Names          \* TRUE: every request names the account of its page, and the server does nothing for one that comes
                 \* with another's cookie (the code today)

Idle == [by |-> "nobody", cookie |-> "none", answered |-> FALSE, asks |-> "newest", from |-> 0,
         first |-> 0, last |-> 0, older |-> FALSE, marker |-> 0, wasLoaded |-> FALSE]

VARIABLES
  stored,    \* how many messages the server has
  mine,      \* those you wrote
  answers,   \* those whose answer to the send is on its way to the page
  marker,    \* your seen marker on the server
  seenSent,  \* the highest number the page sent as "seen"
  page,      \* ThreadState: [loaded, settled, oldest, cursor, older, seenBefore, shown], and ThreadScreen's offline and
             \* loadError. Nothing is missing from oldest to cursor, and older says that the server has some before.
  request,   \* [Requests -> one run of fetchNew, or of loadOlder, which is by "the reader"], with the cookie that went
             \* along, "none" before it goes out
  link,      \* the live connection: "down", "asking" (is this still the same account?), "syncing" or "live"
  heard,     \* the last message that came to the page over this connection
  buffered,  \* what live.ts holds back while it asks and syncs
  dead,      \* nothing comes over this connection any more, and no close event says so
  counting,  \* live.ts heard a beat on this connection, so it notices a minute of silence
  cookie,    \* whose session the browser sends along: "yours" or "another's"
  known,     \* live.ts: the server has said since the last break that the cookie is yours
  question,  \* the question whose cookie it is, on its way: "none", or the cookie it went out with
  asTheirs   \* the server has answered or stored something of this page under another's account

chat == <<stored, mine, answers, marker, seenSent>>
line == <<dead, counting>>
sure == <<known, question>>
account == <<cookie, sure, asTheirs>>
vars == <<chat, page, request, link, heard, buffered, line, account>>

Max(a, b) == IF a > b THEN a ELSE b
Min(a, b) == IF a < b THEN a ELSE b
Range(q) == {q[i] : i \in 1..Len(q)}
Shown == Range(page.shown)

(* web/src/api.ts, call: a request waits here until the account is known. *)
MayAsk == Asks = "every request" => known
Forget ==
  /\ known' = FALSE
  /\ question' = IF Answers = "since the break" THEN "none" ELSE question

(* server/src/plugins/auth/guard.ts, onRequest: what the server does with a request that came with this cookie. *)
Refuses(with) == Names /\ with = "another's"
Taken(with) == asTheirs' = (asTheirs \/ (with = "another's" /\ ~Names))

(* asks: the "newest" page, the one "after" a number, or the one "before" it. *)
Ask(by, asks, from, wasLoaded) ==
  [Idle EXCEPT !.by = by, !.cookie = IF MayAsk THEN cookie ELSE "none", !.asks = asks, !.from = from, !.wasLoaded = wasLoaded]
Running(r) == request[r].by # "nobody"
IsOut(r) == request[r].cookie # "none"
Free == {r \in Requests : ~Running(r)}
FirstFree == CHOOSE r \in Free : \A other \in Free : r <= other
FetchNew(by) ==
  [request EXCEPT ![FirstFree] =
    IF page.loaded THEN Ask(by, "after", page.cursor, TRUE) ELSE Ask(by, "newest", 0, FALSE)]

(* A run that nobody waits for any more goes on: nothing aborts it, and what it brings is still shown. *)
LeftOver(requests, by) ==
  [r \in Requests |-> IF requests[r].by = by THEN [requests[r] EXCEPT !.by = "left over"] ELSE requests[r]]

(* web/src/thread/model.ts, mergeMessages: a map by seq, sorted. *)
RECURSIVE Insert(_, _), MergeMessages(_, _)
Insert(q, s) ==
  IF q = <<>> \/ s < Head(q) THEN <<s>> \o q
  ELSE IF s = Head(q) THEN q
  ELSE <<Head(q)>> \o Insert(Tail(q), s)
MergeMessages(q, incoming) ==
  IF Merge = "at the end" THEN q \o incoming
  ELSE IF incoming = <<>> THEN q
  ELSE MergeMessages(Insert(q, Head(incoming)), Tail(incoming))

(* A message below oldest doesn't come in by itself: it comes with its page. *)
From(n, q) == SelectSeq(q, LAMBDA s : s >= n)
OneMore(p, s) == IF s \in Range(p.shown) \/ s < p.oldest THEN p.shown ELSE MergeMessages(p.shown, <<s>>)

(* web/src/thread/model.ts, threadReducer "received". *)
Received(p, s) ==
  IF s \in Range(p.shown) THEN p
  ELSE [p EXCEPT !.shown = OneMore(p, s), !.cursor = IF p.settled THEN Max(p.cursor, s) ELSE p.cursor]

RECURSIVE ReceivedAll(_, _)
ReceivedAll(p, q) == IF q = <<>> THEN p ELSE ReceivedAll(Received(p, Head(q)), Tail(q))

(* The chat is opened from the list while the live connection is up, or before it is. *)
Init ==
  /\ stored = StoredAtOpen
  /\ mine = {}
  /\ answers = {}
  /\ marker = SeenAtOpen
  /\ seenSent = 0
  /\ page = [loaded |-> FALSE, settled |-> FALSE, oldest |-> 0, cursor |-> 0, older |-> FALSE,
             seenBefore |-> MaxStored + 1, shown |-> <<>>, offline |-> FALSE, loadError |-> FALSE]
  /\ buffered = <<>>
  /\ dead = FALSE
  /\ cookie = "yours"
  /\ known = TRUE
  /\ question = "none"
  /\ asTheirs = FALSE
  /\ \/ /\ link = "live"
        /\ heard = stored
        /\ counting = (Beat = "also at the opening")
        /\ request = [r \in Requests |-> IF r = 1 THEN Ask("catch up", "newest", 0, FALSE) ELSE Idle]
     \/ /\ link = "down"
        /\ heard = 0
        /\ counting = FALSE
        /\ request = [r \in Requests |-> IF r = 1 THEN Ask("poll", "newest", 0, FALSE) ELSE Idle]

(* server/src/features/conversations/routes.ts, POST messages: appendMessage, then live.messageStored, *)
(* with no await between them. Someone else writes.                                                      *)
AppendMessage ==
  /\ stored < MaxStored
  /\ stored' = stored + 1
  /\ UNCHANGED <<mine, answers, marker, seenSent, page, request, link, heard, buffered, line, account>>

(* The same route when you write. Your marker moves to your own message (store.ts, appendMessage). *)
AppendYourMessage ==
  /\ YouWrite
  /\ stored < MaxStored
  /\ stored' = stored + 1
  /\ mine' = mine \cup {stored + 1}
  /\ answers' = answers \cup {stored + 1}
  /\ marker' = IF WritingMarks THEN stored + 1 ELSE marker
  /\ UNCHANGED <<seenSent, page, request, link, heard, buffered, line, account>>

(* web/src/thread/model.ts, threadReducer "sendSucceeded": it shows the message and leaves the cursor. *)
SendSucceeded == \E s \in answers :
  /\ answers' = answers \ {s}
  /\ page' = [page EXCEPT !.shown = OneMore(page, s)]
  /\ UNCHANGED <<stored, mine, marker, seenSent, request, link, heard, buffered, line, account>>

(* web/src/live.ts, ws.onmessage: shown at once when live, held back while it asks and syncs. *)
OnMessage ==
  /\ link # "down"
  /\ ~dead
  /\ heard < stored
  /\ heard' = heard + 1
  /\ IF link = "live"
     THEN page' = Received(page, heard + 1) /\ UNCHANGED buffered
     ELSE buffered' = Append(buffered, heard + 1) /\ UNCHANGED page
  /\ UNCHANGED <<chat, request, link, line, account>>

(* web/src/live.ts, ask: once for everybody who waits. The cookie goes along as it is now. *)
AskAccount ==
  /\ ~known
  /\ question = "none"
  /\ question' = cookie
  /\ UNCHANGED <<chat, page, request, link, heard, buffered, line, cookie, known, asTheirs>>

(* The answer. For another's cookie the runs that wait for it end, and the page goes over to them, or asks again. *)
AccountAnswered ==
  /\ question # "none"
  /\ known' = (question = "yours")
  /\ question' = "none"
  /\ request' = IF question = "yours" THEN request
                ELSE [r \in Requests |-> IF Running(r) /\ ~IsOut(r) THEN Idle ELSE request[r]]
  /\ UNCHANGED <<chat, page, link, heard, buffered, line, cookie, asTheirs>>

(* web/src/api.ts, call after its wait: the request goes out. *)
GoesOut == \E r \in Requests :
  /\ Running(r)
  /\ ~IsOut(r)
  /\ MayAsk
  /\ request' = [request EXCEPT ![r].cookie = cookie]
  /\ UNCHANGED <<chat, page, link, heard, buffered, line, account>>

(* The server answers GET messages: getConversation, then newestMessages or listMessages, with no await between    *)
(* them. Your marker counts from an answer with the newest page, because no later one has a lower marker. For      *)
(* another's cookie the answer is a refusal, and nothing is read.                                                  *)
Answer(q) ==
  LET last == CASE q.asks = "newest" -> stored
                [] q.asks = "after"  -> Min(q.from + PageSize, stored)
                [] q.asks = "before" -> q.from - 1
      first == IF q.asks = "after" THEN q.from + 1 ELSE IF last > PageSize THEN last + 1 - PageSize ELSE 1
  IN [q EXCEPT !.answered = TRUE, !.first = first, !.last = last,
               !.older = (q.asks # "after" /\ first > 1),
               !.marker = IF q.asks = "newest" \/ SeenBefore = "your marker" THEN marker ELSE MaxStored + 1]

ListMessages == \E r \in Requests :
  /\ Running(r)
  /\ IsOut(r)
  /\ ~request[r].answered
  /\ request' = [request EXCEPT ![r] = IF Refuses(@.cookie) THEN [@ EXCEPT !.answered = TRUE] ELSE Answer(@)]
  /\ Taken(request[r].cookie)
  /\ UNCHANGED <<chat, page, link, heard, buffered, line, cookie, sure>>

(* web/src/thread/model.ts, threadReducer "loaded": where the messages of an answer go. *)
Messages(q) == [i \in 1..(q.last + 1 - q.first) |-> q.first + i - 1]
IsFull(q) == Len(Messages(q)) = PageSize

StartsAt(p, q) ==
  [p EXCEPT !.loaded = TRUE, !.settled = FALSE, !.oldest = IF q.last = 0 THEN 0 ELSE q.first, !.cursor = q.last,
            !.older = q.older, !.shown = MergeMessages(From(q.first, p.shown), Messages(q))]
Joins(p, q) ==
  [p EXCEPT !.oldest = Min(p.oldest, q.first), !.cursor = Max(p.cursor, q.last),
            !.older = IF q.first <= p.oldest THEN q.older ELSE p.older,
            !.shown = MergeMessages(p.shown, Messages(q))]
WithNewest(p, q) ==
  IF ~p.loaded THEN StartsAt(p, q)
  ELSE IF q.last < Max(p.oldest, 1) THEN p
  ELSE IF q.first <= p.cursor \/ Gap = "is merged" THEN Joins(p, q)
  ELSE IF p.settled /\ Gap = "starts again until settled" THEN p
  ELSE StartsAt(p, q)
WithLater(p, q) ==
  [p EXCEPT !.cursor = Max(p.cursor, q.last), !.shown = MergeMessages(p.shown, From(p.oldest, Messages(q)))]
WithOlder(p, q) == IF q.from < p.oldest THEN p ELSE Joins(p, q)

(* What you hadn't seen is there. A message you wrote here moved the marker, past what may not be there. *)
ReachesSeen(p) ==
  \/ ~p.older
  \/ p.oldest <= p.seenBefore /\ (SeenBefore = "at the opening" => p.seenBefore \notin mine)

AfterPage(p, q) ==
  LET with == CASE q.asks = "newest" -> WithNewest(p, q)
                [] q.asks = "after"  -> WithLater(p, q)
                [] q.asks = "before" -> WithOlder(p, q)
      seen == [with EXCEPT !.seenBefore = IF SeenBefore = "your marker" THEN q.marker ELSE Min(@, q.marker)]
      more == q.asks = "after" /\ IsFull(q)
  IN [seen EXCEPT !.settled = @ \/ (~more /\ ReachesSeen(seen))]

(* web/src/thread/ThreadScreen.tsx, fetchNew after its await: "loaded" is dispatched, and the thread as it is then   *)
(* says what to ask next. It goes upwards while the pages are full or the newest page wasn't taken, then down until  *)
(* the thread is settled. After its last page the sign comes down. loadOlder asks for one page.                      *)
GoesOn(p, q) ==
  IF q.by = "the reader" THEN Idle
  ELSE IF (q.asks = "after" /\ IsFull(q)) \/ p.cursor < q.last THEN Ask(q.by, "after", p.cursor, q.wasLoaded)
  ELSE IF ~p.settled THEN Ask(q.by, "before", p.oldest, q.wasLoaded)
  ELSE Idle

Loaded == \E r \in Requests :
  /\ request[r].answered
  /\ ~Refuses(request[r].cookie)
  /\ LET q == request[r]
         after == AfterPage(page, q)
         next == GoesOn(after, q)
         isOver == next = Idle /\ q.by # "the reader"
     IN
     /\ page' = [after EXCEPT !.offline = @ /\ ~isOver, !.loadError = @ /\ ~isOver]
     /\ request' = [request EXCEPT ![r] = next]
  /\ UNCHANGED <<chat, link, heard, buffered, line, account>>

(* ThreadScreen.tsx, loadOlder: you scroll up, or press "Load older messages". One page at a time. *)
LoadOlder ==
  /\ page.loaded
  /\ page.older
  /\ \A r \in Requests : ~(Running(r) /\ request[r].asks = "before")
  /\ Free # {}
  /\ request' = [request EXCEPT ![FirstFree] = Ask("the reader", "before", page.oldest, TRUE)]
  /\ UNCHANGED <<chat, page, link, heard, buffered, line, account>>

(* ThreadScreen.tsx, showLoadFailure. It reads state.loaded from the render in which fetchNew started. When no page *)
(* was there yet it sets loadError, which is drawn only until the first page is there. A failed loadOlder says so in *)
(* the row above the first message.                                                                                 *)
ShowLoadFailure(q) ==
  IF q.by = "the reader" THEN page
  ELSE IF q.wasLoaded THEN [page EXCEPT !.offline = TRUE] ELSE [page EXCEPT !.loadError = TRUE]

(* What a request that failed leaves behind. A catch-up drops its connection (live.ts, drop), and the page polls *)
(* again; a poll comes again in 3 seconds.                                                                       *)
GiveUp(r, drops) ==
  /\ request' = [request EXCEPT ![r] = Idle]
  /\ page' = ShowLoadFailure(request[r])
  /\ link' = IF drops THEN "down" ELSE link
  /\ heard' = IF drops THEN 0 ELSE heard
  /\ buffered' = IF drops THEN <<>> ELSE buffered
  /\ dead' = (dead /\ ~drops)
  /\ counting' = (counting /\ ~drops)
  /\ IF drops THEN Forget ELSE UNCHANGED <<known, question>>
  /\ UNCHANGED <<chat, cookie, asTheirs>>

(* A request for messages fails with an error the page retries. *)
PageFails == \E r \in Requests :
  Failures /\ Running(r) /\ GiveUp(r, request[r].by = "catch up")

(* It fails with an error the page doesn't retry (ThreadScreen.tsx, useLiveCatchUp: all but SignedOut and a 404 *)
(* are thrown on).                                                                                               *)
PageRefused == \E r \in Requests :
  Refusals /\ Running(r) /\ GiveUp(r, request[r].by = "catch up" /\ Refused = "drops the connection")

Breaks(requests) ==
  /\ link' = "down"
  /\ heard' = 0
  /\ buffered' = <<>>
  /\ dead' = FALSE
  /\ counting' = FALSE
  /\ request' = LeftOver(requests, "catch up")
  /\ Forget
ABreak == Breaks(request) /\ UNCHANGED <<chat, page, asTheirs>>

(* web/src/api.ts, rethrowOtherAccount, and live.ts, refused: the page hears that its request came with another's     *)
(* cookie. It drops its connection, holds every request back, and asks who is signed in.                              *)
OtherAccount == \E r \in Requests :
  /\ request[r].answered
  /\ Refuses(request[r].cookie)
  /\ page' = ShowLoadFailure(request[r])
  /\ Breaks([request EXCEPT ![r] = Idle])
  /\ UNCHANGED <<chat, cookie, asTheirs>>

(* You press Send, and your text goes out with another's cookie. The server stores it under their name, or refuses it *)
(* and it stays with you as "Not sent" (Sending.tla). Under their name it is no message of yours, so chat stays.      *)
YourTextWithTheirCookie ==
  /\ MayAsk
  /\ cookie = "another's"
  /\ Taken(cookie)
  /\ IF Refuses(cookie) THEN Breaks(request) ELSE UNCHANGED <<request, link, heard, buffered, line, sure>>
  /\ UNCHANGED <<chat, page, cookie>>

(* Another tab of the browser: somebody else signs in, or you again. This page isn't told.                            *)
SignsInElsewhere ==
  /\ Others = "at any moment"
  /\ cookie' = IF cookie = "yours" THEN "another's" ELSE "yours"
  /\ UNCHANGED <<chat, page, request, link, heard, buffered, line, sure, asTheirs>>

LinkIsGone == link # "down" /\ ABreak /\ UNCHANGED cookie

(* web/src/live.ts, ws.onclose: what was on its way over this connection is gone. *)
OnClose == LinkIsGone

(* A router restarts, or the signal is gone for a while. The page isn't told. *)
Dies ==
  /\ Deaths
  /\ link # "down"
  /\ ~dead
  /\ dead' = TRUE
  /\ UNCHANGED <<chat, page, request, link, heard, buffered, counting, account>>

(* server/src/features/live/socket.ts, the beat with a ping, and live.ts, ws.onmessage. *)
FirstBeat ==
  /\ Deaths
  /\ Beat # "none"
  /\ link # "down"
  /\ ~dead
  /\ ~counting
  /\ counting' = TRUE
  /\ UNCHANGED <<chat, page, request, link, heard, buffered, dead, account>>

(* live.ts, a minute of silence after a beat: the page closes the connection and opens a new one (Opens). While the *)
(* connection works a beat always comes sooner.                                                                   *)
Silent == dead /\ counting /\ LinkIsGone

(* web/src/live.ts, onWake after more than five seconds: the page was away, hidden or stopped by the browser, and did *)
(* nothing meanwhile. Whoever is signed in now is who the cookie belongs to.                                         *)
WakesUp ==
  /\ Others # "never"
  /\ cookie' \in {"yours", "another's"}
  /\ ABreak

(* web/src/polling.ts, usePolling: at once when the connection is lost, then every 3 seconds, one at a time. *)
Poll ==
  /\ link # "live"
  /\ \A r \in Requests : request[r].by # "poll"
  /\ Free # {}
  /\ request' = FetchNew("poll")
  /\ UNCHANGED <<chat, page, link, heard, buffered, line, account>>

(* web/src/live.ts, ws.onopen: sync up to its first await, the question whether this is still the same account. It   *)
(* asks anew, since the socket may be younger than the last answer. The server had added the socket to the hub by   *)
(* then, and sent its first beat right behind the opening. The first connection of all doesn't ask, which is Opens  *)
(* with the answer and Sync right behind it.                                                                        *)
Opens ==
  /\ link = "down"
  /\ link' = "asking"
  /\ heard' = stored
  /\ dead' = FALSE
  /\ counting' = (Beat = "also at the opening")
  /\ Forget
  /\ UNCHANGED <<chat, page, request, buffered, cookie, asTheirs>>

(* The same account: the catch-up starts. Any other answer, or none, drops the connection, as OnClose does. *)
Sync ==
  /\ link = "asking"
  /\ known
  /\ Free # {}
  /\ link' = "syncing"
  /\ request' = FetchNew("catch up")
  /\ UNCHANGED <<chat, page, heard, buffered, line, account>>

(* web/src/live.ts, sync after the catch-up: the held-back messages are shown, and the polling stops. *)
SyncEnds ==
  /\ link = "syncing"
  /\ \A r \in Requests : request[r].by # "catch up"
  /\ link' = "live"
  /\ page' = ReceivedAll(page, buffered)
  /\ buffered' = <<>>
  /\ request' = LeftOver(request, "poll")
  /\ UNCHANGED <<chat, heard, line, account>>

(* web/src/thread/ThreadScreen.tsx, the effect that calls markSeen with the newest message from others. *)
MarkSeen ==
  /\ MayAsk
  /\ IF Seen = "after a page" THEN page.loaded ELSE page.settled
  /\ \E upTo \in Shown \ mine :
     /\ \A s \in Shown \ mine : s <= upTo
     /\ upTo > marker
     /\ seenSent' = upTo
     /\ marker' = IF cookie = "yours" THEN upTo ELSE marker
  /\ Taken(cookie)
  /\ IF Refuses(cookie) THEN Breaks(request) ELSE UNCHANGED <<request, link, heard, buffered, line, sure>>
  /\ UNCHANGED <<stored, mine, answers, page, cookie>>

Next ==
  \/ AppendMessage
  \/ AppendYourMessage
  \/ SendSucceeded
  \/ OnMessage
  \/ AskAccount
  \/ AccountAnswered
  \/ GoesOut
  \/ ListMessages
  \/ Loaded
  \/ LoadOlder
  \/ PageFails
  \/ PageRefused
  \/ OnClose
  \/ Dies
  \/ FirstBeat
  \/ Silent
  \/ WakesUp
  \/ Others # "never" /\ (SignsInElsewhere \/ OtherAccount \/ YourTextWithTheirCookie)
  \/ Poll
  \/ Opens
  \/ Sync
  \/ SyncEnds
  \/ MarkSeen

Spec == Init /\ [][Next]_vars

(* The connection is up, everything it will carry has arrived, and no request for messages is under way. Without a *)
(* connection the page polls, and it closes a dead one once it counts, so something is always about to load.      *)
Quiet ==
  /\ link = "live"
  /\ IF dead THEN ~counting ELSE heard = stored
  /\ \A r \in Requests : ~Running(r)
SignIsUp == page.offline /\ (Sign = "is hidden" => link # "live")

(* 1. Once nothing is loading and no sign is up, every stored message from oldest on is on the screen, and older is *)
(* true when there is one before it.                                                                                *)
EveryMessageIsOnTheScreen ==
  Quiet /\ page.loaded /\ ~SignIsUp =>
    \A s \in 1..stored : IF s >= page.oldest THEN s \in Shown ELSE page.older

(* 2. Each message is there once, in the order of seq. *)
EachMessageOnceInOrder == \A i, j \in 1..Len(page.shown) : i < j => page.shown[i] < page.shown[j]

(* 3. The page never sends "seen" for a message that is not on the screen. *)
SeenIsOnTheScreen == \A s \in (SeenAtOpen + 1)..seenSent : s \in Shown \cup mine

(* 3, for the marker on the server, which also moves when you write. *)
TheMarkerIsOnTheScreen == \A s \in (SeenAtOpen + 1)..marker : s \in Shown \cup mine

(* "Can't reach Satchel. Trying again." is up only while something is tried again. *)
TryingAgainIsTrue == SignIsUp => ~Quiet

(* The server takes a request for messages, a "seen" or a text of this page only for your account. *)
OnlyYourAccountIsAsked == ~asTheirs
=============================================================================
