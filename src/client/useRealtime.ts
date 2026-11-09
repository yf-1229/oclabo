import { useEffect, useRef } from "react";

/** Reconnect forever and call onChange so the page refetches from D1. */
export function useRealtime(onChange: () => void, enabled = true) {
  const handler = useRef(onChange);
  handler.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function connect() {
      const scheme = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${scheme}://${window.location.host}/api/ws`);
      socket.onmessage = (event) => {
        // 共同編集プロトコルのメッセージでは再取得しない。
        try {
          const parsed = JSON.parse(String(event.data)) as { t?: string };
          if (parsed.t && parsed.t !== "mutation") return;
        } catch {
          // fall through
        }
        handler.current();
      };
      socket.onclose = () => {
        if (!stopped) timer = setTimeout(connect, 1500);
      };
    }

    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, [enabled]);
}
