import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientMessage,
  GallerySnapshot,
  GameEvent,
  ReactionId,
  RoomMode,
  RoomSnapshot,
  ServerMessage,
  ServerTelemetry,
} from "../../shared/types.ts";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "offline";

export type ConnectIntent =
  | { mode: "attract" }
  | { mode: "solo"; name: string }
  | { mode: "host"; name: string }
  | { mode: "join"; code: string; name: string };

export interface EventEnvelope {
  id: number;
  event: GameEvent;
  receivedAt: number;
}

export interface UseTipsySocketReturn {
  status: ConnectionStatus;
  rttMs: number | null;
  tickSeq: number;
  lastCloseCode: number | null;
  reconnectedFrom1012: boolean;
  playerId: string | null;
  sessionToken: string;
  roomCode: string | null;
  mode: RoomMode;
  isHost: boolean;
  room: RoomSnapshot | null;
  telemetry: ServerTelemetry | null;
  gallery: GallerySnapshot[];
  lastEvent: EventEnvelope | null;
  lastMatchSnapshot: GallerySnapshot | null;
  connectionNotice: string | null;
  clearConnectionNotice: () => void;
  connectMode: (intent: ConnectIntent) => void;
  sendCursor: (x: number, y: number, selectedSlot: number | null) => void;
  placeOrnament: (slotIndex: number, hookId: string) => void;
  sendReaction: (reaction: ReactionId) => void;
  startMatch: () => void;
  playAgain: () => void;
  setPlayerName: (name: string) => void;
}

const SESSION_TOKEN_KEY = "tipsy_pine_session_token";
const TAB_NAME_PREFIX = "tipsy_pine:";

function generateSessionToken(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tp_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
}

function getOrCreateSessionToken(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    const hasOpener = Boolean(window.opener && window.opener !== window);
    const navEntry =
      typeof performance !== "undefined" &&
      typeof performance.getEntriesByType === "function"
        ? (performance.getEntriesByType("navigation")[0] as
            | PerformanceNavigationTiming
            | undefined)
        : undefined;
    const isReload = navEntry?.type === "reload";
    const matchesTabName = Boolean(
      existing && window.name === `${TAB_NAME_PREFIX}${existing}`
    );

    // Keep session token on same-tab reload, but never inherit a cloned token in a new tab (window.open / Duplicate)
    if (
      existing &&
      existing.length >= 6 &&
      (matchesTabName || (!hasOpener && isReload))
    ) {
      if (!window.name || window.name.startsWith(TAB_NAME_PREFIX)) {
        window.name = `${TAB_NAME_PREFIX}${existing}`;
      }
      return existing;
    }

    const generated = generateSessionToken();
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, generated);
    if (!window.name || window.name.startsWith(TAB_NAME_PREFIX)) {
      window.name = `${TAB_NAME_PREFIX}${generated}`;
    }
    return generated;
  } catch {
    return `tp_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function buildWsUrl(intent: ConnectIntent, sessionToken: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  const params = new URLSearchParams();
  params.set("mode", intent.mode);
  params.set("token", sessionToken);
  if (intent.mode === "solo" || intent.mode === "host") {
    params.set("name", intent.name.trim() || "Player");
  } else if (intent.mode === "join") {
    params.set("code", intent.code.trim().toUpperCase());
    params.set("name", intent.name.trim() || "Guest");
  }
  return `${protocol}//${host}/api/ws?${params.toString()}`;
}

function closeSocketSafely(ws: WebSocket | null, reason: string): void {
  if (!ws) return;
  ws.onopen = null;
  ws.onmessage = null;
  ws.onclose = null;
  ws.onerror = null;
  try {
    if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) {
      ws.close(1000, reason);
    }
  } catch {
    // ignore
  }
}

