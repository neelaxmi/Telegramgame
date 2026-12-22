
import { getFirestore, admin } from "./firebase.js";
import { verifyTelegramInitData } from "./auth.js";

const ACTIONS = new Set(["bootstrap", "leaderboard", "wallet", "walletHistory"]);
const jsonError = (res, status, error) => res.status(status).json({ ok: false, error });

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") return jsonError(res, 405, "POST required");
  const action = String(req.query?.action || req.body?.action || "bootstrap");
  if (!ACTIONS.has(action)) return jsonError(res, 400, "Unknown action");

  const identity = verifyTelegramInitData(
    req.headers["x-telegram-init-data"] || "", process.env.TELEGRAM_BOT_TOKEN
  ) || (process.env.ALLOW_DEMO_MODE === "true"
    ? { id: "local-demo-user", username: "demo", first_name: "Demo Player", last_name: "" }
    : null);
  if (!identity) return jsonError(res, 401, "Open this app through the Telegram bot. Authentication could not be verified.");

  try {
    const db = getFirestore();
    const playerRef = db.collection("players").doc(identity.id);
    if (action === "bootstrap") {
      await db.runTransaction(async tx => {
        const snap = await tx.get(playerRef);
        const now = admin.firestore.FieldValue.serverTimestamp();
        if (!snap.exists) {
          const walletRef = db.collection("wallets").doc(identity.id);
          tx.create(playerRef, {
            telegramId: identity.id, username: identity.username,
            displayName: [identity.first_name, identity.last_name].filter(Boolean).join(" ").slice(0, 80) || "Player",
            coins: 250, xp: 0, wins: 0, losses: 0, rating: 1000, createdAt: now, updatedAt: now
          });
          tx.create(walletRef, { playerId: identity.id, balance: 250, updatedAt: now });
          const ledgerRef = db.collection("walletTransactions").doc(`welcome_${identity.id}`);
          tx.create(ledgerRef, { playerId: identity.id, type: "CREDIT", amount: 250, reason: "Welcome bonus", idempotencyKey: `welcome_${identity.id}`, createdAt: now });
        } else {
          tx.set(playerRef, { username: identity.username, updatedAt: now }, { merge: true });
        }
      });
      const snap = await playerRef.get();
      const p = snap.data() || {};
      return res.status(200).json({ ok: true, player: {
        id: identity.id, nickname: p.displayName || identity.first_name,
        coins: Number(p.coins || 0), xp: Number(p.xp || 0), wins: Number(p.wins || 0),
        losses: Number(p.losses || 0), rating: Number(p.rating || 1000)
      }});
    }
    if (action === "leaderboard") {
      const rows = await db.collection("players").orderBy("xp", "desc").limit(50).get();
      return res.status(200).json({ ok: true, leaderboard: rows.docs.map((d, i) => ({
        rank: i + 1, playerId: d.id, nickname: d.get("displayName") || "Player",
        xp: Number(d.get("xp") || 0), wins: Number(d.get("wins") || 0), rating: Number(d.get("rating") || 1000)
      }))});
    }
    if (action === "wallet") {
      const [playerSnap, walletSnap] = await Promise.all([playerRef.get(), db.collection("wallets").doc(identity.id).get()]);
      if (!playerSnap.exists || !walletSnap.exists) return jsonError(res, 404, "Player wallet not found");
      return res.status(200).json({ ok: true, balance: Number(walletSnap.get("balance") || 0) });
    }
    const rows = await db.collection("walletTransactions").where("playerId", "==", identity.id)
      .orderBy("createdAt", "desc").limit(50).get();
    return res.status(200).json({ ok: true, transactions: rows.docs.map(d => {
      const v = d.data(); return { id: d.id, type: v.type, amount: v.amount, reason: v.reason,
        createdAt: v.createdAt?.toDate?.().toISOString?.() || null };
    })});
  } catch (error) {
    console.error("API failure:", error);
    return jsonError(res, 503, "Firebase backend unavailable or not configured.");
  }
}
