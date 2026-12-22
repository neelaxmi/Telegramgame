import "dotenv/config";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { BattleRoom } from "./rooms/BattleRoom.js";
import { getFirestore, getRealtimeDatabase } from "./firebase.js";

const port = Number(process.env.PORT || 2567);
try {
  getFirestore();
  getRealtimeDatabase();
  console.log("Firebase Admin connected (Firestore + Realtime Database).");
} catch (error) {
  console.warn("Firebase is not ready; persistent game services are disabled:", error instanceof Error ? error.message : error);
}

const gameServer = new Server({ transport: new WebSocketTransport({ port }) });
gameServer.define("ranked_duel", BattleRoom);
gameServer.define("casual_duel", BattleRoom);
await gameServer.listen(port);
console.log(`Crypto Battle Arena Colyseus server listening on port ${port}`);
