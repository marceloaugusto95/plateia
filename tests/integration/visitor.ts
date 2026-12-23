import { NextRequest } from "next/server";

export const SITE = "https://plateia.test";

type Handler = (
  request: NextRequest,
  // Each route has its own type for the address parameters.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: any,
) => Promise<Response>;

type Options = {
  params?: Record<string, string>;
  body?: unknown;
  origin?: string | null;
};

/** A browser as the server sees it: it sends the cookie it was given. */
export class Visitor {
  cookie: string | null = null;

  async send(
    handler: Handler,
    method: "GET" | "POST" | "DELETE",
    { params = {}, body, origin = SITE }: Options = {},
  ) {
    const headers = new Headers({ host: "plateia.test" });
    if (this.cookie) headers.set("cookie", this.cookie);
    if (origin) headers.set("origin", origin);
    const response = await handler(
      new NextRequest(`${SITE}/api`, {
        method,
        headers,
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve(params) },
    );
    const received = response.headers.get("set-cookie");
    if (received) this.cookie = received.split(";")[0]!;
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? JSON.parse(text) : null,
    };
  }
}
