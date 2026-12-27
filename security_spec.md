# CipherBox Cross-Device Encrypted Sync — Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}/vaultMeta/{metaId}` and `/users/{userId}/entries/{entryId}` is readable, writable, and deletable strictly when `request.auth != null`, `request.auth.uid == userId`, and `ownerId == request.auth.uid`.
2. **Verified Identity for Writes**: All `create`, `update`, and `delete` operations require `request.auth.token.email_verified == true`.
3. **Zero-Knowledge Ciphertext Only**: No plaintext usernames, passwords, old passwords, security questions, URLs, or notes are ever stored in Firestore. Every credential entry and settings object is encrypted client-side using `AES-256-GCM` before upload.
4. **Master Gate**: Every `EncryptedEntry` requires an existing parent `/users/{userId}/vaultMeta/primary` document whose `vaultId` matches the entry's `vaultId`.
5. **Immutable Identity & Creation Timestamps**: `ownerId` and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
6. **Strict Schema & Volumetric Bounds**: Allowed keys are enforced via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update. All strings have explicit `.size()` caps and document IDs match `^[a-zA-Z0-9_\-]+$`.
7. **Monotonic Revision Integrity**: On `EncryptedEntry` update, `revision` must be an integer `>= existing().revision`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user read**: Authenticated user `uid_B` attempts `get` on `/users/uid_A/entries/entry1`.
2. **Cross-user list**: Authenticated user `uid_B` attempts `list` on `/users/uid_A/entries`.
3. **Unauthenticated access**: Unauthenticated caller attempts `get`/`create` on `/users/uid_A/vaultMeta/primary`.
4. **Unverified email write**: Authenticated user with `email_verified: false` attempts `create` on `/users/uid_A/vaultMeta/primary`.
5. **Identity spoofing**: User `uid_A` creates entry under `/users/uid_A/entries/e1` with `ownerId: "uid_B"`.
6. **Orphaned entry creation**: User `uid_A` creates entry without an existing `/users/uid_A/vaultMeta/primary` document (or mismatched `vaultId`).
7. **Shadow ghost field**: User `uid_A` adds `"isAdmin": true` or `"plaintextPassword": "secret"` on create or update.
8. **Weak KDF downgrade**: User `uid_A` sets `iterations: 1000` or `cipher: "AES-128-CBC"` in `vaultMeta/primary`.
9. **ID poisoning**: User `uid_A` attempts `create` with a 200-char or invalid-character document ID (`../admin`).
10. **Payload exhaustion**: User `uid_A` uploads a 200KB `ciphertext` string exceeding the 65536-byte limit.
11. **Timestamp spoofing**: User `uid_A` sets `createdAt` or `updatedAt` to a client timestamp instead of `request.time`.
12. **Immutable field tampering / revision rollback**: User `uid_A` attempts to change `ownerId` or lower `revision` during an update.
