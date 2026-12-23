import { cookies } from "next/headers";
import { isLang, LANG_COOKIE, type Lang } from "@/lib/lang";
import { BUYER_COOKIE, verifyBuyer } from "@/lib/session";

/** Who is looking at a page that is drawn on request. The proxy settled both before. */
export async function readVisitor(): Promise<{
  lang: Lang;
  buyerId: string | null;
}> {
  const jar = await cookies();
  const lang = jar.get(LANG_COOKIE)?.value;
  return {
    lang: isLang(lang) ? lang : "en",
    buyerId: verifyBuyer(jar.get(BUYER_COOKIE)?.value),
  };
}
