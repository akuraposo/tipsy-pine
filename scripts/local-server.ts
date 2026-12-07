import http from "node:http";
import { WebSocketServer, type WebSocket as WsSocket } from "ws";
import { serverCore, type SocketLike } from "../netlify/server/rooms.ts";

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 8889);

class WsAdapter implements SocketLike {
  private ws: WsSocket;
  constructor(ws: WsSocket) {
    this.ws = ws;
  }
  get readyState(): number {
    return this.ws.readyState;
  }
  send(data: string): void {
    this.ws.send(data);
  }
  close(code?: number, reason?: string): void {
    this.ws.close(code, reason);
  }
}

serverCore.ensureStarted();

const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
const activeAdapters = new Set<WsAdapter>();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = `http://${req.headers.host ?? `${HOST}:${PORT}`}${req.url ?? "/"}`;
    const parsed = new URL(reqUrl);
    if (parsed.pathname.replace(/\/+$/, "") === "/api/ws") {
      res.statusCode = 426;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Upgrade", "websocket");
      res.end(JSON.stringify({ error: "WebSocket upgrade required" }));
      return;
    }
    const normalizedHeaders = new Headers();
    for (const [key, val] of Object.entries(req.headers)) {
      if (Array.isArray(val)) {
        for (const item of val) normalizedHeaders.append(key, item);
      } else if (typeof val === "string") {
        normalizedHeaders.set(key, val);
      }
    }
    const webReq = new Request(reqUrl, {
      method: req.method ?? "GET",
      headers: normalizedHeaders,
    });
    const webRes = serverCore.handleHttpRequest(webReq);

    res.statusCode = webRes.status;
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const body = await webRes.arrayBuffer();
    res.end(Buffer.from(body));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.on("upgrade", (req, socket, head) => {
  let reqUrl: URL;
  try {
    reqUrl = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? `${HOST}:${PORT}`}`
    );
  } catch {
    socket.destroy();
    return;
  }

  if (
    req.method !== "GET" ||
    reqUrl.pathname.replace(/\/+$/, "") !== "/api/ws" ||
    req.headers.upgrade?.toLowerCase() !== "websocket"
  ) {
    socket.destroy();
    return;
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader === "string" && originHeader.length > 0) {
    let originAllowed = false;
    try {
      const parsedOrigin = new URL(originHeader);
      const reqHost = req.headers.host?.toLowerCase();
      const host = parsedOrigin.hostname.toLowerCase();
      originAllowed =
        (parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "https:") &&
        (parsedOrigin.origin === reqUrl.origin ||
          (Boolean(reqHost) && parsedOrigin.host.toLowerCase() === reqHost) ||
          host === "localhost" ||
          host === "127.0.0.1" ||
          host === "[::1]" ||
          host === "::1" ||
          host.endsWith(".netlify.app"));
    } catch {
      originAllowed = false;
    }
    if (!originAllowed) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
  }

  const clientIp = req.socket.remoteAddress ?? "127.0.0.1";

  wss.handleUpgrade(req, socket, head, (ws) => {
    const adapter = new WsAdapter(ws);
    activeAdapters.add(adapter);
    try {
      serverCore.handleSocketConnect(adapter, reqUrl, clientIp);
    } catch {
      try {
        adapter.close(1011, "Connection initialization failed");
      } catch {
        // Ignore
      }
      activeAdapters.delete(adapter);
      return;
    }

    ws.on("message", (data, isBinary) => {
      const text = isBinary ? "" : data.toString();
      if (text) {
        serverCore.handleSocketMessage(adapter, text);
      }
    });

    ws.on("close", () => {
      activeAdapters.delete(adapter);
      serverCore.handleSocketClose(adapter);
    });

    ws.on("error", () => {
      activeAdapters.delete(adapter);
      serverCore.handleSocketClose(adapter);
    });
  });
});

function shutdown(): void {
  serverCore.stop();
  for (const adapter of activeAdapters) {
    try {
      adapter.close(1012, "Server restarting");
    } catch {
      // Ignore
    }
  }
  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(PORT, HOST, () => {
  console.log(
    `[tipsy-pine] local server listening on http://${HOST}:${PORT} (30Hz loop active)`
  );
});
