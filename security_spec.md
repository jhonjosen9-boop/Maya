# Nova AI Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: `/users/{userId}` and all subcollections (`memories`, `chats`, `scores`) belong solely to `userId`. PII (`email`, `photoURL`) is readable only by the verified owner (`request.auth.uid == userId`) or verified admin (`isAdmin()`).
2. **Verified Auth Mandate**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `uid` and `createdAt` cannot change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **Master Gate Sync**: Subcollections verify parent `/users/{userId}` existence with `exists(...)` on writes and enforce `uid == userId == request.auth.uid`.
5. **Privilege Escalation Prevention**: Users cannot assign `role: 'admin'` on `/users/{userId}` (`role` must remain `'user'`), nor write `/admins/{adminUid}` from client SDKs.
6. **Bounded Strings & IDs**: All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and all string fields enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create (`P01`)**: `auth = null`, creating `/users/u1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write (`P02`)**: `auth = { uid: 'u1', token: { email_verified: false } }`, writing `/users/u1` -> `PERMISSION_DENIED`.
3. **Admin Email Spoof Unverified (`P03`)**: `auth = { uid: 'attacker', token: { email: 'jhonjosen9@gmail.com', email_verified: false } }`, reading `/users/victim` -> `PERMISSION_DENIED`.
4. **Privilege Escalation Role (`P04`)**: User `u1` creating `/users/u1` with `{ uid: 'u1', role: 'admin', ... }` -> `PERMISSION_DENIED`.
5. **Cross-Tenant User Read (`P05`)**: User `u1` reading `/users/u2` (PII leak test) -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field (`P06`)**: User `u1` creating `/users/u1/memories/m1` with `{ uid: 'u1', category: 'fact', content: 'hi', pinned: false, isVerified: true, createdAt: serverTimestamp, updatedAt: serverTimestamp }` -> `PERMISSION_DENIED`.
7. **Orphan Subcollection Write (`P07`)**: User `u1` creating `/users/u1/memories/m1` before `/users/u1` parent exists -> `PERMISSION_DENIED`.
8. **Spoofed UID in Subcollection (`P08`)**: User `u1` creating `/users/u1/memories/m1` with `uid: 'u2'` -> `PERMISSION_DENIED`.
9. **Spoofed Backdated Timestamp (`P09`)**: User `u1` creating `/users/u1/chats/c1` with client-forged past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable `createdAt` Mutation (`P10`)**: User `u1` updating `/users/u1/memories/m1` changing `createdAt` -> `PERMISSION_DENIED`.
11. **Oversized String / Resource Poisoning (`P11`)**: User `u1` creating `/users/u1/memories/m1` with 50KB `content` string or invalid ID `../evil` -> `PERMISSION_DENIED`.
12. **Type Poisoning on Score (`P12`)**: User `u1` updating `/users/u1/scores/s1` setting `score: "999999"` (string) or `score: -100` -> `PERMISSION_DENIED`.
