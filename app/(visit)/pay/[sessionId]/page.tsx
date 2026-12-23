import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/notice";
import { PaymentForm } from "@/components/payment-form";
import { EVENT } from "@/lib/event";
import { dictionaryOf, money, seatList } from "@/lib/i18n";
import { findSimulatedPage } from "@/lib/payments/simulated";
import { readVisitor } from "@/lib/visitor";

const LINK = "underline underline-offset-4 hover:text-ipe";

export default async function SimulatedPaymentPage({
  params,
}: PageProps<"/pay/[sessionId]">) {
  const { sessionId } = await params;
  const [{ lang }, page] = await Promise.all([
    readVisitor(),
    findSimulatedPage(sessionId),
  ]);
  if (!page) notFound();

  const t = dictionaryOf(lang).payment;
  const room = `/s/${page.roomId}`;
  if (!page.isOpen) {
    return (
      <Notice title={t.closedTitle} text={t.closedText}>
        <Link href={room} className={LINK}>
          {t.room}
        </Link>
      </Notice>
    );
  }

  return (
    <Notice title={t.title} text={t.text}>
      <dl className="grid w-full grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-y border-line py-4 [&_dd]:text-right [&_dd]:font-bold [&_dt]:text-haze">
        <dt>{EVENT.title}</dt>
        <dd>{EVENT.venue}</dd>
        <dt>{t.seats}</dt>
        <dd>{seatList(lang, page.seatIds)}</dd>
        <dt>{t.total}</dt>
        <dd>{money(lang, page.amountCents)}</dd>
      </dl>
      <PaymentForm sessionId={sessionId} amountCents={page.amountCents} />
      <Link href={room} className={LINK}>
        {t.back}
      </Link>
    </Notice>
  );
}
