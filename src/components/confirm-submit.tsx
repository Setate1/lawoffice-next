"use client";

import type { ReactNode } from "react";

// A submit button that asks once before it does something you cannot undo from
// the same screen. Nothing clever: the browser's own confirm, and if the person
// says no the form is not sent.
export function ConfirmSubmit({
  children,
  message,
  className,
}: {
  children: ReactNode;
  message: string;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
