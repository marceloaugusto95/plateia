"use client";

import { Button } from "@/components/button";
import { useText } from "@/components/text";
import { leaveFor, useAction } from "@/components/use-action";
import { describeProblem, money } from "@/lib/i18n";
import { send } from "@/lib/screen/api";

type Props = { sessionId: string; amountCents: number };

export function PaymentForm({ sessionId, amountCents }: Props) {
  const { lang, t } = useText();
  const { running, problem, run } = useAction();

  const pay = () =>
    run("pay", async () => {
      const path = "/api/payments/simulated";
      const { url } = await send<{ url: string }>("POST", path, { sessionId });
      await leaveFor(url);
    });

  return (
    <>
      <Button className="w-full" isBusy={running !== null} onClick={pay}>
        {running ? t.payment.paying : t.payment.pay(money(lang, amountCents))}
      </Button>
      <p role="status" className="text-earth empty:hidden">
        {problem && describeProblem(lang, problem)}
      </p>
    </>
  );
}
