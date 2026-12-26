# Security Specification — FolioRoom Firestore Rules

## 1. Data Invariants

1. **Strict Ownership**: Every document under `/users/{userId}/...` belongs strictly to `request.auth.uid == userId`, with `request.auth.token.email_verified == true` for all write operations.
2. **Parent Existence (Master Gate)**: Every `fileMeta` and `comments` document can only be read or written if the parent `rooms/{roomId}` document exists and is owned by `userId`.
3. **Immutable Identity & Timestamps**: `ownerId`, `roomId`, `fileId`, and `createdAt` can never change on update. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
4. **Strict Keys & Size Boundaries**: Shadow/ghost keys are rejected via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update. Every string enforces explicit `.size()` constraints synchronized verbatim with `firebase-blueprint.json`.
5. **PII Isolation**: `authorEmail` inside `comments` is readable exclusively by the owning `userId` (`isOwner(userId)`), never exposed to other authenticated accounts.
6. **Path ID Poisoning Guard**: All document ID path variables (`userId`, `roomId`, `fileId`, `commentId`) are validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-document operations (`get`, `create`, `update`, `delete`).
7. **Secure List Queries**: Every `allow list` verifies `isOwner(userId)` and `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Cross-User Read (`GET /users/victimUid/rooms/r1` as `attackerUid`)** → `PERMISSION_DENIED` (fails `isOwner(userId)`).
2. **Unverified Email Write (`CREATE` room with `email_verified: false`)** → `PERMISSION_DENIED` (fails `isVerifiedOwner(userId)`).
3. **Identity Spoofing (`CREATE` room with `ownerId: "victimUid"`)** → `PERMISSION_DENIED` (`data.ownerId == request.auth.uid`).
4. **Shadow Field Injection (`CREATE` room with extra key `isAdmin: true`)** → `PERMISSION_DENIED` (`keys().hasOnly(...)`).
5. **Ghost Field Update (`UPDATE` room with `affectedKeys` containing `role`)** → `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)`).
6. **Immutable Owner Mutation (`UPDATE` room changing `ownerId`)** → `PERMISSION_DENIED` (`incoming().ownerId == existing().ownerId`).
7. **Forged Timestamp (`CREATE` room with `createdAt: "2020-01-01T00:00:00Z"`)** → `PERMISSION_DENIED` (`data.createdAt == request.time`).
8. **ID Poisoning (`CREATE` room with 300-char ID or `/` chars)** → `PERMISSION_DENIED` (`isValidId(roomId)`).
9. **Value Poisoning (`UPDATE` room title with 5000-char string or boolean)** → `PERMISSION_DENIED` (`isValidDealRoom`).
10. **Invalid Enum (`CREATE` fileMeta with `phase: "hacked"`)** → `PERMISSION_DENIED` (enum allowlist).
11. **Orphaned Subcollection Write (`CREATE` comment under nonexistent `roomId`)** → `PERMISSION_DENIED` (Master Gate `parentRoomExists`).
12. **Blanket List Scraping (`LIST /users/victimUid/rooms` as `attackerUid`)** → `PERMISSION_DENIED` (`isOwner(userId) && resource.data.ownerId == request.auth.uid`).

## 3. Red Team Audit Summary

- Shadow Update Test: PASS (`hasOnly` enforced on both create blueprint and every update action branch).
- Email Spoofing Test: PASS (`request.auth.token.email_verified == true` mandated on all writes).
- PII Blanket Test: PASS (strict `isOwner(userId)` on `get` and `list`, no blanket `isSignedIn()`).
- Query Trust Test: PASS (`allow list` checks `isOwner(userId) && resource.data.ownerId == request.auth.uid`).
- Value Poisoning Test: PASS (`isValid[Entity](incoming())` wraps every `allow update`).

## 4. Audit Log (`auditEvents`) Invariants

1. **Append-Only Immutability**: `allow update, delete: if false;` on `/rooms/{roomId}/auditEvents/{eventId}` prevents altering or erasing audit history.
2. **Actor Identity & Role Integrity**: `actorUid == request.auth.uid`, `actorEmail == userEmailLower()`, and `matchesActualRoomRole(getRoom(roomId), incoming().actorRole)` prevent impersonating another user or spoofing a higher role.
3. **Action-to-Role Authorization**: Only room members can log `room_visit` / `file_view`; only reviewers/owners can log `signoff_decision` / `status_change` / `comment_added` / `comment_resolved`; only room owners can log `file_uploaded` / `file_created` / `member_invited` / `member_removed`.
4. **Scoped Real-Time List Reads**: `allow list: if isRoomMember(roomId);` restricts live `onSnapshot` streams exclusively to current room collaborators (verified email for invited members, UID match for owner).

## 5. Templates & Room Briefing Invariants

1. **Private Room Templates**: `/users/{userId}/roomTemplates/{templateId}` is strictly readable, creatable, and deletable only by `request.auth.uid == userId`, with `ownerId == userId`, `createdAt == request.time`, bounded `phaseRules` (`<= 12`), and bounded `milestoneTitles` (`<= 15`).
2. **Optional Welcome Brief & Archive Fields**: `archived`, `welcomeMessage` (`<= 800`), `targetDate` (`<= 40`), `keyContactName` (`<= 120`), and `keyContactEmail` (`<= 180`) remain optional on `SharedDealRoom` so existing rooms remain valid without migration, and updates are allowlisted exclusively to room owners.


