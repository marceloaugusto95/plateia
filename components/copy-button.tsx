"use client";

import { useEffect, useRef, useState } from "react";
import { useText } from "@/components/text";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useText();
  const [answer, setAnswer] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      // Without permission, or without https, the browser refuses.
      await navigator.clipboard.writeText(text);
      setAnswer(t.copy.done);
    } catch {
      setAnswer(t.copy.failed);
    }
    timer.current = setTimeout(() => setAnswer(""), 2000);
  }

  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <button
        type="button"
        onClick={copy}
        className="min-h-8 cursor-pointer underline underline-offset-4 hover:text-ipe"
      >
        {label}
      </button>
      <span role="status">{answer}</span>
    </span>
  );
}
