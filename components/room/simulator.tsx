"use client";

import { useRef } from "react";
import { Button } from "@/components/button";
import { useText } from "@/components/text";
import { useAction } from "@/components/use-action";
import { describeProblem, LOCALES } from "@/lib/i18n";
import { send } from "@/lib/screen/api";
import type { SimulationResult } from "@/lib/views";

type Props = {
  roomId: string;
  isCreator: boolean;
  result: SimulationResult | null;
  refresh: () => Promise<void>;
};

export function Simulator({ roomId, isCreator, result, refresh }: Props) {
  const { lang, t } = useText();
  const { running, problem, run } = useAction();

  const answer = useRef<HTMLDivElement>(null);

  async function ask(method: "POST" | "DELETE") {
    const path = `/api/rooms/${roomId}/simulations`;
    const worked = await run(method, () => send(method, path));
    await refresh();
    return worked;
  }

  async function simulate() {
    // On a phone the map is above the button, and the result comes below it.
    document.getElementById("map")?.scrollIntoView({ block: "nearest" });
    if (await ask("POST")) answer.current?.focus();
  }

  return (
    <section aria-labelledby="simulator">
      <h2
        id="simulator"
        className="font-poster text-2xl leading-none font-extrabold"
      >
        {t.simulator.title}
      </h2>
      <p className="mt-2 text-haze">{t.simulator.text}</p>
      <p className="mt-2 text-haze">
        {isCreator ? t.simulator.tip : t.simulator.guest}
      </p>
      {isCreator && (
        <Button
          className="mt-4 w-full"
          isBusy={running === "POST"}
          onClick={simulate}
        >
          {running === "POST" ? t.simulator.running : t.simulator.run}
        </Button>
      )}
      <p role="status" className="mt-2 text-earth empty:hidden">
        {problem && describeProblem(lang, problem)}
      </p>
      <div ref={answer} tabIndex={-1} className="scroll-mb-32 outline-none">
        {result && <Result {...result} />}
      </div>
      {result && isCreator && (
        <Button
          look="quiet"
          className="mt-4 w-full"
          isBusy={running === "DELETE"}
          onClick={() => ask("DELETE")}
        >
          {running === "DELETE" ? t.simulator.releasing : t.simulator.release}
        </Button>
      )}
    </section>
  );
}

const COUNTS = ["attempts", "tickets", "refused"] as const;
const TIMES = ["p50", "p95"] as const;

function Result({ naive, protected: safe }: SimulationResult) {
  const { lang, t } = useText();
  const time = new Intl.NumberFormat(LOCALES[lang], {
    style: "unit",
    unit: "millisecond",
    maximumFractionDigits: 0,
  });
  return (
    <>
      <table className="mt-5 w-full border-collapse text-right tabular-nums">
        <caption className="pb-3 text-left text-sm text-haze">
          {t.simulator.caption}
        </caption>
        <thead className="align-bottom text-sm leading-tight">
          <tr>
            <td />
            <th scope="col" className="w-[28%] pb-1 pl-3 font-bold">
              {t.simulator.naive}
            </th>
            <th scope="col" className="w-[28%] pb-1 pl-3 font-bold">
              {t.simulator.protected}
            </th>
          </tr>
        </thead>
        <tbody className="[&_th]:text-left [&_th]:font-normal [&_tr]:border-t [&_tr]:border-line">
          <tr className="font-poster text-6xl leading-none font-black">
            <th scope="row" className="py-3 font-sans text-base leading-tight">
              {t.simulator.doubleSold}
            </th>
            <td className="py-3 text-earth">{naive.doubleSold}</td>
            <td className="py-3 text-ipe">{safe.doubleSold}</td>
          </tr>
          {COUNTS.map((name) => (
            <tr key={name}>
              <th scope="row" className="py-1.5">
                {t.simulator[name]}
              </th>
              <td>{naive[name]}</td>
              <td>{safe[name]}</td>
            </tr>
          ))}
          {TIMES.map((name) => (
            <tr key={name}>
              <th scope="row" className="py-1.5">
                {t.simulator[name]}
              </th>
              <td>{time.format(naive[name])}</td>
              <td>{time.format(safe[name])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-haze">{t.simulator.cost}</p>
    </>
  );
}
