import { headers } from "next/headers";

export const REPOSITORY = "https://github.com/marceloaugusto95/plateia";
export const AUTHOR = {
  name: "Marcelo Augusto Fries",
  url: "https://marceloaugustofries.vercel.app",
} as const;

/** Where the deployed site lives. Only used in the preview cards of shared links. */
export const SITE_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "localhost:3000"}`;

/** The address that the visitor is using, for the links that they pass on. */
export async function currentOrigin(): Promise<string> {
  const sent = await headers();
  const host = sent.get("x-forwarded-host") ?? sent.get("host");
  return `${sent.get("x-forwarded-proto") ?? "http"}://${host}`;
}
