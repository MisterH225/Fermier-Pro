import { dedupeDetectedBatchNames } from "./detected-batch-names.util";

describe("dedupeDetectedBatchNames", () => {
  it("numbers detected batches that share a name", () => {
    const out = dedupeDetectedBatchNames([
      { id: "a", name: "Bande Eng-Avr/2026" },
      { id: "b", name: "Bande Eng-Jun/2026" },
      { id: "c", name: "Bande Eng-Jun/2026" },
      { id: "d", name: "Bande Eng-Jun/2026" }
    ]);
    expect(out.map((b) => b.name)).toEqual([
      "Bande Eng-Avr/2026",
      "Bande Eng-Jun/2026",
      "Bande Eng-Jun/2026 (2)",
      "Bande Eng-Jun/2026 (3)"
    ]);
    expect(out.map((b) => b.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("leaves unique names unchanged", () => {
    const input = [{ name: "Bande Dem-Mai/2026" }];
    expect(dedupeDetectedBatchNames(input)).toEqual(input);
  });
});
