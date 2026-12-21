# Security Specification — Vesper Academy

## 1. Data Invariants
1. **Default-Locked Content**: Every video stream requires an authenticated, email-verified client session whose normalized email is explicitly unlocked globally or for that specific `videoId`.
2. **Zero Stream URL Leakage**: Public endpoints (`GET /api/courses`) and Firestore `/courses/{courseId}` never store or return private video URLs, HLS origins, or storage keys.
3. **Single-Email Binding**: Playback tokens are signed with HMAC-SHA256 and bound to `videoId`, `clientId`, `email`, `sessionId`, and `accessVersion`. Revoking access bumps `accessVersion`, invalidating already-issued tokens immediately.
4. **Admin Isolation**: Hidden `/@admin` routes and `/api/admin/*` endpoints require a verified server-side admin session created via `scrypt` hashed password (or `process.env.ADMIN_PASSWORD` override) with brute-force rate limiting.
5. **PII Isolation**: Client emails in Firestore `/users/{userId}` and `/clients/{clientId}` are readable only by the owning verified email or an admin.

## 2. Adversarial Scenarios Verified
1. Anonymous user requests `POST /api/videos/:id/playback-token` -> `401 Unauthorized`.
2. Authenticated unapproved email requests playback token -> `403 Forbidden`.
3. Approved client requests playback token for an un-unlocked video -> `403 Forbidden`.
4. Client uses expired or tampered HMAC token on `GET /api/stream/:videoId` -> `403 Forbidden`.
5. Client continues streaming after admin revokes access (`accessVersion` mismatch) -> `403 Forbidden`.
6. Brute-force admin password attempts (>5 in 15 min) -> `429 Too Many Requests`.
7. Second attempt to call `POST /api/admin/setup` after password is claimed -> `403 Forbidden`.
8. Path traversal attempt in `/api/media/thumb/../../store.json` -> `400/404 Rejected`.
9. Unauthenticated Firestore write to `/courses/{id}` or `/clients/{id}` -> `PERMISSION_DENIED`.
10. Unverified email (`email_verified: false`) attempting admin escalation -> `PERMISSION_DENIED`.
11. Shadow field injection (`isAdmin: true`, `isGloballyUnlocked: true`) in `/users/{userId}` -> `PERMISSION_DENIED`.
12. Cross-user profile read (`users/otherUid`) -> `PERMISSION_DENIED`.
