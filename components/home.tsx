import type { Metadata } from "next";
import { Auditorium } from "@/components/auditorium";
import { HOME } from "@/components/document";
import { OpenRoom } from "@/components/open-room";
import { EVENT } from "@/lib/event";
import { dictionaryOf, LOCALES } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";
import { SITE_URL } from "@/lib/site";

export function homeMetadata(lang: Lang): Metadata {
  const { title, description } = dictionaryOf(lang).site;
  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: HOME[lang],
      languages: { [LOCALES.en]: HOME.en, [LOCALES.pt]: HOME.pt },
    },
    openGraph: { title, description, type: "website", url: HOME[lang] },
  };
}

export function Home({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang);
  const [everyone, onlyOne] = t.home.title;
  return (
    <>
      <div className="grid items-center gap-x-10 gap-y-8 pt-8 sm:pt-14 lg:grid-cols-[7fr_5fr]">
        <div>
          <h1 className="font-poster text-[clamp(2.75rem,13.3vw,6.5rem)] leading-[0.9] font-black uppercase lg:text-[clamp(4rem,6.5vw,5.75rem)]">
            {everyone}{" "}
            <span className="mt-[0.08em] block text-ipe">{onlyOne}</span>
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg text-haze">{t.home.lead}</p>
          <div className="mt-7">
            <OpenRoom label={t.home.enter} className="px-6 py-3 text-lg" />
            <p className="mt-3 text-sm text-haze">{t.home.note}</p>
          </div>
        </div>
        <figure>
          <Auditorium className="mx-auto w-full max-w-md lg:max-w-none" />
          <figcaption className="mt-1 text-center text-sm text-haze">
            <span className="font-bold text-mist">{EVENT.title}</span>
            <br />
            {t.event}
          </figcaption>
        </figure>
      </div>
      <ul className="mt-16 grid gap-8 sm:grid-cols-3 lg:mt-24">
        {t.home.points.map(({ title, text }) => (
          <li key={title} className="border-t-2 border-line pt-4">
            <h2 className="font-poster text-2xl leading-tight font-extrabold">
              {title}
            </h2>
            <p className="mt-2 text-haze">{text}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
