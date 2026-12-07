import {
  getWebSockets,
  onHealthCheck,
  onShutdown,
  onStart,
  upgradeWebSocket,
  type Config,
  type Context,
} from "@netlify/server";
import { MAX_ROOMS } from "../../shared/constants.ts";
import { serverCore } from "./rooms.ts";

export function isAllowedWsOrigin(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Non-browser CLI / health probes
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.origin === url.origin) return true;
    const reqHost = req.headers.get("host")?.toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) return true;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "[::1]" ||
      host === "::1" ||
      host.endsWith(".netlify.app")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const config: Config = {
  path: ["/api/*"],
  // Keep room state (Map<string, RoomState>) and Live Forest Gallery consistent
  // on a single active instance across all Netlify plans while scaling to 0 when idle.
  scale: {
    max: 1,
  },
};

onStart(() => {
  serverCore.ensureStarted();
});

onHealthCheck(
  () => {
    const metrics = serverCore.getHealthMetrics();
    return {
      utilization: {
        game_rooms: Math.min(1, metrics.activeRooms / MAX_ROOMS),
      },
      namedMetrics: {
        active_rooms: metrics.activeRooms,
        active_sockets: Math.max(
          metrics.activeSockets,
          getWebSockets().length
        ),
        tick_hz: metrics.tickHz,
      },
    };
  },
  { interval: 5000 }
);

onShutdown(async ({ drained }) => {
  serverCore.stop();
  for (const ws of getWebSockets()) {
    try {
      if (ws.readyState === 0 || ws.readyState === 1) {
        ws.close(1012, "Server restarting");
      }
    } catch {
      // Ignore already-closed sockets
    }
  }
  await drained;
});

export default async function handler(
  req: Request,
  context: Context
): Promise<Response> {
  void context;
  serverCore.ensureStarted();

  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request URL" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const pathname = url.pathname.replace(/\/+$/, "");

  if (pathname === "/api/ws") {
    const upgradeHeader = req.headers.get("upgrade")?.toLowerCase();
    if (req.method !== "GET" || upgradeHeader !== "websocket") {
      return new Response(
        JSON.stringify({ error: "WebSocket upgrade required" }),
        {
          status: 426,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            Upgrade: "websocket",
          },
        }
      );
    }

    if (!isAllowedWsOrigin(req, url)) {
      return new Response(JSON.stringify({ error: "Forbidden origin" }), {
        status: 403,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const clientIp =
      (context as { ip?: string } | undefined)?.ip ??
      req.headers.get("x-nf-client-connection-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";

    try {
      const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });

      socket.onopen = () => {
        try {
          serverCore.handleSocketConnect(socket, url, clientIp);
        } catch {
          try {
            socket.close(1011, "Connection initialization failed");
          } catch {
            // Ignore already-closed socket
          }
        }
      };

      socket.onmessage = (event: MessageEvent) => {
        try {
          if (typeof event.data !== "string") return;
          serverCore.handleSocketMessage(socket, event.data);
        } catch {
          // Ignore malformed frame errors
        }
      };

      socket.onclose = () => {
        serverCore.handleSocketClose(socket);
      };

      socket.onerror = () => {
        serverCore.handleSocketClose(socket);
      };

      return response;
    } catch {
      return new Response(
        JSON.stringify({ error: "WebSocket upgrade failed" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }
      );
    }
  }

  return serverCore.handleHttpRequest(req);
}
