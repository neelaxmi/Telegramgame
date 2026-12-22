
import { getFirestore } from "./firebase.js";

async function telegram(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram bot is not configured");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || "Telegram API request failed");
  return result;
}
async function send(chatId, text, replyMarkup) {
  return telegram("sendMessage", { chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
}
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers["x-telegram-bot-api-secret-token"] !== secret) return res.status(401).json({ ok: false });
  try {
    const update = req.body || {};
    const msg = update.message;
    if (!msg?.chat?.id || typeof msg.text !== "string") return res.status(200).json({ ok: true });
    const chatId = msg.chat.id;
    const command = msg.text.trim().split(/\s+/, 1)[0].split("@")[0].toLowerCase();
    const appUrl = process.env.TELEGRAM_MINI_APP_URL || "";
    const db = getFirestore();
    const telegramId = String(msg.from?.id || "");
    const playerRef = telegramId ? db.collection("players").doc(telegramId) : null;

    if (command === "/start" || command === "/play") {
      const keyboard = appUrl ? { inline_keyboard: [[{ text: "⚔️ Open Crypto Battle Arena", web_app: { url: appUrl } }]] } : undefined;
      await send(chatId, "Welcome to Crypto Battle Arena! Battle using virtual coins, practise your skills and climb the leaderboard.", keyboard);
    } else if (command === "/help") {
      await send(chatId, "/start — launch the arena\n/profile — player profile\n/balance — virtual coin balance\n/leaderboard — top players\n/play — open the game\n/tournaments — tournament status\n/giveaways — giveaway status");
    } else if (command === "/profile" || command === "/balance") {
      if (!playerRef) return res.status(200).json({ ok: true });
      const [p, w] = await Promise.all([playerRef.get(), db.collection("wallets").doc(telegramId).get()]);
      if (!p.exists) await send(chatId, "Open the Mini App once to create your player profile.");
      else await send(chatId, `${p.get("displayName") || "Player"}\nXP: ${Number(p.get("xp") || 0)}\nWins: ${Number(p.get("wins") || 0)}\nLosses: ${Number(p.get("losses") || 0)}\nVirtual coins: ${Number(w.get("balance") || 0)}`);
    } else if (command === "/leaderboard") {
      const snap = await db.collection("players").orderBy("xp", "desc").limit(10).get();
      const lines = snap.docs.map((d, i) => `${i + 1}. ${d.get("displayName") || "Player"} — ${Number(d.get("xp") || 0)} XP`);
      await send(chatId, lines.length ? `🏆 TOP PLAYERS\n${lines.join("\n")}` : "No ranked players yet.");
    } else if (command === "/tournaments") {
      const snap = await db.collection("tournaments").where("status", "in", ["open", "registration", "active"]).limit(10).get();
      await send(chatId, snap.empty ? "There are no open tournaments right now." : "🏆 TOURNAMENTS\n" + snap.docs.map(d => `• ${d.get("title") || d.id} — ${d.get("status")}`).join("\n"));
    } else if (command === "/giveaways") {
      const snap = await db.collection("giveaways").where("status", "==", "open").limit(10).get();
      await send(chatId, snap.empty ? "There are no active giveaways right now." : "🎁 GIVEAWAYS\n" + snap.docs.map(d => `• ${d.get("title") || d.id}`).join("\n"));
    } else {
      await send(chatId, "Unknown command. Send /help to see available commands.");
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return res.status(200).json({ ok: true }); // avoid Telegram retry storms; inspect server logs
  }
}
