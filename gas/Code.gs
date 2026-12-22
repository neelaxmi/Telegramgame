
/**
 * Optional notification-only automation.
 * Game state, player identity, wallet balances and match outcomes belong to trusted backend services.
 * Script Properties: API_SECRET, TELEGRAM_BOT_TOKEN (optional), ADMIN_CHAT_ID.
 */
function doGet() {
  return json_({ ok: true, service: "Crypto Battle Arena notifications", status: "ready" });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const props = PropertiesService.getScriptProperties();
    const expected = props.getProperty("API_SECRET");
    if (!expected || !body.secret || !constantTimeEquals_(String(body.secret), expected)) {
      return json_({ ok: false, error: "Unauthorized" });
    }
    const allowed = ["admin_alert", "tournament_reminder", "giveaway_announcement"];
    if (!allowed.includes(body.action)) return json_({ ok: false, error: "Unsupported notification action" });
    const message = String(body.message || "").trim().slice(0, 3500);
    if (!message) return json_({ ok: false, error: "Message is required" });
    const chatId = String(body.chatId || props.getProperty("ADMIN_CHAT_ID") || "");
    if (!chatId) return json_({ ok: false, error: "ADMIN_CHAT_ID is not configured" });
    const token = props.getProperty("TELEGRAM_BOT_TOKEN");
    if (!token) return json_({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" });
    const response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "post", contentType: "application/json",
      payload: JSON.stringify({ chat_id: chatId, text: message }),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    return json_({ ok: status >= 200 && status < 300, telegramStatus: status });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message || error) });
  }
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
