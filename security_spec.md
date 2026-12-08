# Bhoomi Agro Traders — Firestore Security Specification

## Data Invariants
1. All shop data is strictly tenant-isolated under `/users/{userId}/` where `request.auth != null`, `request.auth.uid == userId`, and `request.auth.token.email_verified == true`.
2. Unauthenticated users and authenticated users with a different `uid` receive `PERMISSION_DENIED` on every read (`get`, `list`) and write (`create`, `update`, `delete`) across all 9 collections (`shopMeta`, `customers`, `products`, `crops`, `pests`, `combinations`, `combinationTables`, `spraySchedules`, `stockLogs`).
3. Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId()` (`<= 128` chars, safe character set).
4. Every write validates document shape and string/array size limits via entity validation helpers while preserving cross-platform compatibility with the existing Android app (`gen-lang-client-0641387114` / `ai-studio-android-bhoomiag-b0072b5e-f3f2-4193-866e-9f7b9972b9e4`).
5. Root catch-all rule denies all unmatched paths (`match /{document=**} { allow read, write: if false; }`).

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}/customers/{id}`
2. Cross-tenant read by User B (`uid_b`) on User A's `/users/uid_a/customers/{id}` (PII leak test)
3. Unverified email (`email_verified: false`) write on `/users/{uid}/products/{id}`
4. Cross-tenant write by User B on User A's `/users/uid_a/products/{id}`
5. Oversized doc ID (> 128 chars) on `/users/{uid}/products/{longId}`
6. Invalid doc ID containing slashes/spaces on `/users/{uid}/customers/{badId}`
7. Oversized `tradeName` (> 200 chars) on `/users/{uid}/products/{id}`
8. Negative `sellingPrice` or wrong type (`string`) for `stockQuantity` on `/users/{uid}/products/{id}`
9. Unbounded `imagePaths` array (> 10 elements) on `/users/{uid}/pests/{id}`
10. Invalid `status` value (`"HACKED"`) on `/users/{uid}/spraySchedules/{id}`
11. Unauthorized access to top-level `/products/{id}` or `/users/{uid}` root outside allowed subcollections
12. Cross-tenant `list` query by User B on `/users/uid_a/stockLogs`
