import { CopyButton } from "@/components/copy-button";
import { QrCode } from "@/components/qr-code";
import { dictionaryOf } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";

/** The quickest way to see the map change on two screens. */
export function Share({ lang, address }: { lang: Lang; address: string }) {
  const t = dictionaryOf(lang);
  return (
    <details className="group rounded-lg border border-line p-4">
      <summary className="cursor-pointer font-bold">{t.share.title}</summary>
      <p className="mt-3 text-haze">{t.share.text}</p>
      <QrCode
        text={address}
        label={t.share.code}
        className="mt-3 w-full max-w-56 rounded-md"
      />
      <p className="mt-3 text-sm break-all">
        <a
          href={address}
          className="inline-block leading-6 underline underline-offset-4"
        >
          {t.share.link}
        </a>
      </p>
      <CopyButton text={address} label={t.copy.link} />
    </details>
  );
}
