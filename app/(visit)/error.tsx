"use client";

import { Button } from "@/components/button";
import { Notice } from "@/components/notice";
import { useText } from "@/components/text";

export default function Failure({ retry }: { retry: () => void }) {
  const { t } = useText();
  return (
    <Notice title={t.failure.title} text={t.failure.text}>
      <Button onClick={() => retry()}>{t.failure.retry}</Button>
    </Notice>
  );
}
