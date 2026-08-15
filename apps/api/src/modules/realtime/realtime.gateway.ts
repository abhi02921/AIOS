import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { RunEventEnvelope } from '@aios/shared';
import {
  mapRuntimeEventToWs,
  type WsRunEventEnvelope,
} from './ws-event.mapper.js';
import { resolveCorsOrigins } from '../../config/cors-origins.js';

@WebSocketGateway({
  namespace: '/runs',
  cors: { origin: resolveCorsOrigins(process.env.CORS_ORIGIN) },
})
export class RealtimeGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { runId: string },
  ): { ok: true; runId: string } {
    const room = this.roomForRun(body.runId);
    void client.join(room);
    return { ok: true, runId: body.runId };
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { runId: string },
  ): { ok: true; runId: string } {
    void client.leave(this.roomForRun(body.runId));
    return { ok: true, runId: body.runId };
  }

  emitFromRuntime(envelope: RunEventEnvelope): void {
    const wsEvent = mapRuntimeEventToWs(envelope);
    this.emitToRun(envelope.runId, wsEvent);
  }

  emitToRun(runId: string, event: WsRunEventEnvelope): void {
    this.server.to(this.roomForRun(runId)).emit('event', event);
  }

  private roomForRun(runId: string): string {
    return `run:${runId}`;
  }
}
