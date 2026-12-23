import type { ReactNode } from "react";
import { darkViewport, Document, HOME } from "@/components/document";

export const viewport = darkViewport;

export default function PortugueseLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Document lang="pt" addresses={HOME}>
      {children}
    </Document>
  );
}
