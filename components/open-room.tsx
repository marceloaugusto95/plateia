"use client";

import { Button } from "@/components/button";
import { useText } from "@/components/text";
import { leaveFor, useAction } from "@/components/use-action";
import { describeProblem } from "@/lib/i18n";
import { send } from "@/lib/screen/api";

type Props = {
  label: string;
  /** Opens a new room even if the visitor already has one. */
  fresh?: boolean;
  look?: "primary" | "quiet";
  className?: string;
};

export function OpenRoom({ label, fresh, look, className }: Props) {
  const { lang, t } = useText();
  const { running, problem, run } = useAction();

  const open = () =>
    run("open", async () => {
      const { roomId } = await send<{ roomId: string }>("POST", "/api/rooms", {
        fresh,
      });
      await leaveFor(`/s/${roomId}?lang=${lang}`);
    });

  return (
    <div>
      <Button
        look={look}
        className={className}
        isBusy={running !== null}
        onClick={open}
      >
        {running ? t.room.opening : label}
      </Button>
      <p role="status" className="mt-2 text-earth empty:hidden">
        {problem && describeProblem(lang, problem)}
      </p>
    </div>
  );
}
