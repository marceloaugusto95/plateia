import type { Metadata } from "next";
import type { ReactNode } from "react";
import { darkViewport, Document } from "@/components/document";
import { dictionaryOf } from "@/lib/i18n";
import { readVisitor } from "@/lib/visitor";

export const viewport = darkViewport;

/** These pages belong to one visitor and last a day, so search engines have no use for them. */
export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = dictionaryOf((await readVisitor()).lang).site;
  return { title, description, robots: { index: false, follow: false } };
}

export default async function VisitLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { lang } = await readVisitor();
  return <Document lang={lang}>{children}</Document>;
}
