import { Big_Shoulders, Hanken_Grotesk } from "next/font/google";
import type { Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { LangProvider } from "@/components/text";
import { dictionaryOf, LOCALES } from "@/lib/i18n";
import { LANGS, type Lang } from "@/lib/lang";
import { AUTHOR, REPOSITORY } from "@/lib/site";
import "@/app/globals.css";

const poster = Big_Shoulders({
  subsets: ["latin"],
  variable: "--big-shoulders",
  // Next has no measurements of this font to imitate it with a system one.
  adjustFontFallback: false,
});
const text = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--hanken-grotesk",
});

export const darkViewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0d1023",
};

export const HOME: Record<Lang, string> = { en: "/", pt: "/pt" };

/** The proxy turns this into a cookie and brings the visitor back to the same page. */
const SAME_PAGE: Record<Lang, string> = { en: "?lang=en", pt: "?lang=pt" };

type Props = {
  lang: Lang;
  /** Where each language lives. The home page has one address for each. */
  addresses?: Record<Lang, string>;
  children: ReactNode;
};

/** The whole page around the content. Each language of the site starts from here. */
export function Document({ lang, addresses = SAME_PAGE, children }: Props) {
  return (
    <html
      lang={LOCALES[lang]}
      className={`${poster.variable} ${text.variable}`}
    >
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <LangProvider lang={lang}>
          <Header lang={lang} addresses={addresses} />
          <main className="mx-auto w-full max-w-6xl flex-1 px-3 sm:px-6">
            {children}
          </main>
          <Footer lang={lang} />
        </LangProvider>
      </body>
    </html>
  );
}

function Header({ lang, addresses }: Required<Omit<Props, "children">>) {
  const t = dictionaryOf(lang);
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center gap-1 px-3 py-3 sm:px-6">
      <Link
        href={HOME[lang]}
        className="mr-auto font-poster text-2xl leading-none font-extrabold text-ipe"
      >
        Plateia
      </Link>
      <nav aria-label={t.header.language} className="flex">
        {LANGS.map((option) => (
          // A full page load, because the language also changes outside of React.
          <a
            key={option}
            href={addresses[option]}
            lang={LOCALES[option]}
            aria-current={option === lang ? "true" : undefined}
            className="px-2 py-1.5 text-sm text-haze uppercase hover:text-mist aria-[current]:font-bold aria-[current]:text-mist aria-[current]:underline aria-[current]:underline-offset-4"
          >
            {option}
          </a>
        ))}
      </nav>
      <a
        href={REPOSITORY}
        aria-label={t.header.code}
        className="px-2 py-1.5 text-sm text-haze hover:text-mist"
      >
        GitHub
      </a>
    </header>
  );
}

function Footer({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang);
  return (
    <footer className="mx-auto mt-16 w-full max-w-6xl px-3 pb-8 text-sm text-haze sm:px-6">
      <p>{t.footer.fiction}</p>
      <p>
        {t.footer.by}{" "}
        <a
          href={AUTHOR.url}
          className="inline-block leading-6 text-mist underline underline-offset-4 hover:text-ipe"
        >
          {AUTHOR.name}
        </a>
        .
      </p>
    </footer>
  );
}
