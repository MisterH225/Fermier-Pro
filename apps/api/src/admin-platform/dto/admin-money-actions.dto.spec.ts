import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import {
  AdminArbitrateWeightDto,
  AdminVetAppointmentRefundDto
} from "./admin-platform.dto";

function errorsOf<T extends object>(cls: new () => T, body: unknown) {
  return validateSync(plainToInstance(cls, body) as object, {
    whitelist: true,
    forbidNonWhitelisted: true
  });
}

describe("AdminVetAppointmentRefundDto", () => {
  it("accepte un corps vide (remboursement total) ou un montant positif", () => {
    expect(errorsOf(AdminVetAppointmentRefundDto, {})).toHaveLength(0);
    expect(errorsOf(AdminVetAppointmentRefundDto, { amount: 12500 })).toHaveLength(0);
    expect(errorsOf(AdminVetAppointmentRefundDto, { amount: 99.5 })).toHaveLength(0);
  });

  it.each([
    [{ amount: -50000 }],
    [{ amount: 0 }],
    [{ amount: "99999999" }],
    [{ amount: Number.NaN }],
    [{ amount: Number.POSITIVE_INFINITY }],
    [{ amount: 1.234 }],
    [{ amount: 10, extra: true }]
  ])("refuse %j", (body) => {
    expect(errorsOf(AdminVetAppointmentRefundDto, body).length).toBeGreaterThan(0);
  });
});

describe("AdminArbitrateWeightDto", () => {
  it("accepte un poids positif", () => {
    expect(
      errorsOf(AdminArbitrateWeightDto, { arbitrationWeightKg: 87.5 })
    ).toHaveLength(0);
  });

  it.each([
    [{}],
    [{ arbitrationWeightKg: 0 }],
    [{ arbitrationWeightKg: -3 }],
    [{ arbitrationWeightKg: "80" }],
    [{ arbitrationWeightKg: Number.NaN }],
    [{ arbitrationWeightKg: 80, status: "CLOSED" }]
  ])("refuse %j", (body) => {
    expect(errorsOf(AdminArbitrateWeightDto, body).length).toBeGreaterThan(0);
  });
});
