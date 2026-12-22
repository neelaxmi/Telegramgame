
import { admin, getFirestore } from "./firebase.js";
import type { Transaction } from "firebase-admin/firestore";

export async function settleVerifiedMatch(input: {
  matchId: string; roomId: string; winnerId: string; playerIds: string[];
  reason: string; durationMs: number;
}) {
  if (input.playerIds.length !== 2 || !input.matchId || !input.winnerId) return;
  const db = getFirestore();
  const matchRef = db.collection("matches").doc(input.matchId);
  const now = admin.firestore.FieldValue.serverTimestamp();
  await db.runTransaction(async (tx: Transaction) => {
    const match = await tx.get(matchRef);
    if (match.exists) return;
    const refs = input.playerIds.map(id => ({
      player: db.collection("players").doc(id),
      wallet: db.collection("wallets").doc(id),
      ledger: db.collection("walletTransactions").doc(`match_${input.matchId}_${id}`)
    }));
    const snapshots = await Promise.all(refs.flatMap(r => [tx.get(r.player), tx.get(r.wallet)]));
    const winnerIndex = input.playerIds.indexOf(input.winnerId);
    for (let i = 0; i < refs.length; i++) {
      const playerSnap = snapshots[i * 2];
      const walletSnap = snapshots[i * 2 + 1];
      if (!playerSnap.exists || !walletSnap.exists) throw new Error(`Missing player wallet: ${input.playerIds[i]}`);
      const won = i === winnerIndex;
      const xp = won ? 30 : 10;
      const coins = won ? 20 : 5;
      const balance = Number(walletSnap.get("balance") || 0);
      tx.update(refs[i].wallet, { balance: balance + coins, updatedAt: now });
      tx.update(refs[i].player, {
        coins: balance + coins,
        xp: admin.firestore.FieldValue.increment(xp),
        wins: admin.firestore.FieldValue.increment(won ? 1 : 0),
        losses: admin.firestore.FieldValue.increment(won ? 0 : 1),
        updatedAt: now
      });
      tx.create(refs[i].ledger, {
        playerId: input.playerIds[i], type: "CREDIT", amount: coins,
        reason: "Verified PvP match reward", matchId: input.matchId,
        idempotencyKey: `match_${input.matchId}_${input.playerIds[i]}`, createdAt: now
      });
    }
    tx.create(matchRef, { ...input, status: "verified", createdAt: now, settledAt: now });
  });
}
