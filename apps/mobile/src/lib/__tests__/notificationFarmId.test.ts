import { notificationFarmId } from "../notificationFarmId";

describe("notificationFarmId", () => {
  it("lit data.farmId", () => {
    expect(notificationFarmId({ data: { farmId: "f1" } })).toBe("f1");
  });

  it("lit farmId dans params JSON (rappel dépenses)", () => {
    expect(
      notificationFarmId({
        data: { params: JSON.stringify({ farmId: "f2", openExpense: true }) }
      })
    ).toBe("f2");
  });

  it("ignore params invalides ou absents", () => {
    expect(notificationFarmId({ data: { params: "{oops" } })).toBeUndefined();
    expect(notificationFarmId({ data: {} })).toBeUndefined();
    expect(notificationFarmId({ data: null })).toBeUndefined();
  });
});
