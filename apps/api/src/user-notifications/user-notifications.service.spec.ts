import { ProfileType } from "@prisma/client";
import {
  UserNotificationsService,
  userNotificationsForFarmWhere
} from "./user-notifications.service";

describe("UserNotificationsService", () => {
  const prisma = {
    userNotification: { updateMany: jest.fn() }
  };
  const push = { sendToUser: jest.fn() };
  const service = new UserNotificationsService(prisma as never, push as never);

  beforeEach(() => jest.clearAllMocks());

  it("markAllRead : seulement les non lues du profil actif", async () => {
    prisma.userNotification.updateMany.mockResolvedValue({ count: 3 });
    await expect(service.markAllRead("u1", ProfileType.producer)).resolves.toEqual({
      updated: 3
    });
    const arg = prisma.userNotification.updateMany.mock.calls[0][0];
    expect(arg.where.userId).toBe("u1");
    expect(arg.where.isRead).toBe(false);
    expect(arg.where.OR).toBeDefined();
    expect(arg.data.isRead).toBe(true);
    expect(arg.data.readAt).toBeInstanceOf(Date);
  });

  it("markAllRead sans profil : tout le compte", async () => {
    prisma.userNotification.updateMany.mockResolvedValue({ count: 0 });
    await service.markAllRead("u1", null);
    const arg = prisma.userNotification.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: "u1", isRead: false });
  });

  it("userNotificationsForFarmWhere cible data.farmId", () => {
    expect(userNotificationsForFarmWhere("f1")).toEqual({
      data: { path: ["farmId"], equals: "f1" }
    });
    expect(userNotificationsForFarmWhere("f1", "u2")).toEqual({
      userId: "u2",
      data: { path: ["farmId"], equals: "f1" }
    });
  });
});
