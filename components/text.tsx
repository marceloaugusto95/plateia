"use client";

import { createContext, useContext, type ReactNode } from "react";
import { dictionaryOf } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";

const LangContext = createContext<Lang>("en");

export function LangProvider({
  lang,
  children,
}: {
  lang: Lang;
  children: ReactNode;
}) {
  return <LangContext value={lang}>{children}</LangContext>;
}

/** The language of the page and its texts, for components that run in the browser. */
export function useText() {
  const lang = useContext(LangContext);
  return { lang, t: dictionaryOf(lang) };
}
