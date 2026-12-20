# KaamSetu Firestore Security Specification (Admin RBAC + Subscriptions + Analytics)

## 1. Data Invariants
- **Admin Authority (`isAdmin()`)**: Only email-verified bootstrapped owner (`myuniverse1008@gmail.com`) or users explicitly listed in `/admins/{uid}` can write `/schemes`, `/scheme_vectors`, `/sync_meta`, `/app_config`, `/admins`, or read/list all `/user_analytics` and `/billing_ledger`.
- **Citizen Isolation**: Regular authenticated verified users can only access their own `/users/{uid}/sessions/*`, `/users/{uid}/subscription/current`, `/user_analytics/{uid}`, and their own `/billing_ledger/{txId}` records.
- **No PII Storage**: Neither `/user_analytics` nor `/users/{uid}/sessions` ever stores Aadhaar numbers, bank account numbers, PAN, OTPs, phone numbers, or raw document images.
- **Immutability & Timestamps**: `ownerId`, `createdAt`, `txId`, and `id` are immutable after creation; `createdAt` and `updatedAt` MUST equal `request.time`.
- **Append-Only Billing Ledger**: Users cannot update or delete `/billing_ledger/{txId}` records; only `isAdmin()` may update a ledger entry's status (e.g. `refunded`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated admin read**: `auth = null` attempting `list` on `/user_analytics` or `/billing_ledger`.
2. **Email spoofing without verification**: `auth.token.email = "myuniverse1008@gmail.com"` with `email_verified = false` attempting write to `/app_config/monetization`.
3. **Self-assigned admin escalation**: Regular user attempting `create` on `/admins/{ownUid}`.
4. **Citizen scheme catalog tampering**: Non-admin verified user attempting `create`/`update` on `/schemes/pm_kisan` or `/sync_meta/catalog`.
5. **Citizen monetization price tampering**: Non-admin user attempting `update` on `/app_config/monetization` to set `plusPriceInr: 0`.
6. **Cross-user analytics scraping**: Non-admin user `u1` attempting `get` or `list` on `/user_analytics` or `/user_analytics/u2`.
7. **Cross-user subscription tampering**: Non-admin user `u1` attempting `get` or `update` on `/users/u2/subscription/current`.
8. **Shadow field injection**: Including `{ isAdmin: true, role: "owner" }` in `/user_analytics/{uid}` or `/users/{uid}/subscription/current`.
9. **Billing ledger forgery / deletion**: User attempting to `delete` or `update` an existing `/billing_ledger/{txId}`, or creating one with `ownerId != request.auth.uid`.
10. **ID poisoning**: Document ID longer than 128 chars or containing invalid characters (`"../admins"`).
11. **Oversized Denial-of-Wallet payload**: `displayLabel` > 80 chars or `lastSchemeName` > 160 chars or negative `amountInr`.
12. **Client timestamp forgery**: Sending a backdated `createdAt` or `updatedAt` instead of `request.time`.
