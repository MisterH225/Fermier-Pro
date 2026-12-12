import { BadRequestException } from "@nestjs/common";
import { VetAppointmentService } from "./vet-appointment.service";

/** SECURITY_AUDIT_REPORT finding 10 : remboursement manuel admin borné. */
describe("VetAppointmentService.adminManualRefund", () => {
  function build(row: Record<string, unknown> | null) {
    const creditVetRefund = jest.fn().mockResolvedValue(undefined);
    const fundCreate = jest.fn().mockResolvedValue({});
    const unblockSlot = jest.fn().mockResolvedValue(undefined);
    const prisma = {
      vetAppointment: { findUnique: jest.fn().mockResolvedValue(row) },
      vetAppointmentFundMovement: { create: fundCreate }
    };
    const service = new VetAppointmentService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { unblockSlot } as never,
      {} as never,
      {} as never,
      {} as never,
      { creditVetRefund } as never,
      {} as never
    );
    return { service, creditVetRefund, unblockSlot };
  }

  const row = {
    id: "appt-1",
    producerUserId: "producer-1",
    blockedAmount: 25000,
    servicePrice: 25000,
    currency: "XOF",
    calendarBlocked: false
  };

  it("rembourse le montant bloqué par défaut", async () => {
    const { service, creditVetRefund } = build(row);
    await expect(service.adminManualRefund("appt-1")).resolves.toEqual({
      ok: true,
      refundAmount: 25000
    });
    expect(creditVetRefund).toHaveBeenCalledWith(
      "producer-1",
      25000,
      "XOF",
      "appt-1",
      "Remboursement manuel admin",
      "vet-refund:appt-1:admin-manual"
    );
  });

  it("accepte un remboursement partiel", async () => {
    const { service } = build(row);
    await expect(service.adminManualRefund("appt-1", 10000)).resolves.toEqual({
      ok: true,
      refundAmount: 10000
    });
  });

  it("refuse un montant supérieur au montant payé", async () => {
    const { service, creditVetRefund } = build(row);
    await expect(
      service.adminManualRefund("appt-1", 99_999_999)
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(creditVetRefund).not.toHaveBeenCalled();
  });

  it("refuse un montant négatif", async () => {
    const { service, creditVetRefund } = build(row);
    await expect(service.adminManualRefund("appt-1", -50)).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(creditVetRefund).not.toHaveBeenCalled();
  });
});
