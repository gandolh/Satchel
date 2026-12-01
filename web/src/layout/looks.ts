export const safeX =
  "pl-[max(--spacing(4),env(safe-area-inset-left,0px))] pr-[max(--spacing(4),env(safe-area-inset-right,0px))]";

export const screen = "flex min-h-0 min-w-0 flex-1 flex-col";
export const screenBody = "min-h-0 flex-1 overflow-y-auto overscroll-contain";

export const iconButton =
  "-ml-2 inline-grid size-12 flex-none place-items-center rounded-pill border-0 bg-transparent p-0 text-ink hover:bg-control wide:size-10 [&_svg]:size-6";

export const listNote = "grid justify-items-start gap-3 px-4 py-6 text-compact text-ink-2";

export const field = "grid gap-2";
export const fieldLabel = "text-compact font-semibold text-ink";
export const fieldInput =
  "block min-h-12 w-full rounded-md border border-outline bg-sunk px-4 text-input text-ink focus-visible:outline-offset-1";

export const errorLine = "text-compact text-pretty text-bad";
