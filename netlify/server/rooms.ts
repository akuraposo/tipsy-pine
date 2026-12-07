import { randomInt, randomUUID } from "node:crypto";
import {
  BARNABY_TRIGGER_SEC,
  BOT_PROFILES,
  DISCONNECT_BOT_BACKFILL_MS,
  DT,
  HOOK_MAP,
  IDLE_ROOM_PRUNE_MS,
  MATCH_DURATION_SEC,
  MAX_ROOMS,
  ORNAMENTS,
  PHYSICS_PARAMS,
  PICKLE_MIDNIGHT_BONUS,
  PLAYER_PALETTE,
  PORCH_DRAFT_END_SEC,
  PORCH_DRAFT_START_SEC,
  REACTION_LABELS,
  SOLSTICE_RUSH_SEC,
  SOLSTICE_SURVIVAL_BONUS,
  TICK_HZ,
  TRAY_ORNAMENT_POOL,
  TRAY_REFILL_COOLDOWN_MS,
} from "../../shared/constants.ts";
import type {
  ActiveHazard,
  ClientMessage,
  GallerySnapshot,
  GameEvent,
  HungOrnament,
  MatchOutcome,
  PlayerState,
  RoomMode,
  RoomPhase,
  RoomSnapshot,
  ServerMessage,
  ServerTelemetry,
  TrayOrnamentId,
  TraySlot,
} from "../../shared/types.ts";
import { type BotMemory, createBotMemory, stepBots } from "./bots.ts";
import { addGallerySnapshot, getGallerySnapshots } from "./gallery.ts";
import {
  type InternalPhysicsState,
  createInitialPhysicsState,
  determineToppler,
  radToDeg,
  stepPhysics,
  toPublicPhysicsState,
} from "./physics.ts";

export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

const WS_OPEN = 1;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_SOCKETS = 250;
const MAX_SOCKETS_PER_IP = 16;
const MAX_ROOMS_PER_IP = 6;
const MAX_SPECTATORS_PER_ROOM = 12;
const WS_RATE_WINDOW_MS = 1000;
const WS_RATE_MAX_MSGS = 60;
const STATIC_BROADCAST_INTERVAL_MS = 1000;
const PODIUM_REMATCH_GRACE_MS = 1500;

interface RoomState {
  code: string;
  mode: RoomMode;
  phase: RoomPhase;
  creatorIp: string;
  timeRemainingSec: number;
  matchDurationSec: number;
  solsticeRush: boolean;
  topperUnlocked: boolean;
  topperClaimed: boolean;
  outcome: MatchOutcome | null;
  topplerId: string | null;
  winnerId: string | null;
  lastPlacerId: string | null;
  lastPlaceHookId: string | null;
  lastPlaceTick: number;
  physics: InternalPhysicsState;
  hooks: Record<string, HungOrnament>;
  players: PlayerState[];
  botMemories: Map<string, BotMemory>;
  disconnectedAtMsByPlayer: Map<string, number>;
  sockets: Set<SocketLike>;
  lastStaticBroadcastAtMs: number;
  activeHazards: ActiveHazard[];
  porchDraftTriggered: boolean;
  porchDraftDir: -1 | 1;
  barnabyTriggered: boolean;
  solsticeTriggered: boolean;
  solsticeBellDir: -1 | 1;
  endedAtMs: number | null;
  lastHumanActivityMs: number;
}

interface SocketSession {
  roomCode: string;
  playerId: string | null; // null for attract / read-only spectators
  sessionToken: string;
  clientIp: string;
  isHost: boolean;
  msgTimestamps: number[];
}

function normalizeIp(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "unknown";
  if (trimmed.startsWith("::ffff:")) return trimmed.slice(7);
  return trimmed;
}

function isLoopbackOrUnknownIp(ip: string): boolean {
  return ip === "unknown" || ip === "127.0.0.1" || ip === "::1";
}

function randomTrayOrnament(): TrayOrnamentId {
  return TRAY_ORNAMENT_POOL[
    Math.floor(Math.random() * TRAY_ORNAMENT_POOL.length)
  ];
}

