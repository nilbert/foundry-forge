import React from "react";

type AutoResizeTextareaProps = Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "onInput"
>;

export const AutoResizeTextarea = React.forwardRef<
  HTMLTextAreaElement,
  AutoResizeTextareaProps
>(({ className, ...props }, ref) => {
  const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <textarea
      ref={ref}
      rows={1}
      className={`flex-1 resize-none rounded-xl border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 min-h-10.5 max-h-40 overflow-y-auto ${
        className ?? ""
      }`}
      onInput={handleInput}
      {...props}
    />
  );
});
AutoResizeTextarea.displayName = "AutoResizeTextarea";
