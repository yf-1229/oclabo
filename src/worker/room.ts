import type { Bindings } from "./types";

type RealtimeEvent = {
  entity: string;
  id: string;
  action: string;
};

/**
 * Single team room: serialises broadcast delivery only. D1 stays the source of truth,
 * so reconnecting clients simply refetch everything.
 */
export class TeamRoom {
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Bindings,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/broadcast" && request.method === "POST") {
      const event = (await request.json().catch(() => null)) as RealtimeEvent | null;
      if (!event || typeof event.entity !== "string") {
        return Response.json({ error: "invalid_event" }, { status: 400 });
      }
      const message = JSON.stringify(event);
      for (const socket of this.state.getWebSockets()) {
        try {
          socket.send(message);
        } catch {
          socket.close(1011, "send_failed");
        }
      }
      return Response.json({ ok: true, clients: this.state.getWebSockets().length });
    }

    if (request.headers.get("upgrade") !== "websocket") {
      return Response.json({ error: "upgrade_required" }, { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(_socket: WebSocket, _message: string | ArrayBuffer) {
    // Clients only listen; ignore inbound frames.
  }

  webSocketClose(socket: WebSocket, code: number, reason: string) {
    socket.close(code, reason);
  }

  webSocketError(socket: WebSocket) {
    socket.close(1011, "socket_error");
  }
}
