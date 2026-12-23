import type { ReactNode } from "react";
import { darkViewport, Document, HOME } from "@/components/document";

export const viewport = darkViewport;

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return (
    <Document lang="en" addresses={HOME}>
      {children}
    </Document>
  );
}
