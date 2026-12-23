import { Notice } from "@/components/notice";
import { OpenRoom } from "@/components/open-room";
import { dictionaryOf } from "@/lib/i18n";
import { readVisitor } from "@/lib/visitor";

export default async function Missing() {
  const t = dictionaryOf((await readVisitor()).lang);
  return (
    <Notice {...t.missing}>
      <OpenRoom label={t.home.enter} />
    </Notice>
  );
}
