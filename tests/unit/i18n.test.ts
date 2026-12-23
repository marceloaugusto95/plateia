import { describe, expect, it } from "vitest";
import { dictionaryOf, money, seatList } from "@/lib/i18n";

/** Every text in a dictionary, by its path. Texts with values are functions. */
function textsOf(node: object, path = ""): [string, unknown][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? textsOf(value, `${path}${key}.`)
      : [[`${path}${key}`, value] as [string, unknown]],
  );
}

describe("languages", () => {
  const en = new Map(textsOf(dictionaryOf("en")));
  const pt = new Map(textsOf(dictionaryOf("pt")));

  it("have the same texts, in the same order", () => {
    expect([...pt.keys()]).toEqual([...en.keys()]);
  });

  it("have no empty text, and take the same values", () => {
    for (const [path, text] of en) {
      const other = pt.get(path);
      expect(typeof other, path).toBe(typeof text);
      if (typeof text === "function") {
        expect((other as typeof text).length, path).toBe(text.length);
      } else {
        expect(text, path).toMatch(/\S/);
        expect(other, path).toMatch(/\S/);
      }
    }
  });

  it("do not share a text that should have been translated", () => {
    const sameOnPurpose = ["room.zones.premium"];
    const same = [...en]
      .filter(
        ([path, text]) => typeof text === "string" && pt.get(path) === text,
      )
      .map(([path]) => path)
      .filter((path) => !sameOnPurpose.includes(path));
    expect(same).toEqual([]);
  });

  it("show prices in reais, each in its own way", () => {
    expect(money("en", 36_000)).toBe("R$360.00");
    expect(money("pt", 36_000)).toBe("R$\u00a0360,00");
    expect(money("pt", 18_000, "short")).toBe("R$\u00a0180");
  });

  it("list seats the way people say them", () => {
    expect(seatList("en", ["B3", "B4"])).toBe("B3 and B4");
    expect(seatList("pt", ["B3", "B4", "C1"])).toBe("B3, B4 e C1");
  });
});
