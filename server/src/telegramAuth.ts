
import crypto from "node:crypto";

export type VerifiedTelegramUser = { id: string; username: string; nickname: string };

export function verifyInitData(initData: unknown, botToken = process.env.TELEGRAM_BOT_TOKEN): VerifiedTelegramUser | null {
  if (typeof initData !== "string" || !initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  params.delete("hash");
  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  const maxAge = Number(process.env.TELEGRAM_INITDATA_MAX_AGE_SECONDS || 3600);
  if (!Number.isSafeInteger(authDate) || authDate > now + 30 || now - authDate > maxAge) return null;
  const data = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`).join("\\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(data).digest("hex");
  const actual = Buffer.from(hash, "hex");
  const digest = Buffer.from(expected, "hex");
  if (actual.length !== digest.length || !crypto.timingSafeEqual(actual, digest)) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0) return null;
    return {
      id: String(user.id),
      username: typeof user.username === "string" ? user.username.slice(0, 64) : "",
      nickname: [user.first_name, user.last_name].filter(x => typeof x === "string").join(" ").slice(0, 48) || "Player"
    };
  } catch { return null; }
}
