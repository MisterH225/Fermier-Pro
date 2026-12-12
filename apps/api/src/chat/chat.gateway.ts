import { Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { accountBlockReason } from "../auth/account-status.util";
import { AuthService } from "../auth/auth.service";
import { websocketCorsOptions } from "../common/ws-cors.util";
import { FeatureFlagService } from "../config-client/feature-flags.service";
import { ChatService } from "./chat.service";
import { WsJoinRoomDto } from "./dto/ws-join-room.dto";
import { WsSendMessageDto } from "./dto/ws-send-message.dto";

@WebSocketGateway({
  namespace: "/chat",
  cors: websocketCorsOptions()
})
export class ChatGateway implements OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly auth: AuthService,
    private readonly chat: ChatService,
    private readonly featureFlags: FeatureFlagService
  ) {}

  broadcastNewMessage(roomId: string, message: unknown) {
    this.server?.to(this.roomChannel(roomId)).emit("newMessage", message);
  }

  async handleConnection(client: Socket) {
    if (!(await this.featureFlags.isEnabled("chat"))) {
      this.logger.debug("WS /chat : module désactivé (FEATURE_CHAT)");
      client.disconnect(true);
      return;
    }
    const token = this.extractToken(client);
    if (!token) {
      client.disconnect(true);
      return;
    }
    try {
      const user = await this.auth.userFromAccessToken(token);
      const blocked = accountBlockReason(user);
      if (blocked) {
        this.logger.debug(`WS chat refus: compte ${blocked} (${user.id})`);
        client.disconnect(true);
        return;
      }
      client.data.userId = user.id;
    } catch (err) {
      this.logger.debug(`WS chat refus: ${(err as Error).message}`);
      client.disconnect(true);
    }
  }

  /**
   * Revérifie le statut du compte à chaque action : un compte banni ou
   * suspendu après la connexion est déconnecté (comme SupabaseJwtGuard en HTTP).
   */
  private async rejectIfAccountBlocked(
    client: Socket,
    userId: string
  ): Promise<boolean> {
    const blocked = await this.auth.getAccountBlockReason(userId);
    if (!blocked) {
      return false;
    }
    this.logger.debug(`WS chat coupé: compte ${blocked} (${userId})`);
    client.data.userId = undefined;
    client.disconnect(true);
    return true;
  }

  private extractToken(client: Socket): string | null {
    const a = client.handshake.auth;
    if (a && typeof a === "object" && typeof a.token === "string") {
      return a.token.trim();
    }
    const h = client.handshake.headers.authorization;
    if (typeof h === "string" && h.startsWith("Bearer ")) {
      return h.slice("Bearer ".length).trim();
    }
    return null;
  }

  private roomChannel(roomId: string) {
    return `room:${roomId}`;
  }

  @SubscribeMessage("joinRoom")
  async joinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: WsJoinRoomDto
  ) {
    if (!(await this.featureFlags.isEnabled("chat"))) {
      return { ok: false, error: "module_disabled" };
    }
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      return { ok: false, error: "unauthorized" };
    }
    if (await this.rejectIfAccountBlocked(client, userId)) {
      return { ok: false, error: "account_blocked" };
    }
    await this.chat.assertRoomMember(userId, body.roomId);
    await client.join(this.roomChannel(body.roomId));
    return { ok: true, roomId: body.roomId };
  }

  @SubscribeMessage("leaveRoom")
  async leaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: WsJoinRoomDto
  ) {
    await client.leave(this.roomChannel(body.roomId));
    return { ok: true };
  }

  @SubscribeMessage("sendMessage")
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: WsSendMessageDto
  ) {
    if (!(await this.featureFlags.isEnabled("chat"))) {
      return { ok: false, error: "module_disabled" };
    }
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      return { ok: false, error: "unauthorized" };
    }
    if (await this.rejectIfAccountBlocked(client, userId)) {
      return { ok: false, error: "account_blocked" };
    }
    const msg = await this.chat.createMessage(userId, body.roomId, body.body);
    this.chat.notifyPeersOfNewMessage(userId, body.roomId, msg.body);
    this.server.to(this.roomChannel(body.roomId)).emit("newMessage", msg);
    return msg;
  }
}
