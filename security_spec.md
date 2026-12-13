# LedgerLens Firestore Security Specification

## 1. Data Invariants
1. All user data (profiles, templates, quick-add presets, scanned documents, and file chunks) is strictly isolated under `/users/{userId}` and requires a verified authenticated user (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. `UserProfile` documents cannot be listed globally, cannot be deleted by clients, and keep `uid` and `createdAt` immutable.
3. `ExtractionTemplate` documents require valid `docType` (`"invoice"` or `"receipt"`), bounded `fields` array (`1..30` items), and immutable `id`, `userId`, and `createdAt`.
4. `QuickAddField` documents require valid `category` (`"both"`, `"invoice"`, or `"receipt"`), bounded lengths, and immutable `id`, `userId`, and `createdAt`.
5. `ScannedDocument` records must reference an existing template owned by the user at creation time, keep `id`, `userId`, `docType`, `templateId`, and `createdAt` immutable, and only allow updates to extracted field values, confidence metadata, and verification status.
6. `DocumentFileChunk` documents must atomically belong to an existing or batch-created `ScannedDocument` (`existsAfter(...)`), cap payload size at `800000` bytes, and are immutable once written.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/users/uid1/documents/doc1` -> `PERMISSION_DENIED`
2. Cross-user read/list to `/users/uid2/templates` while signed in as `uid1` -> `PERMISSION_DENIED`
3. Unverified email (`email_verified: false`) attempting template creation -> `PERMISSION_DENIED`
4. Identity spoofing: creating template under `/users/uid1/templates/t1` with `userId: "uid2"` -> `PERMISSION_DENIED`
5. Shadow field injection: creating document with extra ghost key `isAdmin: true` -> `PERMISSION_DENIED`
6. Path ID poisoning: creating template with 300-char ID or invalid characters `t1/../admin` -> `PERMISSION_DENIED`
7. Empty or oversized template `fields` array (`[]` or `31` fields) -> `PERMISSION_DENIED`
8. Timestamp forgery: creating document with client-backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`
9. Immutable field tampering: updating `ScannedDocument` to change `docType` from `"receipt"` to `"invoice"` -> `PERMISSION_DENIED`
10. Orphaned document creation: creating `ScannedDocument` referencing a nonexistent `templateId` -> `PERMISSION_DENIED`
11. Orphaned file chunk creation: creating `DocumentFileChunk` without a parent `ScannedDocument` -> `PERMISSION_DENIED`
12. Denial-of-wallet payload: submitting `data` > 800KB in `DocumentFileChunk` or `instructions` > 2000 chars -> `PERMISSION_DENIED`
