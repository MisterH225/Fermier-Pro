import { AccountStatus } from "@prisma/client";
import { accountBlockReason } from "./account-status.util";

describe("accountBlockReason", () => {
  const now = new Date("2026-12-11T12:00:00Z");

  it("actif → null", () => {
    expect(
      accountBlockReason({ accountStatus: AccountStatus.active, suspendedUntil: null }, now)
    ).toBeNull();
  });

  it("banni → banned", () => {
    expect(
      accountBlockReason({ accountStatus: AccountStatus.banned, suspendedUntil: null }, now)
    ).toBe("banned");
  });

  it("suspension en cours → suspended", () => {
    expect(
      accountBlockReason(
        {
          accountStatus: AccountStatus.suspended,
          suspendedUntil: new Date("2026-12-12T00:00:00Z")
        },
        now
      )
    ).toBe("suspended");
  });

  it("suspension expirée ou sans date → null (même règle que SupabaseJwtGuard)", () => {
    expect(
      accountBlockReason(
        {
          accountStatus: AccountStatus.suspended,
          suspendedUntil: new Date("2026-12-10T00:00:00Z")
        },
        now
      )
    ).toBeNull();
    expect(
      accountBlockReason(
        { accountStatus: AccountStatus.suspended, suspendedUntil: null },
        now
      )
    ).toBeNull();
  });
});
