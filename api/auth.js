
import crypto from "node:crypto";

export function verifyTelegramInitData(initData, botToken, maxAgeSeconds = 3600) {
  if (typeof initData !== "string" || !initData || !botToken) return null;
  let params;
  try { params = new URLSearchParams(initData); } catch { return null; }
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  params.delete("hash");
  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > now + 30 || now - authDate > maxAgeSeconds) return null;
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(check).digest("hex");
  const actual = Buffer.from(hash, "hex");
  const calculated = Buffer.from(expected, "hex");
  if (actual.length !== calculated.length || !crypto.timingSafeEqual(actual, calculated)) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0) return null;
    return {
      id: String(user.id),
      username: typeof user.username === "string" ? user.username.slice(0, 64) : "",
      first_name: typeof user.first_name === "string" ? user.first_name.slice(0, 64) : "Player",
      last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 64) : ""
    };
  } catch { return null; }
}
