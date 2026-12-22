# Firestore data model

All authoritative writes go through Firebase Admin SDK in Vercel or the trusted Colyseus server. Browser Firestore access is denied by `firestore.rules`.

## Implemented collections

### `players/{telegramUserId}`
Public-ish profile summary: `telegramId`, `username`, `displayName`, `coins`, `xp`, `wins`, `losses`, `rating`, `createdAt`, `updatedAt`.

### `wallets/{telegramUserId}`
Authoritative virtual balance: `playerId`, `balance`, `updatedAt`.

### `walletTransactions/{transactionId}`
Append-only ledger: `playerId`, `type`, signed/positive `amount` (type indicates credit/debit), `reason`, `idempotencyKey`, optional `matchId`, `createdAt`. The welcome grant and PvP rewards use deterministic document IDs to prevent duplicate credit.

### `matches/{matchId}`
Server-settled PvP result with room, winner, two player IDs, result reason, duration, status and timestamps. The current settlement implementation records decisive wins; draws/aborted matches still need a dedicated persistence path.

## Reserved / planned collections

- `matchmaking/{ticketId}` — queue tickets, rank band, region and expiry.
- `tournaments/{tournamentId}` — schedule, status, rules and prize configuration.
- `tournaments/{tournamentId}/entries/{telegramUserId}` — registrations and bracket state.
- `tournamentMatches/{matchId}` — scheduled bracket matches and verified outcomes.
- `challenges/{challengeId}` — private/prize challenge lifecycle and escrow state.
- `giveaways/{giveawayId}` — rules, prize description, winner count, status and draw metadata.
- `giveaways/{giveawayId}/entries/{telegramUserId}` — eligible entries.
- `giveawayWinners/{winnerId}` — immutable winner records.
- `adminRoles/{telegramUserId}` — server-managed roles; no browser-supplied admin flag.
- `adminAuditLogs/{eventId}` — administrative and economy audit events.

These reserved collections do not imply that the corresponding workflows are implemented yet.

## Realtime Database

RTDB is initialized by the Colyseus server but presence is not yet wired. Planned paths:

- `/presence/{telegramUserId}` — connection state, last-seen timestamp and active room ID.
- `/rooms/{roomId}/status` — non-sensitive room status.

Do not store wallet balances or authoritative match outcomes in RTDB.

## Security invariants

1. Firestore and RTDB client rules deny all direct access by default.
2. Never ship service-account credentials to the browser, Telegram Mini App or public repository.
3. Verify Telegram `initData` on trusted entry points; never accept a client-submitted Telegram ID as proof of identity.
4. A match result is written only by the authoritative Colyseus server after server-side simulation.
5. Wallet balance changes and their unique ledger entries must commit in one Firestore transaction.
6. Never accept coin/XP amounts, winners or match results from the client.
7. Real-money, crypto deposits/withdrawals and cash-prize features remain disabled pending legal, provider and security approval.
