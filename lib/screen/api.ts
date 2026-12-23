import type { ErrorCode, ErrorDetails } from "@/lib/errors";

export type ProblemCode = ErrorCode | "rate_limited" | "unavailable";

/** The server said no, or did not answer. */
export class Problem extends Error {
  readonly code: ProblemCode;
  readonly details: ErrorDetails;

  constructor(code: ProblemCode, details: ErrorDetails = {}) {
    super(code);
    this.name = "Problem";
    this.code = code;
    this.details = details;
  }
}

export async function send<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Problem("unavailable");
  });
  const answer = await response.json().catch(() => null);
  if (response.ok) return answer as T;
  // The firewall answers this one before the request reaches the site.
  if (response.status === 429) throw new Problem("rate_limited");
  throw new Problem(answer?.error ?? "unavailable", answer?.details);
}

/** Anything unexpected reads as "try again". */
export function asProblem(error: unknown): Problem {
  return error instanceof Problem ? error : new Problem("unavailable");
}
