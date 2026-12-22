
import { Room, Client } from "@colyseus/core";
import { Schema, type, ArraySchema } from "@colyseus/schema";
import { verifyInitData, type VerifiedTelegramUser } from "../telegramAuth.js";
import { settleVerifiedMatch } from "../economy.js";

class FighterState extends Schema {
  @type("string") userId = "";
  @type("string") nickname = "Fighter";
  @type("number") hp = 100;
  @type("number") energy = 100;
  @type("number") x = 0;
  @type("number") facing = 1;
  @type("boolean") blocking = false;
  @type("boolean") dodging = false;
  @type("boolean") connected = true;
}
class ArenaState extends Schema {
  @type("string") phase = "waiting";
  @type([FighterState]) players = new ArraySchema<FighterState>();
  @type("string") winner = "";
  @type("string") reason = "";
  @type("number") remainingMs = 180000;
}
type Fighter = {
  sessionId: string; user: VerifiedTelegramUser; state: FighterState;
  lastActionAt: number; lastNonce: number; lastInputAt: number; disconnectedAt: number; ready: boolean;
};
type Action = { action: "light" | "heavy" | "special" | "block" | "dodge" | "move" | "stop"; nonce: number; direction?: number };
const DAMAGE = { light: 9, heavy: 19, special: 28 } as const;
const COOLDOWN = { light: 420, heavy: 950, special: 1800 } as const;
const ENERGY = { light: 0, heavy: 18, special: 45 } as const;

/** Server owns movement, cooldowns, energy, damage, timeout and winner selection. */
export class BattleRoom extends Room<ArenaState> {
  maxClients = 2;
  private fighters = new Map<string, Fighter>();
  private finished = false;
  private startedAt = 0;
  private elapsedMs = 0;
  private matchId = "";

  onCreate() {
    this.setState(new ArenaState());
    this.onMessage("ready", (client) => {
      const fighter = this.fighters.get(client.sessionId);
      if (!fighter || this.state.phase !== "ready") return;
      fighter.ready = true;
      if (this.fighters.size === 2 && [...this.fighters.values()].every(x => x.ready)) {
        this.state.phase = "fighting";
        this.startedAt = Date.now();
      }
    });
    this.onMessage("action", (client, input: Action) => this.handleAction(client, input));
    this.onMessage("ping", client => client.send("pong", { at: Date.now() }));
    this.setSimulationInterval((dt) => this.tick(dt), 50);
    this.clock.setTimeout(() => {
      if (this.state.phase === "waiting" && !this.finished) this.disconnect();
    }, 60000);
  }

  async onAuth(_client: Client, options: { initData?: string }): Promise<VerifiedTelegramUser> {
    const user = verifyInitData(options?.initData);
    if (!user) throw new Error("Telegram authentication failed");
    return user;
  }

  onJoin(client: Client, _options: unknown, auth: VerifiedTelegramUser) {
    const existing = [...this.fighters.values()].find(f => f.user.id === auth.id);
    if (existing) {
      this.fighters.delete(existing.sessionId);
      existing.sessionId = client.sessionId;
      existing.state.connected = true;
      existing.disconnectedAt = 0;
      existing.lastNonce = 0;
      existing.lastInputAt = 0;
      this.fighters.set(client.sessionId, existing);
    } else {
      const state = new FighterState();
      state.userId = auth.id; state.nickname = auth.nickname;
      state.x = this.fighters.size === 0 ? -2.2 : 2.2;
      state.facing = this.fighters.size === 0 ? 1 : -1;
      this.state.players.push(state);
      this.fighters.set(client.sessionId, {
        sessionId: client.sessionId, user: auth, state, lastActionAt: 0,
        lastNonce: 0, lastInputAt: 0, disconnectedAt: 0, ready: false
      });
    }
    if (this.fighters.size === 2) this.state.phase = "ready";
  }

  onLeave(client: Client) {
    const f = this.fighters.get(client.sessionId);
    if (!f || this.finished) return;
    f.state.connected = false;
    f.state.blocking = false;
    f.disconnectedAt = Date.now();
    if (this.state.phase !== "fighting") {
      this.clock.setTimeout(() => {
        if (!f.state.connected && !this.finished) this.disconnect();
      }, 15000);
      return;
    }
    this.clock.setTimeout(() => {
      if (!this.finished && !f.state.connected) {
        const opponent = [...this.fighters.values()].find(x => x.user.id !== f.user.id);
        this.finish(opponent?.user.id || "", "disconnect");
      }
    }, 15000);
  }

