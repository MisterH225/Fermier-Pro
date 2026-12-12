import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AuthorityReferralService } from "./authority-referral.service";

const referral = (over: Record<string, unknown> = {}) => ({
  id: "ref-1",
  healthRecordId: "rec-1",
  farmId: "farm-1",
  departmentCode: "CI-AB",
  diseaseCode: "african_swine_fever",
  nominative: false,
  status: "open",
  createdAt: new Date(),
  acknowledgedAt: null,
  closedAt: null,
  ...over
});

function setup(opts: {
  superAdmin?: boolean;
  inst?: { isActive: boolean; receivesCaseReferrals: boolean; departmentCodes: string[] } | null;
  rows?: ReturnType<typeof referral>[];
}) {
  const rows = opts.rows ?? [referral()];
  const prisma = {
    superAdmin: {
      findUnique: jest.fn().mockResolvedValue(opts.superAdmin ? { id: "s" } : null)
    },
    institutionConsoleUser: {
      findUnique: jest.fn().mockResolvedValue(
        opts.inst === undefined
          ? { isActive: true, receivesCaseReferrals: true, departmentCodes: ["CI-AB"] }
          : opts.inst
      )
    },
    authorityCaseReferral: {
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
      update: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({ ...rows[0], ...data })
      )
    },
    farmHealthRecord: { findMany: jest.fn().mockResolvedValue([]) },
    farm: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: "farm-1",
          name: "Ferme Test",
          locationCity: "Bingerville",
          locationSector: null,
          address: null,
          latitude: null,
          longitude: null,
          owner: { fullName: "Éleveur", phone: "+2250700000000" }
        }
      ])
    },
    adminRegionRef: {
      findMany: jest.fn().mockResolvedValue([{ code: "CI-AB", name: "Abidjan" }])
    }
  };
  const confirmation = { confirmAsAuthority: jest.fn().mockResolvedValue({}) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new AuthorityReferralService(
    prisma as never,
    confirmation as never,
    audit as never
  );
  return { prisma, confirmation, audit, service };
}

describe("AuthorityReferralService", () => {
  it("refuse un compte institution qui ne reçoit pas les signalements", async () => {
    const { service } = setup({
      inst: { isActive: true, receivesCaseReferrals: false, departmentCodes: [] }
    });
    await expect(service.list("u")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("limite la liste aux départements du compte", async () => {
    const { prisma, service } = setup({});
    await service.list("u");
    expect(prisma.authorityCaseReferral.findMany.mock.calls[0][0].where).toEqual({
      departmentCode: { in: ["CI-AB"] }
    });
  });

  it("masque la ferme sans consentement de l'éleveur", async () => {
    const { service } = setup({});
    const out = await service.list("u");
    expect(out.items[0].farm).toBeNull();
    expect(out.items[0].departmentName).toBe("Abidjan");
  });

  it("montre la ferme et l'éleveur avec consentement", async () => {
    const { service } = setup({ rows: [referral({ nominative: true })] });
    const out = await service.list("u");
    expect(out.items[0].farm?.name).toBe("Ferme Test");
    expect(out.items[0].farm?.ownerPhone).toBe("+2250700000000");
  });

  it("répond introuvable pour un signalement d'un autre département", async () => {
    const { service } = setup({ rows: [referral({ departmentCode: "CI-BK" })] });
    await expect(service.acknowledge("u", "ref-1")).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it("prise en charge puis clôture avec résultat de visite, le tout tracé", async () => {
    const { audit, confirmation, service } = setup({});
    const ack = await service.acknowledge("u", "ref-1");
    expect(ack.status).toBe("acknowledged");
    await service.close("u", "ref-1", {
      decision: "ruled_out",
      note: "Visite : pas de PPA"
    });
    expect(confirmation.confirmAsAuthority).toHaveBeenCalledWith(
      "u",
      "rec-1",
      expect.objectContaining({ decision: "ruled_out" })
    );
    expect(audit.record).toHaveBeenCalledTimes(2);
  });
});
