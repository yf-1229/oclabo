import type { Bindings } from "./types";

export type RealtimeEvent = {
  entity: string;
  id: string;
  action: "create" | "update" | "delete" | "rollback";
};

/** Fan out a mutation to connected clients. A missing DO must not fail the write. */
export async function broadcast(env: Bindings, event: RealtimeEvent) {
  if (!env.TEAM_ROOM) return;
  try {
    const room = env.TEAM_ROOM.get(env.TEAM_ROOM.idFromName("team"));
    await room.fetch("https://team-room/broadcast", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "broadcast_failed", message: String(error) }));
  }
}