  private handleAction(client: Client, input: Action) {
    if (this.finished || this.state.phase !== "fighting") return;
    const actor = this.fighters.get(client.sessionId);
    if (!actor || !input || !Number.isSafeInteger(input.nonce) || input.nonce <= actor.lastNonce) return;
    actor.lastNonce = input.nonce;
    const now = Date.now();
    if (now - actor.lastInputAt < 25) return;
    actor.lastInputAt = now;
    const target = [...this.fighters.values()].find(f => f.user.id !== actor.user.id);
    if (!target || !target.state.connected) return;

    if (input.action === "move" || input.action === "stop") {
      const direction = input.action === "stop" ? 0 : Math.max(-1, Math.min(1, Number(input.direction) || 0));
      actor.state.x = Math.max(-4.5, Math.min(4.5, actor.state.x + direction * 0.22));
      actor.state.facing = target.state.x >= actor.state.x ? 1 : -1;
      actor.state.blocking = false;
      return;
    }
    if (input.action === "block") {
      actor.state.blocking = true;
      actor.state.dodging = false;
      actor.lastActionAt = now;
      return;
    }
    if (input.action === "dodge") {
      if (now - actor.lastActionAt < 250) return;
      actor.state.dodging = true;
      actor.state.blocking = false;
      actor.state.x = Math.max(-4.5, Math.min(4.5, actor.state.x - actor.state.facing * 0.8));
      actor.state.energy = Math.max(0, actor.state.energy - 8);
      actor.lastActionAt = now;
      this.clock.setTimeout(() => { actor.state.dodging = false; }, 350);
      return;
    }
    if (!["light", "heavy", "special"].includes(input.action)) return;
    const move = input.action as keyof typeof DAMAGE;
    if (now - actor.lastActionAt < COOLDOWN[move]) {
      client.send("rejected", { reason: "Attack cooldown" }); return;
    }
    if (actor.state.energy < ENERGY[move]) {
      client.send("rejected", { reason: "Not enough energy" }); return;
    }
    actor.lastActionAt = now;
    actor.state.energy -= ENERGY[move];
    actor.state.blocking = false;
    const inRange = Math.abs(actor.state.x - target.state.x) <= (move === "special" ? 3.2 : 2.5);
    let damage = inRange && !target.state.dodging ? DAMAGE[move] : 0;
    if (target.state.blocking) damage = Math.ceil(damage * 0.25);
    target.state.hp = Math.max(0, target.state.hp - damage);
    this.broadcast("combatEvent", { attackerId: actor.user.id, targetId: target.user.id, action: move, damage, targetHp: target.state.hp });
    if (target.state.hp <= 0) this.finish(actor.user.id, "knockout");
  }

  private tick(deltaMs: number) {
    if (this.finished || this.state.phase !== "fighting") return;
    this.elapsedMs += deltaMs;
    this.state.remainingMs = Math.max(0, 180000 - this.elapsedMs);
    for (const f of this.fighters.values()) {
      f.state.energy = Math.min(100, f.state.energy + deltaMs * 0.012);
      if (!f.state.blocking) f.state.facing = [...this.fighters.values()].find(x => x !== f)?.state.x! >= f.state.x ? 1 : -1;
    }
    if (this.state.remainingMs <= 0) {
      const list = [...this.fighters.values()];
      const winner = list[0].state.hp === list[1].state.hp ? "" :
        (list[0].state.hp > list[1].state.hp ? list[0].user.id : list[1].user.id);
      this.finish(winner, winner ? "timeout_health" : "draw");
    }
  }

  private finish(winnerId: string, reason: string) {
    if (this.finished) return;
    this.finished = true;
    this.state.phase = "finished";
    this.state.winner = winnerId;
    this.state.reason = reason;
    const playerIds = [...this.fighters.values()].map(f => f.user.id);
    this.matchId = `${this.roomId}_${this.startedAt || Date.now()}`;
    this.broadcast("matchFinished", { winnerId, reason, roomId: this.roomId });
    if (winnerId && playerIds.length === 2) {
      void settleVerifiedMatch({ matchId: this.matchId, roomId: this.roomId, winnerId, playerIds, reason, durationMs: this.elapsedMs })
        .catch(error => console.error("Match settlement failed; manual reconciliation required:", error));
    }
  }
}