export function useTipsySocket(initialPlayerName: string): UseTipsySocketReturn {
  const [sessionToken, setSessionToken] = useState<string>(() =>
    getOrCreateSessionToken()
  );
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [tickSeq, setTickSeq] = useState<number>(0);
  const [lastCloseCode, setLastCloseCode] = useState<number | null>(null);
  const [reconnectedFrom1012, setReconnectedFrom1012] = useState(false);

  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [mode, setMode] = useState<RoomMode>("attract");
  const [isHost, setIsHost] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [telemetry, setTelemetry] = useState<ServerTelemetry | null>(null);
  const [gallery, setGallery] = useState<GallerySnapshot[]>([]);
  const [lastEvent, setLastEvent] = useState<EventEnvelope | null>(null);
  const [lastMatchSnapshot, setLastMatchSnapshot] =
    useState<GallerySnapshot | null>(null);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const intentRef = useRef<ConnectIntent>({ mode: "attract" });
  const activeRoomCodeRef = useRef<string | null>(null);
  const sessionTokenRef = useRef<string>(sessionToken);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const pending1012Ref = useRef<boolean>(false);
  const lastCursorSentRef = useRef<number>(0);
  const eventCounterRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const playerNameRef = useRef<string>(initialPlayerName);

  useEffect(() => {
    sessionTokenRef.current = sessionToken;
  }, [sessionToken]);

  useEffect(() => {
    playerNameRef.current = initialPlayerName;
  }, [initialPlayerName]);

  const sendJson = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore transient send errors; onclose triggers recovery
      }
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
  }, []);

  const openSocket = useCallback(
    (intent: ConnectIntent, isReconnect = false) => {
      clearTimers();

      // Detach listeners and close existing socket so old close events never race
      if (wsRef.current) {
        closeSocketSafely(wsRef.current, isReconnect ? "Reconnecting" : "Switching room");
        wsRef.current = null;
      }

      intentRef.current = intent;
      if (!isReconnect) {
        reconnectAttemptsRef.current = 0;
        pending1012Ref.current = false;
        setReconnectedFrom1012(false);
        setLastCloseCode(null);
        if (intent.mode !== "attract") {
          setConnectionNotice(null);
        }
        setRttMs(null);
        setLastMatchSnapshot(null);
        setStatus("connecting");
        setPlayerId(null);
        setIsHost(false);
        setRoom(null);

        if (intent.mode === "attract") {
          activeRoomCodeRef.current = "ATTRACT";
          setMode("attract");
          setRoomCode("ATTRACT");
        } else if (intent.mode === "join") {
          const normalized = intent.code.trim().toUpperCase();
          activeRoomCodeRef.current = normalized;
          setMode("party");
          setRoomCode(normalized);
        } else {
          activeRoomCodeRef.current = null;
          setMode(intent.mode === "solo" ? "solo" : "party");
          setRoomCode(null);
        }
      } else {
        setStatus("reconnecting");
      }

      const scheduleReconnect = (code: number) => {
        if (!mountedRef.current) return;
        setLastCloseCode(code);
        setStatus("reconnecting");

        const isGraceful1012 = code === 1012;
        if (isGraceful1012) {
          pending1012Ref.current = true;
        }
        if (code === 1013) {
          setConnectionNotice(
            "Server is at capacity (60 active rooms). Retrying in 5s…"
          );
        }
        const attempt = reconnectAttemptsRef.current;
        reconnectAttemptsRef.current += 1;
        const delayMs =
          code === 1013
            ? 5000
            : isGraceful1012 && attempt === 0
              ? 0
              : Math.min(5000, 1000 * Math.pow(2, Math.min(2, attempt)));

        const currentIntent = intentRef.current;
        const savedCode = activeRoomCodeRef.current;
        const nextIntent: ConnectIntent =
          currentIntent.mode !== "attract" && savedCode && savedCode !== "ATTRACT"
            ? {
                mode: "join",
                code: savedCode,
                name: playerNameRef.current.trim() || "Player",
              }
            : currentIntent;

        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          if (mountedRef.current) {
            openSocket(nextIntent, true);
          }
        }, delayMs);
      };

      const url = buildWsUrl(intent, sessionTokenRef.current);
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect(1006);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        reconnectAttemptsRef.current = 0;
        if (pending1012Ref.current) {
          pending1012Ref.current = false;
          setReconnectedFrom1012(true);
        }
        setStatus("connected");

        // Send immediate ping for instant RTT readout, then every 2s
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "ping",
                clientTs: Date.now(),
              } satisfies ClientMessage)
            );
          }
        } catch {
          // ignore
        }

        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
        }
        pingIntervalRef.current = window.setInterval(() => {
          if (wsRef.current !== ws) return;
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(
                JSON.stringify({
                  type: "ping",
                  clientTs: Date.now(),
                } satisfies ClientMessage)
              );
            } catch {
              // ignore
            }
          }
        }, 2000);
      };

      ws.onmessage = (ev: MessageEvent) => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === "error") {
          setConnectionNotice(msg.message);
          return;
        }

        if (msg.type === "welcome") {
          if (msg.mode !== "attract") {
            setConnectionNotice(null);
          }
          setPlayerId(msg.playerId);
          setRoomCode(msg.roomCode);
          activeRoomCodeRef.current = msg.roomCode;
          setMode(msg.mode);
          setIsHost(msg.isHost);
          if (msg.sessionToken && msg.sessionToken !== sessionTokenRef.current) {
            sessionTokenRef.current = msg.sessionToken;
            setSessionToken(msg.sessionToken);
            try {
              window.sessionStorage.setItem(SESSION_TOKEN_KEY, msg.sessionToken);
              if (!window.name || window.name.startsWith(TAB_NAME_PREFIX)) {
                window.name = `${TAB_NAME_PREFIX}${msg.sessionToken}`;
              }
            } catch {
              // ignore
            }
          }
        } else if (msg.type === "state") {
          setTickSeq(msg.tickSeq);
          setRoom(msg.room);
          setTelemetry(msg.telemetry);
          setMode(msg.room.mode);
          if (msg.room.code) {
            activeRoomCodeRef.current = msg.room.code;
            setRoomCode(msg.room.code);
          }
          if (msg.room.phase !== "ended") {
            // Reset match snapshot if we transitioned back to playing/lobby
            setLastMatchSnapshot((prev) => (prev ? null : prev));
          }
        } else if (msg.type === "pong") {
          const latency = Math.max(1, Math.round(Date.now() - msg.clientTs));
          setRttMs(latency);
        } else if (msg.type === "gallery_update") {
          setGallery(msg.items);
        } else if (msg.type === "event") {
          eventCounterRef.current += 1;
          setLastEvent({
            id: eventCounterRef.current,
            event: msg.event,
            receivedAt: Date.now(),
          });
          if (msg.event.kind === "match_end") {
            setLastMatchSnapshot(msg.event.snapshot);
          }
        }
      };

      ws.onclose = (ev: CloseEvent) => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        wsRef.current = null;
        if (ev.code === 4004) {
          setLastCloseCode(4004);
          setConnectionNotice(
            (prev) =>
              prev ??
              "Room not found. Check the 5-character code or host a new party."
          );
          openSocket({ mode: "attract" }, false);
          return;
        }
        scheduleReconnect(ev.code);
      };

      ws.onerror = () => {
        // onclose handles reconnect cleanly
      };
    },
    [clearTimers]
  );

  // Initial mount: fetch /api/gallery and check URL ?join=CODE
  useEffect(() => {
    mountedRef.current = true;
    const abortController = new AbortController();

    void fetch("/api/gallery", { signal: abortController.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: GallerySnapshot[] } | null) => {
        if (mountedRef.current && data?.items) {
          setGallery(data.items);
        }
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get("join")?.trim().toUpperCase();
    if (joinCode && joinCode.length >= 2) {
      openSocket({
        mode: "join",
        code: joinCode,
        name: playerNameRef.current.trim() || "Guest",
      });
    } else {
      openSocket({ mode: "attract" });
    }

    return () => {
      mountedRef.current = false;
      abortController.abort();
      clearTimers();
      closeSocketSafely(wsRef.current, "Component unmount");
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectMode = useCallback(
    (intent: ConnectIntent) => {
      // Clear ?join= query param when returning to attract or starting fresh
      if (intent.mode !== "join" && window.location.search.includes("join=")) {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has("join")) {
            url.searchParams.delete("join");
            const nextSearch = url.searchParams.toString();
            window.history.replaceState(
              {},
              "",
              `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash}`
            );
          }
        } catch {
          window.history.replaceState({}, "", window.location.pathname);
        }
      }
      openSocket(intent, false);
    },
    [openSocket]
  );

  const sendCursor = useCallback(
    (x: number, y: number, selectedSlot: number | null) => {
      const now = performance.now();
      if (now - lastCursorSentRef.current < 50) return; // ~20Hz throttle
      lastCursorSentRef.current = now;
      sendJson({
        type: "cursor",
        x: Math.round(x * 1000) / 1000,
        y: Math.round(y * 1000) / 1000,
        selectedSlot,
      });
    },
    [sendJson]
  );

  const placeOrnament = useCallback(
    (slotIndex: number, hookId: string) => {
      sendJson({ type: "place_ornament", slotIndex, hookId });
    },
    [sendJson]
  );

  const sendReaction = useCallback(
    (reaction: ReactionId) => {
      sendJson({ type: "react", reaction });
    },
    [sendJson]
  );

  const startMatch = useCallback(() => {
    sendJson({ type: "start_match" });
  }, [sendJson]);

  const playAgain = useCallback(() => {
    setLastMatchSnapshot(null);
    sendJson({ type: "play_again" });
  }, [sendJson]);

  const setPlayerName = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      playerNameRef.current = trimmed;
      sendJson({ type: "set_name", name: trimmed });
    },
    [sendJson]
  );

  const clearConnectionNotice = useCallback(() => {
    setConnectionNotice(null);
  }, []);

  return {
    status,
    rttMs,
    tickSeq,
    lastCloseCode,
    reconnectedFrom1012,
    playerId,
    sessionToken,
    roomCode,
    mode,
    isHost,
    room,
    telemetry,
    gallery,
    lastEvent,
    lastMatchSnapshot,
    connectionNotice,
    clearConnectionNotice,
    connectMode,
    sendCursor,
    placeOrnament,
    sendReaction,
    startMatch,
    playAgain,
    setPlayerName,
  };
}
