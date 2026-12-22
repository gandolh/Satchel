------------------------------ MODULE Sending ------------------------------
(***************************************************************************)
(* You write one message and press Send. The request or its answer can get *)
(* lost, a request the page gave up on can still arrive, and the stored    *)
(* message also comes to the page by itself, over the live connection or   *)
(* in a page of messages. Meanwhile you leave the chat and come back, and  *)
(* the page reloads.                                                       *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  MaxPosts,   \* the first send and its retries
  Retry,      \* what Retry sends: "the same client ID" (the code today) or "a new one"
  Reconcile,  \* what takes the unsent bubble away: "its stored message" (the code today) or "the answer"
  Keeper      \* what holds the unsent bubble: "the tab" (the code today) or "the screen", gone when you leave the chat

VARIABLES
  bubble,   \* PendingMessage: [status, clientId]; status is "none", "sending", "failed" or "gone"
  posts,    \* the requests, in the order they were sent: [clientId, onItsWay, awaited, seq: what it answers]
  stored,   \* the messages table: the client ID of each row, in the order of seq
  shown,    \* the rows on the screen
  chat      \* "loaded", "loading" (just opened, or its page fails) or "closed"

vars == <<bubble, posts, stored, shown, chat>>

Init ==
  /\ bubble = [status |-> "none", clientId |-> 0]
  /\ posts = <<>>
  /\ stored = <<>>
  /\ shown = {}
  /\ chat = "loaded"

Post(clientId) == Append(posts, [clientId |-> clientId, onItsWay |-> TRUE, awaited |-> TRUE, seq |-> 0])
NoneAwaited == [p \in 1..Len(posts) |-> [posts[p] EXCEPT !.awaited = FALSE]]
Lost == IF bubble.status = "none" THEN bubble ELSE [bubble EXCEPT !.status = "gone"]
OnTheScreen(seq) == IF chat = "closed" THEN shown ELSE shown \cup {seq}
RowOf(clientId) == CHOOSE s \in 1..Len(stored) : stored[s] = clientId

(* web/src/thread/model.ts, reconcilePending: the bubble goes when a message with its client ID is there. *)
Reconciled(seq) == IF stored[seq] = bubble.clientId THEN [bubble EXCEPT !.status = "gone"] ELSE bubble

(* web/src/thread/unsent.ts, send: "sendStarted", then post up to its await. *)
Send ==
  /\ chat # "closed"
  /\ bubble.status = "none"
  /\ bubble' = [status |-> "sending", clientId |-> 1]
  /\ posts' = Post(1)
  /\ UNCHANGED <<stored, shown, chat>>

(* server/src/db/store.ts, appendMessage: one transaction looks the client ID up and adds the row. *)
AppendMessage == \E p \in 1..Len(posts) :
  /\ posts[p].onItsWay
  /\ LET known == \E s \in 1..Len(stored) : stored[s] = posts[p].clientId
     IN
     /\ stored' = IF known THEN stored ELSE Append(stored, posts[p].clientId)
     /\ posts' = [posts EXCEPT ![p].onItsWay = FALSE,
                               ![p].seq = IF known THEN RowOf(posts[p].clientId) ELSE Len(stored) + 1]
  /\ UNCHANGED <<bubble, shown, chat>>

(* The request never reaches the server. *)
RequestIsLost == \E p \in 1..Len(posts) :
  /\ posts[p].onItsWay
  /\ posts' = [posts EXCEPT ![p].onItsWay = FALSE]
  /\ UNCHANGED <<bubble, stored, shown, chat>>

(* unsent.ts, post after its await: "sendSucceeded", also when you have left the chat. *)
SendSucceeded == \E p \in 1..Len(posts) :
  /\ posts[p].awaited
  /\ posts[p].seq # 0
  /\ posts' = [posts EXCEPT ![p].awaited = FALSE]
  /\ shown' = OnTheScreen(posts[p].seq)
  /\ bubble' = Reconciled(posts[p].seq)
  /\ UNCHANGED <<stored, chat>>

