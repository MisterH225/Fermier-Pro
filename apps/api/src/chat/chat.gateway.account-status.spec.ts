jest.mock("../auth/supabase-jwt.verifier", () => ({
  verifySupabaseAccessToken: jest.fn()
}));

import { AccountStatus } from "@prisma/client";
import { ChatGateway } from "./chat.gateway";

/** Finding 10 (audit 2026-07-20) : comptes bannis / suspendus sur WS /chat. */
describe("ChatGateway — statut du compte", () => {
  const auth = {
    userFromAccessToken: jest.fn(),
    getAccountBlockReason: jest.fn()
  };
  const chat = {
    assertRoomMember: jest.fn(),
    createMessage: jest.fn(),
    notifyPeersOfNewMessage: jest.fn()
  };
  const featureFlags = { isEnabled: jest.fn() };
  const emit = jest.fn();
  let gateway: ChatGateway;

  function socket(userId?: string) {
    return {
      data: { userId } as { userId?: string },
      handshake: { auth: { token: "tok" }, headers: {} },
      disconnect: jest.fn(),
      join: jest.fn(),
      leave: jest.fn()
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    featureFlags.isEnabled.mockResolvedValue(true);
    auth.getAccountBlockReason.mockResolvedValue(null);
    gateway = new ChatGateway(auth as never, chat as never, featureFlags as never);
    gateway.server = { to: jest.fn(() => ({ emit })) } as never;
  });

  it("refuse la connexion d'un compte banni", async () => {
    auth.userFromAccessToken.mockResolvedValue({
      id: "u1",
      accountStatus: AccountStatus.banned,
      suspendedUntil: null
    });
    const s = socket();
    await gateway.handleConnection(s as never);
    expect(s.disconnect).toHaveBeenCalledWith(true);
    expect(s.data.userId).toBeUndefined();
  });

  it("accepte la connexion d'un compte actif", async () => {
    auth.userFromAccessToken.mockResolvedValue({
      id: "u1",
      accountStatus: AccountStatus.active,
      suspendedUntil: null
    });
    const s = socket();
    await gateway.handleConnection(s as never);
    expect(s.disconnect).not.toHaveBeenCalled();
    expect(s.data.userId).toBe("u1");
  });

  it("sendMessage : compte banni après connexion → déconnecté, aucun message créé", async () => {
    auth.getAccountBlockReason.mockResolvedValue("banned");
    const s = socket("u1");
    const res = await gateway.sendMessage(s as never, { roomId: "r1", body: "hi" });
    expect(res).toEqual({ ok: false, error: "account_blocked" });
    expect(s.disconnect).toHaveBeenCalledWith(true);
    expect(chat.createMessage).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it("joinRoom : compte suspendu après connexion → refusé", async () => {
    auth.getAccountBlockReason.mockResolvedValue("suspended");
    const s = socket("u1");
    const res = await gateway.joinRoom(s as never, { roomId: "r1" });
    expect(res).toEqual({ ok: false, error: "account_blocked" });
    expect(s.join).not.toHaveBeenCalled();
    expect(s.disconnect).toHaveBeenCalledWith(true);
  });

  it("sendMessage : compte actif → message créé et diffusé", async () => {
    chat.createMessage.mockResolvedValue({ id: "m1", body: "hi" });
    const s = socket("u1");
    const res = await gateway.sendMessage(s as never, { roomId: "r1", body: "hi" });
    expect(res).toEqual({ id: "m1", body: "hi" });
    expect(auth.getAccountBlockReason).toHaveBeenCalledWith("u1");
    expect(emit).toHaveBeenCalledWith("newMessage", { id: "m1", body: "hi" });
  });
});
