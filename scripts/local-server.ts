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

const wss = new WebSocketServer({ noServer: true });
const activeAdapters = new Set<WsAdapter>();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = `http://${req.headers.host ?? `${HOST}:${PORT}`}${req.url ?? "/"}`;
    const webReq = new Request(reqUrl, {
      method: req.method ?? "GET",
      headers: req.headers as HeadersInit,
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

  wss.handleUpgrade(req, socket, head, (ws) => {
    const adapter = new WsAdapter(ws);
    activeAdapters.add(adapter);
    serverCore.handleSocketConnect(adapter, reqUrl);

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
