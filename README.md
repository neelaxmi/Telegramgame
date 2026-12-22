# Crypto Battle Arena — hardened MVP foundation

This repository preserves the uploaded React/Vite + Babylon.js frontend and adds trusted backend foundations. It is **not yet a complete launch-ready game**. In particular, the frontend's current battle screen is still a local CPU practice prototype; it does not connect to the Colyseus room yet.

## Current implementation status

| Feature | Status | Notes |
|---|---|---|
| React + Vite dashboard | Partial | Existing responsive dashboard retained |
| Babylon.js arena | Partial | Procedural placeholder fighters and arena retained |
| Telegram Mini App API authentication | Implemented | HMAC verified on Vercel; 1-hour freshness default |
| Colyseus Telegram authentication | Implemented | `onAuth` verifies `initData`; identity is not read from room options |
| Server-authoritative combat simulation | Partial | Server owns movement, energy, cooldowns, damage, block/dodge and timeout |
| Matchmaking / quick match queue | Not implemented | Rooms can be joined by room ID; no queue allocator yet |
| Private room codes / access control | Not implemented | Needs invitation-code service and authorization checks |
| Verified match reward ledger | Partial | Atomic Firestore settlement implemented for decisive PvP results |
| Player bootstrap / wallet / history | Implemented | Welcome grant is idempotent; all writes are server-side |
| Ranked rating / seasons | Not implemented | Leaderboard is XP-based only |
| Practice mode | Partial | Local CPU practice, explicitly gives no rewards |
| Survival mode | Not implemented | |
| Weekly / monthly tournaments | Not implemented | Bot can list tournament docs already created |
| Prize Challenges | Not implemented | No contribution escrow or payout flow |
| Giveaways / winner draw | Not implemented | Bot can list open giveaway docs; admin creation/draw APIs absent |
| Admin dashboard / RBAC | Not implemented | Do not expose admin operations |
| Telegram bot commands | Partial | `/start`, `/help`, `/profile`, `/balance`, `/leaderboard`, `/play`, `/tournaments`, `/giveaways` |
| GAS automation | Partial | Notification-only endpoint; not authoritative game storage |
| Firebase security rules | Implemented baseline | Browser reads/writes denied; Admin SDK bypasses rules |
| Real-money / crypto transfers | Disabled | Virtual coins only |

Do not describe the project as a complete multiplayer game until the frontend Colyseus client, queue/private-room workflows, remaining game modes, tournament/challenge/giveaway administration, and end-to-end tests are completed.

## Architecture

- `src/` — React/Vite UI and Babylon.js procedural arena.
- `api/` — Vercel HTTP functions, Telegram Mini App verification, Firebase Admin access, Telegram webhook.
- `server/` — self-hosted Colyseus WebSocket server, verified Telegram room auth, server-owned combat state, match settlement.
- `database/` — Firestore model documentation.
- `gas/` — optional notification-only Google Apps Script.
- `firestore.rules`, `database.rules.json` — deny-all client security rules.
- `firestore.indexes.json` — indexes used by wallet history and Telegram list commands.

## Local development

### Web application and Vercel API

1. Install Node.js 20+.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` for local Vercel dev, or configure the variables in Vercel.
4. Run `npm run dev` for the Vite frontend. The Vite dev server alone does not execute Vercel functions; use `vercel dev` to test `/api/*` locally.
5. `npm run build` builds the frontend.

### Colyseus server

```bash
cd server
npm install
cp .env.example .env
npm run dev
```

The server listens on `PORT` (default `2567`). Deploy it to a persistent Node.js host with WebSocket support. Vercel Functions are not the Colyseus WebSocket host.

The room name is `ranked_duel` or `casual_duel`. The room's `onAuth` expects `options.initData` containing Telegram WebApp `initData`. A client must pass the actual raw `Telegram.WebApp.initData` when joining; never pass a user ID as identity.

### Firebase

1. Create Firestore and Realtime Database.
2. Put a service-account JSON string and exact RTDB URL in server-side environment variables.
3. Deploy rules and indexes:

```bash
firebase use --add
firebase deploy --only firestore:rules,firestore:indexes,database
```

All browser reads and writes are denied by default. Trusted API/server code uses Firebase Admin. Do not loosen rules to let the browser edit balances.

## Environment variables

### Vercel API

- `TELEGRAM_BOT_TOKEN` — BotFather token, server-side only.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — complete service account JSON, server-side only.
- `FIREBASE_DATABASE_URL` — Firebase RTDB URL.
- `ALLOW_DEMO_MODE` — set `false` in production; `true` only for isolated local preview.
- `TELEGRAM_INITDATA_MAX_AGE_SECONDS` — optional, defaults to 3600.
- `TELEGRAM_WEBHOOK_SECRET` — random secret used by Telegram webhook header.
- `TELEGRAM_MINI_APP_URL` — deployed HTTPS Mini App URL.

### Colyseus server

- `PORT`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_INITDATA_MAX_AGE_SECONDS`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `FIREBASE_DATABASE_URL`

Never use `VITE_` prefixes for secrets. The browser only receives public configuration such as the future Colyseus WebSocket URL.

## Telegram bot webhook

Deploy the Vercel project, then set the webhook URL to:

`https://YOUR-VERCEL-DOMAIN/api/telegram-webhook`

Configure Telegram's `secret_token` to the same value as `TELEGRAM_WEBHOOK_SECRET`. Example:

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://YOUR-VERCEL-DOMAIN/api/telegram-webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

The webhook validates `X-Telegram-Bot-Api-Secret-Token`. The `/start` and `/play` commands show a Mini App button when `TELEGRAM_MINI_APP_URL` is set.

## API endpoints

All API requests use POST and send raw Telegram `initData` in `X-Telegram-Init-Data`.

- `/api/bootstrap` — create/read player and welcome wallet ledger entry.
- `/api/leaderboard` — top 50 players by XP.
- `/api/wallet` — current virtual coin balance.
- `/api/walletHistory` — latest 50 ledger entries.
- `/api/telegram-webhook` — Telegram bot webhook; uses Telegram's secret-token header instead of Mini App initData.

Client-submitted match results are not accepted. Match rewards are invoked only by the trusted Colyseus room after server-side winner determination.

## Firestore collections

The MVP currently uses `players`, `wallets`, `walletTransactions`, and `matches`. The schema document also reserves `tournaments`, nested tournament entries, `giveaways`, nested giveaway entries, `adminRoles`, and `auditLogs`. Reserved collections do not imply that their workflows are implemented.

Every coin change must update the wallet and create its immutable ledger entry in one Firestore transaction. The welcome grant uses a deterministic document ID. PvP settlement uses match/player-derived deterministic ledger IDs and a match document as an idempotency guard.

## Google Apps Script

GAS is optional notification automation only. Set Script Properties:
- `API_SECRET`
- `TELEGRAM_BOT_TOKEN`
- `ADMIN_CHAT_ID`

Deploy as a web app and keep the deployment URL and secret private. Supported actions: `admin_alert`, `tournament_reminder`, `giveaway_announcement`. GAS does not create players, change wallets, or determine match outcomes.

## Verification limits

The uploaded archive was inspected and the source was updated. Dependency installation could not complete in the execution environment (npm install timed out), so frontend production build and Colyseus TypeScript build could not be run here. Firebase, Telegram, live WebSocket authentication, transaction concurrency, and deployment require your credentials and deployed infrastructure and remain unverified. Review `IMPLEMENTATION_STATUS.md` before deployment.
