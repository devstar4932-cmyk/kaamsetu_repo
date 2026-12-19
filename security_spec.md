# KaamSetu Firestore Security Specification

## 1. Data Invariants
- Every document in `/users/{userId}/sessions/{sessionId}` MUST belong to the authenticated, email-verified user (`request.auth.uid == userId && data.ownerId == request.auth.uid`).
- No Aadhaar numbers, bank numbers, OTPs, or raw uploaded document files are ever stored in Firestore.
- `ownerId`, `schemeId`, and `createdAt` are immutable after creation.
- `createdAt` (on create) and `updatedAt` (on create/update) MUST equal `request.time`.
- Every string field enforces strict `.size()` bounds and regex validation; `answers` map is bounded to `<= 20` keys.
- Once `status` reaches terminal state `'ready_to_submit'`, it cannot be mutated further except by deleting and starting a new check.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: `auth = null` attempting `get`/`create` on `/users/u1/sessions/pm_kisan`.
2. **Unverified email spoofing**: `auth.uid = "u1"`, `email_verified = false` attempting write.
3. **Cross-user read**: `auth.uid = "u2"` attempting `get` or `list` on `/users/u1/sessions/pm_kisan`.
4. **Owner spoofing on create**: `auth.uid = "u1"` writing `{ ownerId: "u2", ... }` to `/users/u1/sessions/pm_kisan`.
5. **Shadow field injection**: Including ghost field `{ isVerified: true, role: "admin" }` on create or update.
6. **ID poisoning**: Document ID longer than 128 chars or containing invalid characters (`"../../admin"`).
7. **Denial-of-Wallet oversized string**: `docSummary` with 5,000 characters (`> 400`).
8. **Invalid enum value**: `status: "approved_by_govt"` (not in `['in_progress', 'ready_to_submit']`).
9. **Client timestamp forgery**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable field tampering**: Changing `ownerId`, `schemeId`, or `createdAt` during `update`.
11. **Terminal state mutation**: Updating a session whose existing `status == 'ready_to_submit'`.
12. **Type poisoning on whitelisted key**: Updating `readyCount: "ten"` (string instead of int) or `docConfirmed: "yes"`.
