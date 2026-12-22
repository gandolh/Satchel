------------------------------ MODULE Sending ------------------------------
(***************************************************************************)
(* You write one message and press Send. The request or its answer can get *)
(* lost, a request the page gave up on can still arrive, and the stored    *)
(* message also comes to the page by itself, over the live connection or   *)
(* in a page of messages.                                                  *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  MaxPosts,   \* the first send and its retries
  Retry,      \* what Retry sends: "the same client ID" (the code today) or "a new one"
  Reconcile   \* what takes the unsent bubble away: "its stored message" (the code today) or "the answer"

VARIABLES
  bubble,   \* PendingMessage: [status, clientId]; status is "none", "sending", "failed" or "gone"
  posts,    \* the requests, in the order they were sent: [clientId, onItsWay, awaited, seq: what it answers]
  stored,   \* the messages table: the client ID of each row, in the order of seq
  shown     \* the rows on the screen

vars == <<bubble, posts, stored, shown>>

Init ==
  /\ bubble = [status |-> "none", clientId |-> 0]
  /\ posts = <<>>
  /\ stored = <<>>
  /\ shown = {}

Post(clientId) == Append(posts, [clientId |-> clientId, onItsWay |-> TRUE, awaited |-> TRUE, seq |-> 0])
RowOf(clientId) == CHOOSE s \in 1..Len(stored) : stored[s] = clientId

(* web/src/thread/model.ts, reconcilePending: the bubble goes when a message with its client ID is there. *)
Reconciled(seq) == IF stored[seq] = bubble.clientId THEN [bubble EXCEPT !.status = "gone"] ELSE bubble

(* web/src/thread/ThreadScreen.tsx, send: "sendStarted", then post up to its await. *)
Send ==
  /\ bubble.status = "none"
  /\ bubble' = [status |-> "sending", clientId |-> 1]
  /\ posts' = Post(1)
  /\ UNCHANGED <<stored, shown>>

(* server/src/db/store.ts, appendMessage: one transaction looks the client ID up and adds the row. *)
AppendMessage == \E p \in 1..Len(posts) :
  /\ posts[p].onItsWay
  /\ LET known == \E s \in 1..Len(stored) : stored[s] = posts[p].clientId
     IN
     /\ stored' = IF known THEN stored ELSE Append(stored, posts[p].clientId)
     /\ posts' = [posts EXCEPT ![p].onItsWay = FALSE,
                               ![p].seq = IF known THEN RowOf(posts[p].clientId) ELSE Len(stored) + 1]
  /\ UNCHANGED <<bubble, shown>>

(* The request never reaches the server. *)
RequestIsLost == \E p \in 1..Len(posts) :
  /\ posts[p].onItsWay
  /\ posts' = [posts EXCEPT ![p].onItsWay = FALSE]
  /\ UNCHANGED <<bubble, stored, shown>>

(* ThreadScreen.tsx, post after its await: "sendSucceeded". *)
SendSucceeded == \E p \in 1..Len(posts) :
  /\ posts[p].awaited
  /\ posts[p].seq # 0
  /\ posts' = [posts EXCEPT ![p].awaited = FALSE]
  /\ shown' = shown \cup {posts[p].seq}
  /\ bubble' = Reconciled(posts[p].seq)
  /\ UNCHANGED stored

(* ThreadScreen.tsx, post: no answer in 10 seconds, or the network fails. The request may still arrive. *)
SendFailed == \E p \in 1..Len(posts) :
  /\ posts[p].awaited
  /\ posts' = [posts EXCEPT ![p].awaited = FALSE]
  /\ bubble' = IF bubble.status = "sending" THEN [bubble EXCEPT !.status = "failed"] ELSE bubble
  /\ UNCHANGED <<stored, shown>>

(* ThreadScreen.tsx, retry: "Not sent. Tap to retry". *)
RetryStarted ==
  /\ bubble.status = "failed"
  /\ Len(posts) < MaxPosts
  /\ LET clientId == IF Retry = "the same client ID" THEN bubble.clientId ELSE bubble.clientId + 1
     IN
     /\ bubble' = [status |-> "sending", clientId |-> clientId]
     /\ posts' = Post(clientId)
  /\ UNCHANGED <<stored, shown>>

(* web/src/thread/model.ts, threadReducer "received" and "loaded": the row comes by itself. *)
Received == \E s \in 1..Len(stored) :
  /\ s \notin shown
  /\ shown' = shown \cup {s}
  /\ bubble' = IF Reconcile = "its stored message" THEN Reconciled(s) ELSE bubble
  /\ UNCHANGED <<posts, stored>>

Next ==
  \/ Send
  \/ AppendMessage
  \/ RequestIsLost
  \/ SendSucceeded
  \/ SendFailed
  \/ RetryStarted
  \/ Received

Spec == Init /\ [][Next]_vars

(* 4. A message sent again with its client ID is stored once. *)
AMessageIsStoredOnce == Len(stored) <= 1

(* 2, for your own message: it is on the screen once, as an unsent bubble or as a stored message. *)
YourMessageIsThereOnce ==
  bubble.status # "none" => (IF bubble.status = "gone" THEN 0 ELSE 1) + Cardinality(shown) = 1
=============================================================================