(* unsent.ts, post: no answer in 10 seconds, the network fails, or the answer breaks off. The request may still arrive. *)
SendFailed == \E p \in 1..Len(posts) :
  /\ posts[p].awaited
  /\ posts' = [posts EXCEPT ![p].awaited = FALSE]
  /\ bubble' = IF bubble.status = "sending" THEN [bubble EXCEPT !.status = "failed"] ELSE bubble
  /\ UNCHANGED <<stored, shown, chat>>

(* unsent.ts, retry: "Not sent. Tap to retry". *)
RetryStarted ==
  /\ chat # "closed"
  /\ bubble.status = "failed"
  /\ Len(posts) < MaxPosts
  /\ LET clientId == IF Retry = "the same client ID" THEN bubble.clientId ELSE bubble.clientId + 1
     IN
     /\ bubble' = [status |-> "sending", clientId |-> clientId]
     /\ posts' = Post(clientId)
  /\ UNCHANGED <<stored, shown, chat>>

(* web/src/thread/model.ts, threadReducer "received" and "loaded": the row comes by itself. *)
Received == \E s \in 1..Len(stored) :
  /\ chat # "closed"
  /\ s \notin shown
  /\ shown' = shown \cup {s}
  /\ bubble' = IF Reconcile = "its stored message" THEN Reconciled(s) ELSE bubble
  /\ UNCHANGED <<posts, stored, chat>>

(* You press Back, open another chat, or turn the phone into the wide layout: ThreadScreen.tsx is thrown away. *)
LeaveChat ==
  /\ chat # "closed"
  /\ chat' = "closed"
  /\ shown' = {}
  /\ IF Keeper = "the tab" THEN UNCHANGED <<bubble, posts>> ELSE bubble' = Lost /\ posts' = NoneAwaited
  /\ UNCHANGED stored

(* The page reloads. unsent.ts, kept: a message that was "Sending..." is read back as "Not sent". *)
Reload ==
  /\ chat' = "closed"
  /\ shown' = {}
  /\ posts' = NoneAwaited
  /\ bubble' = IF Keeper = "the screen" THEN Lost
               ELSE IF bubble.status = "sending" THEN [bubble EXCEPT !.status = "failed"] ELSE bubble
  /\ UNCHANGED stored

(* unsent.ts, follow: the screen starts with the tab's list. *)
OpenChat ==
  /\ chat = "closed"
  /\ chat' = "loading"
  /\ UNCHANGED <<bubble, posts, stored, shown>>

(* web/src/thread/model.ts, threadReducer "loaded", for the last page. *)
ChatLoads ==
  /\ chat = "loading"
  /\ chat' = "loaded"
  /\ shown' = 1..Len(stored)
  /\ bubble' = IF Reconcile = "its stored message" /\ \E s \in 1..Len(stored) : stored[s] = bubble.clientId
               THEN [bubble EXCEPT !.status = "gone"] ELSE bubble
  /\ UNCHANGED <<posts, stored>>

Next ==
  \/ Send
  \/ AppendMessage
  \/ RequestIsLost
  \/ SendSucceeded
  \/ SendFailed
  \/ RetryStarted
  \/ Received
  \/ LeaveChat
  \/ Reload
  \/ OpenChat
  \/ ChatLoads

Spec == Init /\ [][Next]_vars

(* 4. A message sent again with its client ID is stored once. *)
AMessageIsStoredOnce == Len(stored) <= 1

(* 2, for your own message: once the chat is loaded it is there once, as an unsent bubble or as a stored message. *)
YourMessageIsThereOnce ==
  chat = "loaded" /\ bubble.status # "none" => (IF bubble.status = "gone" THEN 0 ELSE 1) + Cardinality(shown) = 1
=============================================================================
