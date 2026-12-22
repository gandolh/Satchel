import type { seenLine } from "@satchel/shared";
import { clockTime } from "../chats/time";
import { Avatar } from "../layout/Avatar";
import { cn } from "../lib/cn";
import { seenByLabel, type PendingMessage } from "./model";

export const bubbleClass =
  "block max-w-[min(78%,560px)] rounded-bubble bg-bubble-in px-3 py-2 text-left text-ink shadow-[inset_0_0_0_1px_var(--color-line)]";
const failedBubble = "border-2 border-dashed border-bad bg-bg shadow-none";
export const bubbleText = "wrap-anywhere whitespace-pre-wrap";
export const bubbleMeta = "flex items-center justify-end gap-1 text-small tabular-nums text-muted";
const seenClass = "mt-1 flex items-center gap-1 text-small text-muted";
const seenFade = "motion-safe:animate-fade-in";

export function joinedCorners(own: boolean, startsRun: boolean, endsRun: boolean): string {
  if (own) return cn(!endsRun && "rounded-br-sm", !startsRun && "rounded-tr-sm");
  return cn(!endsRun && "rounded-bl-sm", !startsRun && "rounded-tl-sm");
}

export function PendingBubble({
  bubble,
  corners,
  onRetry,
  onDelete,
}: {
  bubble: PendingMessage;
  corners: string;
  onRetry: (bubble: PendingMessage) => void;
  onDelete: (bubble: PendingMessage) => void;
}) {
  if (bubble.status === "sending") {
    return (
      <div className={cn(bubbleClass, "bg-sent text-on-sent shadow-none", corners)}>
        <p className={bubbleText}>{bubble.text}</p>
        <span className={cn(bubbleMeta, "text-on-sent-meta")}>Sending…</span>
      </div>
    );
  }
  const failed = bubble.status === "failed";
  const content = (
    <>
      <p className={bubbleText}>{bubble.text}</p>
    </>
  );
  return (
    <>
      {failed ? (
        <button type="button" className={cn(bubbleClass, failedBubble, corners)} onClick={() => onRetry(bubble)}>
          {content}
        </button>
      ) : (
        <div className={cn(bubbleClass, failedBubble, corners)}>{content}</div>
      )}
      <div className="mt-1 flex items-baseline gap-3 text-small font-semibold text-bad">
        <p role="alert">{failed ? "Not sent. Tap to retry" : (bubble.error ?? "Not sent.")}</p>
        {!failed && (
          <button
            type="button"
            className="relative underline after:absolute after:-inset-3 after:content-['']"
            onClick={() => onDelete(bubble)}
          >
            Delete
          </button>
        )}
      </div>
    </>
  );
}

export function SeenLine({
  line,
  avatarName,
  claude,
  fadeIn,
}: {
  line: NonNullable<ReturnType<typeof seenLine>>;
  avatarName: string;
  claude: boolean;
  fadeIn: boolean;
}) {
  const className = cn(seenClass, fadeIn && seenFade);
  if (line.kind === "seenBy") return <p className={className}>{seenByLabel(line.names)}</p>;
  return (
    <p className={className}>
      <Avatar name={avatarName} claude={claude} size="xs" />
      {line.seenAt ? `Seen ${clockTime(new Date(line.seenAt))}` : "Seen"}
    </p>
  );
}
