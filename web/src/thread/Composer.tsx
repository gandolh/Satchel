import { MAX_TEXT_LENGTH } from "@satchel/shared";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../lib/cn";
import { useMediaQuery } from "../polling";
import { drafts } from "./drafts";
import { canSend, COUNTER_FROM, textLength } from "./model";
import { Button } from "../components/ui/Button";

const TOUCH_QUERY = "(pointer: coarse)";
const MAX_LINES = 5;

export interface ComposerProps {
  account: string;
  conversationId: string;
  onSend: (text: string) => void;
  /** A text shared into the app, shown in place of the draft until it is sent. */
  sharedText?: string;
}

export function Composer({ account, conversationId, onSend, sharedText }: ComposerProps) {
  const [text, setText] = useState(() => sharedText ?? drafts.load(account, conversationId));
  useEffect(() => {
    if (sharedText !== undefined) drafts.share(account, conversationId, sharedText);
  }, [account, conversationId, sharedText]);
  const field = useRef<HTMLTextAreaElement>(null);
  const touch = useMediaQuery(TOUCH_QUERY);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || 22;
    const chrome = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_LINES + chrome)}px`;
  }, [text]);

  const length = textLength(text);
  const sendable = canSend(text);

  const send = () => {
    if (!canSend(text)) return;
    onSend(text);
    setText(drafts.sent(account, conversationId));
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || touch) return;
    event.preventDefault();
    send();
  };

  return (
    <form
      className="flex flex-none items-end gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(--spacing(3),env(safe-area-inset-bottom,0px))] wide:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="relative min-w-0 flex-1">
        <textarea
          ref={field}
          className="block min-h-12 w-full resize-none rounded-[24px] border border-outline bg-sunk px-4 py-2.75 text-input text-ink focus-visible:outline-offset-1"
          rows={1}
          value={text}
          placeholder="Message"
          aria-label="Message"
          enterKeyHint={touch ? "enter" : "send"}
          onChange={(event) => {
            setText(event.target.value);
            drafts.save(account, conversationId, event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {length >= COUNTER_FROM && (
          <span
            className={cn(
              "absolute right-3 bottom-[calc(100%+2px)] text-small",
              length > MAX_TEXT_LENGTH ? "font-semibold text-bad" : "text-muted",
            )}
          >
            {length} / {MAX_TEXT_LENGTH}
          </span>
        )}
      </div>
      <Button type="submit" press className="min-h-12 px-6 text-input max-wide:px-5" disabled={!sendable}>
        Send
      </Button>
    </form>
  );
}
