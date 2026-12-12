import { AuthorityReferralTrigger } from "./authority-referral.trigger";

function setup(opts: {
  existing?: boolean;
  disease?: {
    suspectedDiseaseCode: string | null;
    confirmationStatus: string;
    confirmedDiseaseCode: string | null;
  } | null;
  departmentCode?: string | null;
  consent?: boolean;
  institutions?: { userId: string; departmentCodes: string[] }[];
  createFails?: boolean;
}) {
  const prisma = {
    authorityCaseReferral: {
      findUnique: jest.fn().mockResolvedValue(opts.existing ? { id: "x" } : null),
      create: opts.createFails
        ? jest.fn().mockRejectedValue(new Error("unique"))
        : jest.fn().mockResolvedValue({ id: "ref-1" })
    },
    farmHealthRecord: {
      findUnique: jest.fn().mockResolvedValue({
        id: "rec-1",
        farmId: "farm-1",
        disease:
          opts.disease === undefined
            ? {
                suspectedDiseaseCode: "african_swine_fever",
                confirmationStatus: "suspected",
                confirmedDiseaseCode: null
              }
            : opts.disease,
        farm: {
          departmentCode:
            opts.departmentCode === undefined ? "CI-AB" : opts.departmentCode,
          authorityShareConsentAt: opts.consent ? new Date() : null,
          department: { name: "Abidjan" }
        }
      })
    },
    institutionConsoleUser: {
      findMany: jest.fn().mockResolvedValue(
        opts.institutions ?? [
          { userId: "dd-abidjan", departmentCodes: ["CI-AB"] },
          { userId: "dd-bouake", departmentCodes: ["CI-BK"] },
          { userId: "national", departmentCodes: [] }
        ]
      )
    }
  };
  const notifications = { notify: jest.fn().mockResolvedValue(undefined) };
  const trigger = new AuthorityReferralTrigger(
    prisma as never,
    notifications as never
  );
  return { prisma, notifications, trigger };
}

describe("AuthorityReferralTrigger", () => {
  it("crée un signalement et prévient la direction du département et le niveau national", async () => {
    const { prisma, notifications, trigger } = setup({});
    await trigger.onCaseChanged("rec-1");
    expect(prisma.authorityCaseReferral.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          healthRecordId: "rec-1",
          departmentCode: "CI-AB",
          diseaseCode: "african_swine_fever",
          nominative: false,
          recipientsCount: 2
        })
      })
    );
    const users = notifications.notify.mock.calls.map((c) => c[0]).sort();
    expect(users).toEqual(["dd-abidjan", "national"]);
  });

  it("ne met jamais le nom de la ferme dans la notification", async () => {
    const { notifications, trigger } = setup({ consent: true });
    await trigger.onCaseChanged("rec-1");
    const [, title, body, data] = notifications.notify.mock.calls[0];
    expect(title).toBe("Suspicion : Peste porcine africaine (PPA)");
    expect(body).toBe("Abidjan. Détails et suite à donner dans la console FermierPro.");
    expect(data).toEqual({ type: "authority_case_referral", referralId: "ref-1" });
  });

  it("marque le signalement nominatif quand l'éleveur a consenti", async () => {
    const { prisma, trigger } = setup({ consent: true });
    await trigger.onCaseChanged("rec-1");
    expect(prisma.authorityCaseReferral.create.mock.calls[0][0].data.nominative).toBe(true);
  });

  it("ne signale rien pour une maladie non réglementée", async () => {
    const { prisma, notifications, trigger } = setup({
      disease: {
        suspectedDiseaseCode: "swine_erysipelas",
        confirmationStatus: "suspected",
        confirmedDiseaseCode: null
      }
    });
    await trigger.onCaseChanged("rec-1");
    expect(prisma.authorityCaseReferral.create).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("ne crée pas de second signalement pour le même cas", async () => {
    const { prisma, notifications, trigger } = setup({ existing: true });
    await trigger.onCaseChanged("rec-1");
    expect(prisma.farmHealthRecord.findUnique).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("une ferme non rattachée n'est vue que par le niveau national", async () => {
    const { notifications, trigger } = setup({ departmentCode: null });
    await trigger.onCaseChanged("rec-1");
    expect(notifications.notify.mock.calls.map((c) => c[0])).toEqual(["national"]);
  });

  it("n'échoue jamais, même si la création échoue", async () => {
    const { notifications, trigger } = setup({ createFails: true });
    await expect(trigger.onCaseChanged("rec-1")).resolves.toBeUndefined();
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