function createInitialTray(): TraySlot[] {
  // Ensure every player starts with a balanced, interesting opening hand
  return [
    { slotIndex: 0, ornamentId: "paper_star", refillAtMs: null },
    { slotIndex: 1, ornamentId: "glass_bauble", refillAtMs: null },
    {
      slotIndex: 2,
      ornamentId: Math.random() < 0.5 ? "copper_bell" : "nutcracker",
      refillAtMs: null,
    },
  ];
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeRoomCode(raw: string | null): string {
  const cleaned = (raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return cleaned.length >= 4 ? cleaned : "";
}

export class TipsyServerCore {
  private rooms = new Map<string, RoomState>();
  private socketSessions = new Map<SocketLike, SocketSession>();
  private tokenToPlayer = new Map<
    string,
    { roomCode: string; playerId: string }
  >();
  private lastReactAtByPlayer = new Map<string, number>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private startedAtMs = Date.now();
  private tickSeq = 0;
  private totalMatchesCompleted = 0;
  private totalOrnamentsHung = 0;
  private lastTickAtMs = Date.now();
  private cachedRssMb = 0;
  private cachedRssAtMs = 0;

  ensureStarted(): void {
    if (!this.rooms.has("ATTRACT")) {
      this.createAttractRoom();
    }
    if (!this.tickTimer) {
      this.startedAtMs = this.startedAtMs || Date.now();
      this.lastTickAtMs = Date.now();
      this.tickTimer = setInterval(() => {
        this.tick();
      }, Math.round(1000 / TICK_HZ));
    }
  }

  stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  getHealthMetrics(): {
    activeRooms: number;
    activeSockets: number;
    tickHz: number;
  } {
    return {
      activeRooms: this.rooms.size,
      activeSockets: this.socketSessions.size,
      tickHz: TICK_HZ,
    };
  }

  getTelemetry(): ServerTelemetry {
    const now = Date.now();
    if (now - this.cachedRssAtMs >= 1000) {
      this.cachedRssAtMs = now;
      this.cachedRssMb =
        typeof process !== "undefined" &&
        typeof process.memoryUsage === "function"
          ? Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1))
          : 0;
    }
    return {
      uptimeSec: Math.floor((now - this.startedAtMs) / 1000),
      activeRooms: this.rooms.size,
      activeSockets: this.socketSessions.size,
      totalMatchesCompleted: this.totalMatchesCompleted,
      totalOrnamentsHung: this.totalOrnamentsHung,
      tickHz: TICK_HZ,
      memoryRssMb: this.cachedRssMb,
    };
  }

  handleHttpRequest(req: Request): Response {
    this.ensureStarted();

    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    };

    let url: URL;
    try {
      url = new URL(req.url);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid request URL" }), {
        status: 400,
        headers,
      });
    }
    const pathname = url.pathname.replace(/\/+$/, "");

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    if (pathname === "/api/health" && req.method === "GET") {
      const telemetry = this.getTelemetry();
      return new Response(
        JSON.stringify({
          ok: true,
          service: "tipsy-pine-server",
          uptimeSec: telemetry.uptimeSec,
          activeRooms: telemetry.activeRooms,
          activeSockets: telemetry.activeSockets,
          tickHz: telemetry.tickHz,
          galleryCount: getGallerySnapshots().length,
          timestamp: Date.now(),
        }),
        { status: 200, headers }
      );
    }

    if (pathname === "/api/telemetry" && req.method === "GET") {
      return new Response(JSON.stringify(this.getTelemetry()), {
        status: 200,
        headers,
      });
    }

    if (pathname === "/api/gallery" && req.method === "GET") {
      return new Response(
        JSON.stringify({ items: getGallerySnapshots() }),
        { status: 200, headers }
      );
    }

    return new Response(
      JSON.stringify({ error: "Not found", path: pathname }),
      { status: 404, headers }
    );
  }

  private rejectAtCapacity(socket: SocketLike, message: string): void {
    this.sendToSocket(socket, {
      type: "error",
      code: "server_at_capacity",
      message,
    });
    socket.close(1013, "Server at capacity");
  }

  private evictPreviousSocketsForPlayer(
    room: RoomState,
    playerId: string,
    keepSocket: SocketLike
  ): void {
    for (const sock of Array.from(room.sockets)) {
      if (sock === keepSocket) continue;
      const existing = this.socketSessions.get(sock);
      if (existing && existing.playerId === playerId) {
        this.socketSessions.delete(sock);
        room.sockets.delete(sock);
        try {
          if (sock.readyState === WS_OPEN) {
            sock.close(4001, "Replaced by new connection");
          }
        } catch {
          // Ignore already-closed socket
        }
      }
    }
  }

  handleSocketConnect(
    socket: SocketLike,
    url: URL,
    rawClientIp = "unknown"
  ): void {
    this.ensureStarted();
    if (socket.readyState !== WS_OPEN) return;

    if (this.socketSessions.size >= MAX_SOCKETS) {
      this.rejectAtCapacity(
        socket,
        "Server is at capacity. Retrying shortly…"
      );
      return;
    }

    const clientIp = normalizeIp(rawClientIp);
    if (!isLoopbackOrUnknownIp(clientIp)) {
      let ipSockets = 0;
      for (const s of this.socketSessions.values()) {
        if (s.clientIp === clientIp) ipSockets += 1;
      }
      if (ipSockets >= MAX_SOCKETS_PER_IP) {
        this.rejectAtCapacity(
          socket,
          "Too many connections from this network. Retrying shortly…"
        );
        return;
      }
    }

    const modeParam = (url.searchParams.get("mode") ?? "attract").toLowerCase();
    const rawCode = sanitizeRoomCode(url.searchParams.get("code"));
    const safeCode = rawCode === "ATTRACT" ? "" : rawCode;
    const rawName = url.searchParams.get("name");
    const recover1012 = url.searchParams.get("recover") === "1";
    const origModeParam = (url.searchParams.get("origMode") ?? "").toLowerCase();
    const providedToken = (url.searchParams.get("token") ?? "")
      .trim()
      .slice(0, 64);
    const isSafeTokenFormat = /^[A-Za-z0-9_-]{16,64}$/.test(providedToken);
    const hasRegisteredToken =
      providedToken.length > 0 && this.tokenToPlayer.has(providedToken);
    const sessionToken =
      hasRegisteredToken || isSafeTokenFormat ? providedToken : randomUUID();
    const now = Date.now();

    let room: RoomState | undefined;
    let playerId: string | null = null;
    let isHost = false;

    if (modeParam === "attract") {
      if (hasRegisteredToken) {
        this.tokenToPlayer.delete(sessionToken);
      }
      room = this.rooms.get("ATTRACT") ?? this.createAttractRoom();
      if (
        room.phase === "ended" &&
        room.endedAtMs !== null &&
        now - room.endedAtMs >= 3500
      ) {
        this.resetRoomForRematch(room, now);
      }
      room.lastHumanActivityMs = now;
      if (room.phase === "playing") {
        let idx = 0;
        for (const mem of room.botMemories.values()) {
          if (mem.nextActionAtMs < now - 500) {
            mem.nextActionAtMs = now + 250 + idx * 350;
          }
          idx += 1;
        }
      }
    } else if (modeParam === "solo") {
      // Re-attach only if explicit code matches an existing room with this token
      if (safeCode && this.rooms.has(safeCode)) {
        const existing = this.rooms.get(safeCode)!;
        const match = existing.players.find(
          (p) => !p.isBot && p.id === this.tokenToPlayer.get(sessionToken)?.playerId
        );
        if (match) {
          room = existing;
          playerId = match.id;
          isHost = match.isHost;
          match.connected = true;
          room.disconnectedAtMsByPlayer.delete(match.id);
          room.lastHumanActivityMs = now;
        }
      }
      if (!room) {
        if (!this.ensureIpRoomCapacity(clientIp)) {
          this.rejectAtCapacity(
            socket,
            "Too many active rooms from this network."
          );
          return;
        }
        if (!this.ensureRoomCapacity()) {
          this.rejectAtCapacity(
            socket,
            `Server is at capacity (${MAX_ROOMS} active rooms). Retrying shortly…`
          );
          return;
        }
        const code = this.generateRoomCode("S");
        const playerName = sanitizeName(rawName, "You");
        room = this.createGameRoom(code, "solo", "playing", clientIp);
        const human = this.addHumanPlayer(room, playerName, true);
        this.fillBotsToFour(room, now);
        playerId = human.id;
        isHost = true;
        this.tokenToPlayer.set(sessionToken, {
          roomCode: room.code,
          playerId: human.id,
        });
      }
    } else if (modeParam === "host") {
      if (safeCode && this.rooms.has(safeCode)) {
        const existing = this.rooms.get(safeCode)!;
        const match = existing.players.find(
          (p) => !p.isBot && p.id === this.tokenToPlayer.get(sessionToken)?.playerId
        );
        if (match) {
          room = existing;
          playerId = match.id;
          isHost = match.isHost;
          match.connected = true;
          room.disconnectedAtMsByPlayer.delete(match.id);
          room.lastHumanActivityMs = now;
        }
      }
      if (!room) {
        if (!this.ensureIpRoomCapacity(clientIp)) {
          this.rejectAtCapacity(
            socket,
            "Too many active rooms from this network."
          );
          return;
        }
        if (!this.ensureRoomCapacity()) {
          this.rejectAtCapacity(
            socket,
            `Server is at capacity (${MAX_ROOMS} active rooms). Retrying shortly…`
          );
          return;
        }
        const code = this.generateRoomCode();
        const playerName = sanitizeName(rawName, "Host");
        room = this.createGameRoom(code, "party", "lobby", clientIp);
        const human = this.addHumanPlayer(room, playerName, true);
        playerId = human.id;
        isHost = true;
        this.tokenToPlayer.set(sessionToken, {
          roomCode: room.code,
          playerId: human.id,
        });
      }
    } else {
      // mode=join (or reconnect)
      const explicitCodeParam = url.searchParams.has("code");
      const tokenMapping = this.tokenToPlayer.get(sessionToken);
      const tokenCode =
        tokenMapping && tokenMapping.roomCode !== "ATTRACT"
          ? tokenMapping.roomCode
          : "";
      const targetCode = explicitCodeParam ? safeCode : tokenCode;
      room = targetCode ? this.rooms.get(targetCode) : undefined;

      if (!room) {
        if (
          recover1012 &&
          safeCode &&
          this.ensureIpRoomCapacity(clientIp) &&
          this.ensureRoomCapacity()
        ) {
          // Graceful 1012 server-restart recovery: recreate room under its prior code
          const isSoloRecover = origModeParam === "solo";
          room = this.createGameRoom(
            safeCode,
            isSoloRecover ? "solo" : "party",
            isSoloRecover ? "playing" : "lobby",
            clientIp
          );
          const recoveredName = sanitizeName(
            rawName,
            isSoloRecover ? "You" : "Host"
          );
          const human = this.addHumanPlayer(room, recoveredName, true);
          if (isSoloRecover) {
            this.fillBotsToFour(room, now);
          }
          playerId = human.id;
          isHost = true;
          this.tokenToPlayer.set(sessionToken, {
            roomCode: room.code,
            playerId: human.id,
          });
        } else if (explicitCodeParam) {
          this.sendToSocket(socket, {
            type: "error",
            code: "room_not_found",
            message: safeCode
              ? `Room "${safeCode}" was not found. Check the 5-character code or host a new party.`
              : "Invalid room code. Enter a 5-character party code or host a new room.",
          });
          socket.close(4004, "Room not found");
          return;
        } else {
          if (!this.ensureIpRoomCapacity(clientIp)) {
            this.rejectAtCapacity(
              socket,
              "Too many active rooms from this network."
            );
            return;
          }
          if (!this.ensureRoomCapacity()) {
            this.rejectAtCapacity(
              socket,
              `Server is at capacity (${MAX_ROOMS} active rooms). Retrying shortly…`
            );
            return;
          }
          const fallbackCode = this.generateRoomCode();
          room = this.createGameRoom(fallbackCode, "party", "lobby", clientIp);
        }
      }

      room.lastHumanActivityMs = now;

      // Re-attach existing human with matching sessionToken in this room
      if (!playerId && tokenMapping && tokenMapping.roomCode === room.code) {
        const existingPlayer = room.players.find(
          (p) => p.id === tokenMapping.playerId && !p.isBot
        );
        if (existingPlayer) {
          existingPlayer.connected = true;
          room.disconnectedAtMsByPlayer.delete(existingPlayer.id);
          playerId = existingPlayer.id;
          isHost = existingPlayer.isHost;
        }
      }

      if (!playerId) {
        const guestName = sanitizeName(
          rawName,
          `Guest ${room.players.filter((p) => !p.isBot).length + 1}`
        );
        const humanCount = room.players.filter((p) => !p.isBot).length;
        if (humanCount < 4) {
          // Hot-swap a bot only during lobby/playing (preserve ended-phase podium winner/toppler)
          const currentLastPlacerId = room.lastPlacerId;
          let botIndex =
            room.phase !== "ended"
              ? room.players.findIndex(
                  (p) =>
                    p.isBot &&
                    !p.isWinner &&
                    !p.isToppler &&
                    p.id !== currentLastPlacerId
                )
              : -1;
          if (botIndex === -1 && room.phase !== "ended") {
            botIndex = room.players.findIndex(
              (p) => p.isBot && !p.isWinner && !p.isToppler
            );
          }
          if (botIndex === -1 && room.phase !== "ended") {
            botIndex = room.players.findIndex((p) => p.isBot);
          }
          if (botIndex !== -1 && room.players.length >= 4) {
            const replacedBot = room.players[botIndex];
            room.botMemories.delete(replacedBot.id);
            this.lastReactAtByPlayer.delete(replacedBot.id);
            const newHuman = this.createHumanPlayer(
              guestName,
              false,
              replacedBot.color,
              replacedBot.mittenPattern
            );
            for (const hung of Object.values(room.hooks)) {
              if (hung.playerId === replacedBot.id) {
                hung.playerId = newHuman.id;
                hung.playerName = newHuman.name;
                hung.playerColor = newHuman.color;
              }
            }
            if (room.lastPlacerId === replacedBot.id) {
              room.lastPlacerId = newHuman.id;
            }
            room.players.splice(botIndex, 1, newHuman);
            playerId = newHuman.id;
          } else if (room.players.length < 4) {
            const newHuman = this.addHumanPlayer(
              room,
              guestName,
              room.players.length === 0
            );
            playerId = newHuman.id;
            isHost = newHuman.isHost;
          }
          if (playerId) {
            this.tokenToPlayer.set(sessionToken, {
              roomCode: room.code,
              playerId,
            });
          }
        }
      }

      // Cap read-only spectators per non-attract room
      if (!playerId) {
        const spectatorCount = this.countRoomSpectators(room);
        if (spectatorCount >= MAX_SPECTATORS_PER_ROOM) {
          this.rejectAtCapacity(
            socket,
            "This party room is full of spectators right now."
          );
          return;
        }
      }
    }

    if (playerId) {
      this.evictPreviousSocketsForPlayer(room, playerId, socket);
    }

    const session: SocketSession = {
      roomCode: room.code,
      playerId,
      sessionToken,
      clientIp,
      isHost,
      msgTimestamps: [],
    };
    this.socketSessions.set(socket, session);
    room.sockets.add(socket);

    this.sendToSocket(socket, {
      type: "welcome",
      playerId: playerId ?? `spectator-${sessionToken.slice(0, 8)}`,
      sessionToken,
      roomCode: room.code,
      mode: room.mode,
      isHost,
    });

    this.sendToSocket(socket, {
      type: "state",
      tickSeq: this.tickSeq,
      serverTs: now,
      room: this.toRoomSnapshot(room),
      telemetry: this.getTelemetry(),
    });

    this.sendToSocket(socket, {
      type: "gallery_update",
      items: getGallerySnapshots(),
    });

    if (room.phase !== "playing" && room.sockets.size > 1) {
      this.broadcastRoomState(room, now);
    }
  }

  handleSocketMessage(socket: SocketLike, rawData: string): void {
    const session = this.socketSessions.get(socket);
    if (!session) return;
    if (typeof rawData !== "string" || rawData.length > 4096) return;

    const now = Date.now();
    const windowCutoff = now - WS_RATE_WINDOW_MS;
    while (
      session.msgTimestamps.length > 0 &&
      session.msgTimestamps[0] <= windowCutoff
    ) {
      session.msgTimestamps.shift();
    }
    session.msgTimestamps.push(now);
    if (session.msgTimestamps.length > WS_RATE_MAX_MSGS * 2) {
      try {
        socket.close(1008, "Rate limit exceeded");
      } catch {
        // Ignore
      }
      return;
    }
    if (session.msgTimestamps.length > WS_RATE_MAX_MSGS) {
      return;
    }

    let msg: ClientMessage;
    try {
      msg = JSON.parse(rawData) as ClientMessage;
    } catch {
      return;
    }

    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    if (msg.type === "ping") {
      if (typeof msg.clientTs !== "number" || !Number.isFinite(msg.clientTs)) {
        return;
      }
      this.sendToSocket(socket, {
        type: "pong",
        clientTs: msg.clientTs,
        serverTs: Date.now(),
      });
      return;
    }

    const room = this.rooms.get(session.roomCode);
    if (!room) return;
    room.lastHumanActivityMs = Date.now();

    const player = session.playerId
      ? room.players.find((p) => p.id === session.playerId)
      : undefined;
    if (!player) return;

    switch (msg.type) {
      case "cursor": {
        if (
          typeof msg.x === "number" &&
          Number.isFinite(msg.x) &&
          typeof msg.y === "number" &&
          Number.isFinite(msg.y)
        ) {
          player.cursorX = Math.max(-1.4, Math.min(1.4, msg.x));
          player.cursorY = Math.max(-0.1, Math.min(1.2, msg.y));
        }
        if (
          msg.selectedSlot === null ||
          msg.selectedSlot === -1 ||
          (Number.isInteger(msg.selectedSlot) &&
            msg.selectedSlot >= 0 &&
            msg.selectedSlot <= 2)
        ) {
          player.selectedSlot = msg.selectedSlot;
        }
        break;
      }

      case "set_name": {
        const nextName = sanitizeName(msg.name, player.name);
        player.name = nextName;
        for (const hung of Object.values(room.hooks)) {
          if (hung.playerId === player.id) {
            hung.playerName = nextName;
          }
        }
        if (room.phase !== "playing") {
          this.broadcastRoomState(room, now);
        }
        break;
      }

      case "start_match": {
        const hostConnected = room.players.some(
          (p) => !p.isBot && p.isHost && p.connected
        );
        if (
          room.mode === "party" &&
          room.phase === "lobby" &&
          (player.isHost || !hostConnected)
        ) {
          this.fillBotsToFour(room, now);
          room.phase = "playing";
          room.timeRemainingSec = room.matchDurationSec;
          this.broadcastRoomState(room, now);
        }
        break;
      }

      case "play_again": {
        const hostConnected = room.players.some(
          (p) => !p.isBot && p.isHost && p.connected
        );
        const graceElapsed =
          room.endedAtMs === null ||
          now - room.endedAtMs >= PODIUM_REMATCH_GRACE_MS;
        const canRestart =
          room.mode === "solo" || player.isHost || !hostConnected;
        if (
          room.mode !== "attract" &&
          room.phase === "ended" &&
          graceElapsed &&
          canRestart
        ) {
          this.resetRoomForRematch(room, now);
          this.broadcastRoomState(room, now);
        }
        break;
      }

      case "react": {
        if (
          typeof msg.reaction !== "string" ||
          !Object.hasOwn(REACTION_LABELS, msg.reaction)
        ) {
          break;
        }
        const now = Date.now();
        const prevReact = this.lastReactAtByPlayer.get(player.id) ?? 0;
        if (now - prevReact < 400) break;
        this.lastReactAtByPlayer.set(player.id, now);
        const text = REACTION_LABELS[msg.reaction];
        this.broadcastRoomEvent(room, {
          kind: "reaction",
          playerId: player.id,
          text,
          x: player.cursorX,
          y: player.cursorY,
        });
        break;
      }

      case "place_ornament": {
        if (
          typeof msg.hookId !== "string" ||
          !Number.isInteger(msg.slotIndex)
        ) {
          break;
        }
        this.attemptPlaceOrnament(
          room,
          player,
          msg.slotIndex,
          msg.hookId,
          socket
        );
        break;
      }
    }
  }

  handleSocketClose(socket: SocketLike): void {
    const session = this.socketSessions.get(socket);
    if (!session) return;
    this.socketSessions.delete(socket);

    const room = this.rooms.get(session.roomCode);
    if (!room) return;
    room.sockets.delete(socket);
    if (!session.playerId) return;

    let stillConnectedElsewhere = false;
    for (const sock of room.sockets) {
      const s = this.socketSessions.get(sock);
      if (s && s.playerId === session.playerId) {
        stillConnectedElsewhere = true;
        break;
      }
    }

    const now = Date.now();
    if (!stillConnectedElsewhere) {
      const player = room.players.find((p) => p.id === session.playerId);
      if (player) {
        player.connected = false;
        if (!player.isBot && room.mode !== "attract") {
          room.disconnectedAtMsByPlayer.set(player.id, now);
        }
        // Immediately promote next connected human to host so Party Lobby never deadlocks
        if (player.isHost && !player.isBot && room.mode !== "attract") {
          const nextHost = room.players.find(
            (p) => !p.isBot && p.connected && p.id !== player.id
          );
          if (nextHost) {
            player.isHost = false;
            nextHost.isHost = true;
            for (const sock of room.sockets) {
              const s = this.socketSessions.get(sock);
              if (s && s.playerId === nextHost.id) {
                s.isHost = true;
              }
            }
          }
        }
      }
    }
    room.lastHumanActivityMs = now;
    if (room.phase !== "playing" && room.sockets.size > 0) {
      this.broadcastRoomState(room, now);
    }
  }

  private attemptPlaceOrnament(
    room: RoomState,
    player: PlayerState,
    slotIndex: number,
    hookId: string,
    requestSocket?: SocketLike
  ): void {
    const reject = (reason: "taken" | "cooldown" | "locked") => {
      if (requestSocket) {
        this.sendToSocket(requestSocket, {
          type: "event",
          event: { kind: "slot_rejected", hookId, reason },
        });
      }
    };

    if (room.phase !== "playing") {
      reject("locked");
      return;
    }

    const hook = Object.hasOwn(HOOK_MAP, hookId) ? HOOK_MAP[hookId] : undefined;
    if (!hook) {
      reject("locked");
      return;
    }

    if (hook.apexOnly) {
      if (!room.topperUnlocked) {
        reject("locked");
        return;
      }
      if (room.hooks[hookId] || room.topperClaimed || player.topperUsed) {
        reject("taken");
        return;
      }
      if (slotIndex !== -1) {
        reject("locked");
        return;
      }
      const topperDef = ORNAMENTS.topper;
      const hung: HungOrnament = {
        hookId,
        ornamentId: "topper",
        playerId: player.id,
        playerName: player.name,
        playerColor: player.color,
        placedAtTick: this.tickSeq,
        pointsAwarded: topperDef.basePoints,
        isSolstice2x: false,
      };
      room.hooks[hookId] = hung;
      room.topperClaimed = true;
      player.topperUsed = true;
      if (player.selectedSlot === -1) {
        player.selectedSlot = null;
      }
      player.score += topperDef.basePoints;
      player.ornamentsPlaced += 1;
      room.lastPlacerId = player.id;
      room.lastPlaceHookId = hookId;
      room.lastPlaceTick = this.tickSeq;
      this.totalOrnamentsHung += 1;

      this.broadcastRoomEvent(room, {
        kind: "placed",
        hookId,
        ornamentId: "topper",
        playerId: player.id,
        pointsAwarded: topperDef.basePoints,
        isSolstice2x: false,
      });
      return;
    }

    // Standard tray ornament placement
    if (room.hooks[hookId]) {
      reject("taken");
      return;
    }

    const slot = player.tray[slotIndex];
    if (!slot) {
      reject("locked");
      return;
    }

    const now = Date.now();
    if (
      slot.ornamentId === null ||
      (slot.refillAtMs !== null && now < slot.refillAtMs)
    ) {
      reject("cooldown");
      return;
    }

    const ornamentId = slot.ornamentId;
    const ornDef = ORNAMENTS[ornamentId];
    const isSolstice2x = room.solsticeRush;
    const baseTierPoints = Math.round(ornDef.basePoints * hook.multiplier);
    const pointsAwarded = isSolstice2x ? baseTierPoints * 2 : baseTierPoints;

    const hung: HungOrnament = {
      hookId,
      ornamentId,
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      placedAtTick: this.tickSeq,
      pointsAwarded,
      isSolstice2x,
    };

    room.hooks[hookId] = hung;
    player.score += pointsAwarded;
    player.ornamentsPlaced += 1;
    if (ornamentId === "glass_pickle") {
      player.pickleCount += 1;
    }

    slot.ornamentId = null;
    slot.refillAtMs = now + TRAY_REFILL_COOLDOWN_MS;
    if (player.selectedSlot === slotIndex) {
      player.selectedSlot = null;
    }

    room.lastPlacerId = player.id;
    room.lastPlaceHookId = hookId;
    room.lastPlaceTick = this.tickSeq;
    this.totalOrnamentsHung += 1;

    this.broadcastRoomEvent(room, {
      kind: "placed",
      hookId,
      ornamentId,
      playerId: player.id,
      pointsAwarded,
      isSolstice2x,
    });
  }

  private tick(): void {
    const now = Date.now();
    const rawDt = (now - this.lastTickAtMs) / 1000;
    this.lastTickAtMs = now;
    const dt = rawDt > 0 && rawDt < 0.25 ? rawDt : DT;
    this.tickSeq += 1;

    for (const [code, room] of this.rooms.entries()) {
      const roomSockets = room.sockets.size;

      // Pause 30Hz physics/bot ticking immediately on 0-human rooms and prune after 30s idle
      if (room.mode !== "attract") {
        const humanSockets = this.countConnectedHumanSockets(room);
        if (humanSockets === 0) {
          if (now - room.lastHumanActivityMs > IDLE_ROOM_PRUNE_MS) {
            this.deleteRoom(code);
          }
          continue;
        }
      } else if (roomSockets === 0) {
        // Save CPU while zero visitors are connected to the Attract stream
        continue;
      }

      if (room.phase === "playing") {
        this.stepPlayingRoom(room, now, dt);
      } else if (
        room.phase === "ended" &&
        room.mode === "attract" &&
        room.endedAtMs !== null &&
        now - room.endedAtMs >= 3500
      ) {
        this.resetRoomForRematch(room, now);
        this.broadcastRoomState(room, now);
        continue;
      }

      // Broadcast 30Hz during active gameplay; throttle static lobby/ended rooms to 1Hz heartbeat
      if (roomSockets > 0) {
        if (
          room.phase === "playing" ||
          now - room.lastStaticBroadcastAtMs >= STATIC_BROADCAST_INTERVAL_MS
        ) {
          this.broadcastRoomState(room, now);
        }
      }
    }
  }

  private stepPlayingRoom(room: RoomState, nowMs: number, dt: number): void {
    this.backfillDisconnectedPlayers(room, nowMs);
    room.timeRemainingSec = Math.max(0, room.timeRemainingSec - dt);

    // Refill expired tray slots
    for (const player of room.players) {
      for (const slot of player.tray) {
        if (slot.refillAtMs !== null && nowMs >= slot.refillAtMs) {
          slot.ornamentId = randomTrayOrnament();
          slot.refillAtMs = null;
        }
      }
    }

    // Match pacing hazards
    let windTorque = 0;
    let catImpulse = 0;

    if (
      !room.porchDraftTriggered &&
      room.timeRemainingSec <= PORCH_DRAFT_START_SEC
    ) {
      room.porchDraftTriggered = true;
      room.porchDraftDir = Math.random() < 0.5 ? -1 : 1;
      room.activeHazards.push({
        kind: "porch_draft",
        label: "Porch Draft!",
        direction: room.porchDraftDir,
        endsAtSec: PORCH_DRAFT_END_SEC,
      });
      this.broadcastRoomEvent(room, {
        kind: "hazard",
        hazard: "porch_draft",
        direction: room.porchDraftDir,
        label:
          room.porchDraftDir > 0
            ? "Porch Draft blowing East →"
            : "← Porch Draft blowing West",
      });
    }

    if (
      room.timeRemainingSec <= PORCH_DRAFT_START_SEC &&
      room.timeRemainingSec > PORCH_DRAFT_END_SEC
    ) {
      const gustMod = 1 + 0.25 * Math.sin(nowMs * 0.005);
      windTorque =
        room.porchDraftDir * PHYSICS_PARAMS.windTorqueMag * gustMod;
    }

    if (!room.barnabyTriggered && room.timeRemainingSec <= BARNABY_TRIGGER_SEC) {
      room.barnabyTriggered = true;
      const curAngle = radToDeg(room.physics.angleRad);
      const dir: -1 | 1 =
        Math.abs(curAngle) > 4
          ? curAngle >= 0
            ? 1
            : -1
          : Math.random() < 0.5
          ? -1
          : 1;
      catImpulse = dir * PHYSICS_PARAMS.catImpulseRadPerSec;
      room.activeHazards.push({
        kind: "barnaby_cat",
        label: "Barnaby the Cat!",
        direction: dir,
        endsAtSec: Math.max(0, BARNABY_TRIGGER_SEC - 3),
      });
      this.broadcastRoomEvent(room, {
        kind: "hazard",
        hazard: "barnaby_cat",
        direction: dir,
        label: "Barnaby swiped the lower bough!",
      });
    }

    if (!room.solsticeTriggered && room.timeRemainingSec <= SOLSTICE_RUSH_SEC) {
      room.solsticeTriggered = true;
      room.solsticeRush = true;
      room.topperUnlocked = true;
      const curAngle = radToDeg(room.physics.angleRad);
      room.solsticeBellDir =
        Math.abs(curAngle) > 2
          ? curAngle >= 0
            ? 1
            : -1
          : Math.random() < 0.5
            ? -1
            : 1;
      room.activeHazards.push({
        kind: "solstice_rush",
        label: "Solstice Bell Rush 2×",
        direction: 0,
        endsAtSec: 0,
      });
      this.broadcastRoomEvent(room, {
        kind: "hazard",
        hazard: "solstice_rush",
        label: "Solstice Bell Rush! 2× Points + Apex Topper Unlocked!",
      });
    }

    if (room.solsticeRush) {
      const elapsedRush = SOLSTICE_RUSH_SEC - room.timeRemainingSec;
      windTorque +=
        room.solsticeBellDir *
        PHYSICS_PARAMS.solsticeSwayTorque *
        (0.4 + 0.6 * Math.sin(elapsedRush * 1.35));
    }

    // Expire completed hazards
    room.activeHazards = room.activeHazards.filter(
      (h) => room.timeRemainingSec > h.endsAtSec
    );

    // Step server-hosted AI bots
    const botOutputs = stepBots(
      room.players,
      room.botMemories,
      room.hooks,
      radToDeg(room.physics.angleRad),
      windTorque,
      room.topperUnlocked,
      room.topperClaimed,
      nowMs,
      dt,
      radToDeg(room.physics.angularVelRad),
      room.mode
    );

    for (const action of room.timeRemainingSec > 0 ? botOutputs.placements : []) {
      const bot = room.players.find((p) => p.id === action.playerId);
      if (bot) {
        this.attemptPlaceOrnament(room, bot, action.slotIndex, action.hookId);
      }
    }

    for (const rAction of botOutputs.reactions) {
      const bot = room.players.find((p) => p.id === rAction.playerId);
      if (bot) {
        this.broadcastRoomEvent(room, {
          kind: "reaction",
          playerId: bot.id,
          text: REACTION_LABELS[rAction.reaction],
          x: bot.cursorX,
          y: bot.cursorY,
        });
      }
    }

    // Step deterministic 30Hz inverted pendulum physics (substep if event loop stalled)
    const substeps = dt > DT * 1.5 ? Math.min(8, Math.ceil(dt / DT)) : 1;
    const subDt = dt / substeps;
    for (let step = 0; step < substeps; step++) {
      const physResult = stepPhysics(
        room.hooks,
        room.players,
        room.physics,
        windTorque,
        step === 0 ? catImpulse : 0,
        subDt
      );

      for (const shatter of physResult.shatterEvents) {
        this.broadcastRoomEvent(room, shatter);
      }

      if (physResult.newlyCollapsed) {
        this.finishMatch(room, "timber", nowMs);
        return;
      }
    }

    if (room.timeRemainingSec <= 0) {
      this.finishMatch(room, "standing", nowMs);
    }
  }

  private finishMatch(
    room: RoomState,
    outcome: MatchOutcome,
    nowMs: number
  ): void {
    room.phase = "ended";
    room.outcome = outcome;
    room.endedAtMs = nowMs;

    const finalAngleDeg = Number(radToDeg(room.physics.angleRad).toFixed(1)) || 0;
    let topplerId: string | null = null;

    if (outcome === "timber") {
      topplerId = determineToppler(
        room.hooks,
        room.players,
        finalAngleDeg,
        room.lastPlacerId,
        room.lastPlaceHookId,
        this.tickSeq - room.lastPlaceTick
      );
      room.topplerId = topplerId;
      for (const p of room.players) {
        if (p.id === topplerId) {
          p.isToppler = true;
          p.score = 0; // Paper Crown of Shame — locked to last place
        }
      }
    } else {
      // STILL STANDING! Solstice Survival Bonus + Heirloom Pickle Midnight Bonus
      const pickleCounts = new Map<string, number>();
      for (const hung of Object.values(room.hooks)) {
        if (hung.ornamentId === "glass_pickle") {
          pickleCounts.set(
            hung.playerId,
            (pickleCounts.get(hung.playerId) ?? 0) + 1
          );
        }
      }
      for (const p of room.players) {
        const survivingPickles = pickleCounts.get(p.id) ?? 0;
        p.pickleCount = survivingPickles;
        p.score +=
          SOLSTICE_SURVIVAL_BONUS + survivingPickles * PICKLE_MIDNIGHT_BONUS;
      }
    }

    // Determine winner among eligible (non-toppler) players with deterministic tie-breakers
    const eligible = room.players.filter((p) => !p.isToppler);
    const ranked = (eligible.length > 0 ? eligible : room.players)
      .slice()
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.ornamentsPlaced !== a.ornamentsPlaced) {
          return b.ornamentsPlaced - a.ornamentsPlaced;
        }
        if (b.topperUsed !== a.topperUsed) {
          return Number(b.topperUsed) - Number(a.topperUsed);
        }
        if (b.isBot !== a.isBot) {
          return Number(!b.isBot) - Number(!a.isBot);
        }
        if (b.connected !== a.connected) {
          return Number(b.connected) - Number(a.connected);
        }
        return a.id.localeCompare(b.id);
      });

    const winner = ranked[0] ?? null;
    if (winner) {
      winner.isWinner = true;
      room.winnerId = winner.id;
    }

    const topplerPlayer = topplerId
      ? room.players.find((p) => p.id === topplerId) ?? null
      : null;

    const caption =
      outcome === "standing"
        ? `STILL STANDING! · Room ${room.code} · +120 Solstice Bonus`
        : `TIMBER! at ${finalAngleDeg >= 0 ? "+" : ""}${finalAngleDeg}° · Room ${room.code}${
            topplerPlayer ? ` · Toppler: ${topplerPlayer.name}` : ""
          }`;

    const snapshot: GallerySnapshot = {
      id: `snap-${room.code}-${nowMs}`,
      roomCode: room.code,
      outcome,
      finalAngleDeg,
      winnerName: winner?.name ?? "Unknown",
      winnerScore: winner?.score ?? 0,
      topplerName: topplerPlayer?.name ?? null,
      caption,
      createdAt: nowMs,
      hooks: Object.values(room.hooks).map((h) => ({
        hookId: h.hookId,
        ornamentId: h.ornamentId,
        playerColor: h.playerColor,
      })),
    };

    if (room.mode !== "attract") {
      this.totalMatchesCompleted += 1;
      const updatedGallery = addGallerySnapshot(snapshot);
      this.broadcastGlobalGallery(updatedGallery);
    }

    this.broadcastRoomEvent(room, {
      kind: "match_end",
      outcome,
      topplerId,
      snapshot,
    });
    this.broadcastRoomState(room, nowMs);
  }

  private createAttractRoom(): RoomState {
    const room = this.createGameRoom("ATTRACT", "attract", "playing", "system");
    const now = Date.now();
    this.fillBotsToFour(room, now, 3);
    // Speed up initial bot placement so visitors see live action immediately
    let idx = 0;
    for (const mem of room.botMemories.values()) {
      mem.nextActionAtMs = now + 250 + idx * 350;
      idx += 1;
    }
    return room;
  }

  private createGameRoom(
    code: string,
    mode: RoomMode,
    phase: RoomPhase,
    creatorIp = "unknown"
  ): RoomState {
    const now = Date.now();
    const room: RoomState = {
      code,
      mode,
      phase,
      creatorIp,
      timeRemainingSec: MATCH_DURATION_SEC,
      matchDurationSec: MATCH_DURATION_SEC,
      solsticeRush: false,
      topperUnlocked: false,
      topperClaimed: false,
      outcome: null,
      topplerId: null,
      winnerId: null,
      lastPlacerId: null,
      lastPlaceHookId: null,
      lastPlaceTick: 0,
      physics: createInitialPhysicsState(),
      hooks: {},
      players: [],
      botMemories: new Map(),
      disconnectedAtMsByPlayer: new Map(),
      sockets: new Set(),
      lastStaticBroadcastAtMs: now,
      activeHazards: [],
      porchDraftTriggered: false,
      porchDraftDir: 1,
      barnabyTriggered: false,
      solsticeTriggered: false,
      solsticeBellDir: 1,
      endedAtMs: null,
      lastHumanActivityMs: now,
    };
    this.rooms.set(code, room);
    return room;
  }

  private resetRoomForRematch(room: RoomState, nowMs: number): void {
    room.phase = "playing";
    room.timeRemainingSec = room.matchDurationSec;
    room.solsticeRush = false;
    room.topperUnlocked = false;
    room.topperClaimed = false;
    room.outcome = null;
    room.topplerId = null;
    room.winnerId = null;
    room.lastPlacerId = null;
    room.lastPlaceHookId = null;
    room.lastPlaceTick = 0;
    room.physics = createInitialPhysicsState();
    room.hooks = {};
    room.activeHazards = [];
    room.porchDraftTriggered = false;
    room.barnabyTriggered = false;
    room.solsticeTriggered = false;
    room.solsticeBellDir = 1;
    room.endedAtMs = null;
    room.lastHumanActivityMs = nowMs;
    room.disconnectedAtMsByPlayer.clear();

    // Backfill any disconnected humans to bots so offline seats don't linger into rematches
    if (room.mode !== "attract") {
      for (const p of room.players) {
        if (!p.isBot && !p.connected) {
          this.convertPlayerSeatToBot(room, p, nowMs);
        }
      }
    }

    let botIdx = 0;
    for (const p of room.players) {
      p.score = 0;
      p.ornamentsPlaced = 0;
      p.pickleCount = 0;
      p.isToppler = false;
      p.isWinner = false;
      p.topperUsed = false;
      p.selectedSlot = null;
      p.tray = createInitialTray();
      if (p.isBot) {
        room.botMemories.set(
          p.id,
          createBotMemory(nowMs, botIdx, room.mode === "solo")
        );
        botIdx += 1;
      }
    }
  }

  private addHumanPlayer(
    room: RoomState,
    name: string,
    isHost: boolean
  ): PlayerState {
    const palette =
      PLAYER_PALETTE[room.players.length % PLAYER_PALETTE.length];
    const player = this.createHumanPlayer(
      name,
      isHost,
      palette.color,
      palette.mittenPattern
    );
    room.players.push(player);
    return player;
  }

  private createHumanPlayer(
    name: string,
    isHost: boolean,
    color: string,
    mittenPattern: PlayerState["mittenPattern"]
  ): PlayerState {
    return {
      id: `p-${randomUUID().slice(0, 8)}`,
      name,
      isBot: false,
      color,
      mittenPattern,
      score: 0,
      ornamentsPlaced: 0,
      pickleCount: 0,
      connected: true,
      isHost,
      isToppler: false,
      isWinner: false,
      cursorX: 0,
      cursorY: 0.45,
      selectedSlot: null,
      tray: createInitialTray(),
      topperUsed: false,
    };
  }

  private fillBotsToFour(
    room: RoomState,
    nowMs: number,
    targetCount = 4
  ): void {
    const existingNames = new Set(room.players.map((p) => p.name));
    const usedColors = new Set(room.players.map((p) => p.color));
    const usedBotPersonas = new Set(
      room.players
        .filter((p) => p.isBot && p.botPersona)
        .map((p) => p.botPersona!)
    );
    let botCounter = room.players.filter((p) => p.isBot).length;

    const pickUniqueBotName = (baseName: string): string => {
      if (!existingNames.has(baseName)) return baseName;
      const withBot = `${baseName} Bot`;
      if (!existingNames.has(withBot)) return withBot;
      let suffix = 2;
      while (existingNames.has(`${baseName} ${suffix}`)) {
        suffix += 1;
      }
      return `${baseName} ${suffix}`;
    };

    const orderedProfiles = [
      ...BOT_PROFILES.filter((p) => !usedBotPersonas.has(p.persona)),
      ...BOT_PROFILES.filter((p) => usedBotPersonas.has(p.persona)),
    ];

    let profileIdx = 0;
    while (room.players.length < targetCount) {
      const profile = orderedProfiles[profileIdx % orderedProfiles.length];
      profileIdx += 1;
      const botName = pickUniqueBotName(profile.name);

      const paletteFallback = usedColors.has(profile.color)
        ? PLAYER_PALETTE.find((entry) => !usedColors.has(entry.color))
        : undefined;
      const color = paletteFallback?.color ?? profile.color;
      const mittenPattern =
        paletteFallback?.mittenPattern ?? profile.mittenPattern;

      const botId = `bot-${profile.name.toLowerCase()}-${randomUUID().slice(0, 4)}`;
      const bot: PlayerState = {
        id: botId,
        name: botName,
        isBot: true,
        botPersona: profile.persona,
        color,
        mittenPattern,
        score: 0,
        ornamentsPlaced: 0,
        pickleCount: 0,
        connected: true,
        isHost: false,
        isToppler: false,
        isWinner: false,
        cursorX: (botCounter - 1) * 0.4,
        cursorY: 0.45,
        selectedSlot: null,
        tray: createInitialTray(),
        topperUsed: false,
      };
      room.players.push(bot);
      room.botMemories.set(
        bot.id,
        createBotMemory(nowMs, botCounter, room.mode === "solo")
      );
      existingNames.add(botName);
      usedColors.add(color);
      usedBotPersonas.add(profile.persona);
      botCounter += 1;
    }
  }

  private generateRoomCode(prefix?: string): string {
    const cleanPrefix = prefix ?? "";
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = cleanPrefix;
      while (code.length < 5) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (code !== "ATTRACT" && !this.rooms.has(code)) {
        return code;
      }
    }
    let fallback = "";
    do {
      fallback = cleanPrefix;
      while (fallback.length < 6) {
        fallback += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
    } while (fallback === "ATTRACT" || this.rooms.has(fallback));
    return fallback;
  }

  private ensureIpRoomCapacity(clientIp: string): boolean {
    if (isLoopbackOrUnknownIp(clientIp)) return true;
    let count = 0;
    let oldestIdleCode: string | null = null;
    let oldestIdleAt = Infinity;
    for (const [code, room] of this.rooms.entries()) {
      if (room.mode === "attract" || room.creatorIp !== clientIp) continue;
      count += 1;
      if (
        this.countConnectedHumanSockets(room) === 0 &&
        room.lastHumanActivityMs < oldestIdleAt
      ) {
        oldestIdleAt = room.lastHumanActivityMs;
        oldestIdleCode = code;
      }
    }
    if (count < MAX_ROOMS_PER_IP) return true;
    if (oldestIdleCode) {
      this.deleteRoom(oldestIdleCode);
      return true;
    }
    return false;
  }

  private ensureRoomCapacity(): boolean {
    if (this.rooms.size < MAX_ROOMS) return true;

    let oldestCode: string | null = null;
    let oldestActivityMs = Infinity;
    for (const [code, room] of this.rooms.entries()) {
      if (room.mode === "attract") continue;
      if (this.countConnectedHumanSockets(room) > 0) continue;
      if (room.lastHumanActivityMs < oldestActivityMs) {
        oldestActivityMs = room.lastHumanActivityMs;
        oldestCode = code;
      }
    }

    if (oldestCode) {
      this.deleteRoom(oldestCode);
    }
    return this.rooms.size < MAX_ROOMS;
  }

  private deleteRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.rooms.delete(code);

    for (const [token, mapping] of this.tokenToPlayer.entries()) {
      if (mapping.roomCode === code) {
        this.tokenToPlayer.delete(token);
      }
    }
    for (const p of room.players) {
      this.lastReactAtByPlayer.delete(p.id);
    }
    for (const socket of Array.from(room.sockets)) {
      this.socketSessions.delete(socket);
      room.sockets.delete(socket);
      try {
        if (socket.readyState === WS_OPEN) {
          socket.close(1000, "Room closed");
        }
      } catch {
        // Ignore already-closed socket
      }
    }
  }

  private backfillDisconnectedPlayers(room: RoomState, nowMs: number): void {
    if (room.mode === "attract" || room.disconnectedAtMsByPlayer.size === 0) {
      return;
    }
    if (this.countConnectedHumanSockets(room) === 0) {
      return;
    }

    for (const [playerId, disconnectedAtMs] of room.disconnectedAtMsByPlayer.entries()) {
      if (nowMs - disconnectedAtMs < DISCONNECT_BOT_BACKFILL_MS) {
        continue;
      }
      room.disconnectedAtMsByPlayer.delete(playerId);
      const player = room.players.find((p) => p.id === playerId);
      if (!player || player.isBot || player.connected) {
        continue;
      }
      this.convertPlayerSeatToBot(room, player, nowMs);
    }
  }

  private convertPlayerSeatToBot(
    room: RoomState,
    player: PlayerState,
    nowMs: number
  ): void {
    const usedNames = new Set(room.players.map((p) => p.name));
    const usedPersonas = new Set(
      room.players
        .filter((p) => p.isBot && p.botPersona)
        .map((p) => p.botPersona!)
    );
    const profile =
      BOT_PROFILES.find(
        (b) => !usedPersonas.has(b.persona) && !usedNames.has(b.name)
      ) ??
      BOT_PROFILES.find((b) => !usedNames.has(b.name)) ??
      BOT_PROFILES[0];

    const wasHost = player.isHost;
    player.isBot = true;
    player.botPersona = profile.persona;
    player.name = usedNames.has(profile.name)
      ? `${profile.name} Bot`
      : profile.name;
    player.connected = true;
    player.isHost = false;

    for (const hung of Object.values(room.hooks)) {
      if (hung.playerId === player.id) {
        hung.playerName = player.name;
      }
    }

    if (wasHost) {
      const nextHost = room.players.find((p) => !p.isBot && p.connected);
      if (nextHost) {
        nextHost.isHost = true;
        for (const session of this.socketSessions.values()) {
          if (session.roomCode === room.code && session.playerId === nextHost.id) {
            session.isHost = true;
          }
        }
      }
    }

    for (const [token, mapping] of this.tokenToPlayer.entries()) {
      if (mapping.roomCode === room.code && mapping.playerId === player.id) {
        this.tokenToPlayer.delete(token);
      }
    }

    const botIndex = Math.max(0, room.players.filter((p) => p.isBot).length - 1);
    room.botMemories.set(
      player.id,
      createBotMemory(nowMs, botIndex, room.mode === "solo")
    );
  }

  private countConnectedHumanSockets(room: RoomState): number {
    let count = 0;
    for (const sock of room.sockets) {
      const session = this.socketSessions.get(sock);
      if (session && session.playerId !== null) {
        count += 1;
      }
    }
    return count;
  }

  private countRoomSpectators(room: RoomState): number {
    let count = 0;
    for (const sock of room.sockets) {
      const session = this.socketSessions.get(sock);
      if (session && session.playerId === null) {
        count += 1;
      }
    }
    return count;
  }

  private toRoomSnapshot(room: RoomState): RoomSnapshot {
    return {
      code: room.code,
      mode: room.mode,
      phase: room.phase,
      timeRemainingSec: Number(room.timeRemainingSec.toFixed(2)),
      matchDurationSec: room.matchDurationSec,
      solsticeRush: room.solsticeRush,
      topperUnlocked: room.topperUnlocked,
      topperClaimed: room.topperClaimed,
      outcome: room.outcome,
      topplerId: room.topplerId,
      winnerId: room.winnerId,
      lastPlacerId: room.lastPlacerId,
      physics: toPublicPhysicsState(room.physics),
      hooks: room.hooks,
      players: room.players,
      activeHazards: room.activeHazards,
    };
  }

  private sendToSocket(socket: SocketLike, msg: ServerMessage): void {
    if (socket.readyState !== WS_OPEN) return;
    try {
      socket.send(JSON.stringify(msg));
    } catch {
      // Socket closed mid-send; close handler will clean up
    }
  }

  private broadcastRoomState(room: RoomState, nowMs = Date.now()): void {
    if (room.phase !== "playing") {
      room.lastStaticBroadcastAtMs = nowMs;
    }
    if (room.sockets.size === 0) return;

    const payload = JSON.stringify({
      type: "state",
      tickSeq: this.tickSeq,
      serverTs: nowMs,
      room: this.toRoomSnapshot(room),
      telemetry: this.getTelemetry(),
    } satisfies ServerMessage);

    for (const socket of room.sockets) {
      if (socket.readyState === WS_OPEN) {
        try {
          socket.send(payload);
        } catch {
          // Ignore broken pipe
        }
      }
    }
  }

  private broadcastRoomEvent(room: RoomState, event: GameEvent): void {
    if (room.sockets.size === 0) return;
    const payload = JSON.stringify({
      type: "event",
      event,
    } satisfies ServerMessage);

    for (const socket of room.sockets) {
      if (socket.readyState === WS_OPEN) {
        try {
          socket.send(payload);
        } catch {
          // Ignore broken pipe
        }
      }
    }
  }

  private broadcastGlobalGallery(items: GallerySnapshot[]): void {
    const payload = JSON.stringify({
      type: "gallery_update",
      items,
    } satisfies ServerMessage);

    for (const socket of this.socketSessions.keys()) {
      if (socket.readyState === WS_OPEN) {
        try {
          socket.send(payload);
        } catch {
          // Ignore broken pipe
        }
      }
    }
  }
}

export const serverCore = new TipsyServerCore();
