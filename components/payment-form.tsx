"use client";

import { Button } from "@/components/button";
import { Status } from "@/components/status";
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
    <div className="w-full">
      <Button className="w-full" isBusy={running !== null} onClick={pay}>
        {running ? t.payment.paying : t.payment.pay(money(lang, amountCents))}
      </Button>
      <Status>{problem && describeProblem(lang, problem)}</Status>
    </div>
  );
}
