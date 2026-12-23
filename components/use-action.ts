"use client";

import { useEffect, useState } from "react";
import { asProblem, type Problem } from "@/lib/screen/api";

export type Action = ReturnType<typeof useAction>;

/** Runs one action at a time, and keeps what went wrong with the last one. */
export function useAction() {
  const [running, setRunning] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  // The back button may bring the page back as it was, with the action still running.
  useEffect(() => {
    const recover = (event: PageTransitionEvent) => {
      if (event.persisted) setRunning(null);
    };
    window.addEventListener("pageshow", recover);
    return () => window.removeEventListener("pageshow", recover);
  }, []);

  /** Tells whether it worked. */
  async function run(
    name: string,
    work: () => Promise<unknown>,
  ): Promise<boolean> {
    if (running) return false;
    setRunning(name);
    setProblem(null);
    try {
      await work();
      setRunning(null);
      return true;
    } catch (error) {
      setProblem(asProblem(error));
      setRunning(null);
      return false;
    }
  }

  /** For when the visitor has moved on to something else. */
  const forget = () => setProblem(null);

  return { running, problem, run, forget };
}

/** Never resolves: the button stays busy until the browser leaves this page. */
export function leaveFor(address: string): Promise<never> {
  window.location.assign(address);
  return new Promise(() => {});
}
