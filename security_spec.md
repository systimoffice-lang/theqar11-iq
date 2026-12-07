# Security Specification — بوابة حركة الصادقون - مجموعة المركز

## 1. Data Invariants
1. **Admin Authority Isolation**: Only Cloud Functions (Admin SDK) or the verified bootstrapped project owner (`systimoffice@gmail.com` with `email_verified == true`) can create, deactivate, or assign roles in `/admins/{adminId}`. Active admins may only update their own display name (`fullName`) and `updatedAt` without altering `role`, `active`, or `email`. No regular user or citizen can escalate privileges or self-assign admin status.
2. **Zero Passwords in Firestore**: Neither `/admins` nor `/citizens` may store plaintext passwords, hashes, or salts. All authentication credentials are managed strictly by Firebase Authentication.
3. **Citizen PII Isolation**: `/citizens/{citizenId}` documents (including each citizen's private `supportersForm` / استمارة المحبين) are readable (`get`) ONLY by the owning citizen (`request.auth.uid == citizenId`) or an active admin (`isAdmin()`). Active citizens may update strictly `supportersForm` and `updatedAt` on their own document without altering `status`, `phone`, or `uid`. Listing `/citizens` is strictly restricted to admins. Suspended citizens (`status == 'موقوف'`) cannot update `supportersForm` or read `/requests`.
4. **Request PII & Ownership Integrity**: `/requests/{requestId}` documents are never publicly readable or listable. Only admins or the active citizen whose `citizenUid == request.auth.uid` may read or query their own requests. Public request status inquiry reads only `/request_trackers/{trackerId}` (keyed by SHA-256 hash of `requestCode + '_' + normalizedPhone`, `allow list: if false`, zero PII).
5. **Atomic Request & Tracker Creation**: Creating a `/requests/{requestId}` document requires initial status `'قيد المراجعة'`, server timestamps (`request.time`), a valid active service, and creating `/request_trackers/{trackerId}` requires `existsAfter(/databases/$(database)/documents/requests/$(incoming().requestId))`.
6. **Immutable Ownership & Timestamps**: `createdAt` is immutable on update across all collections; `citizenUid` cannot be forged on create (`null` for unauthenticated guests, or strictly `request.auth.uid` when signed in).
7. **Isolated Read-Only Google Sheets**: Google Sheets is restricted strictly to read-only legacy inquiry queries and never handles authentication or request creation.
8. **Inquiry Record Hash Isolation**: `/inquiry_records/{recordId}` documents are keyed by SHA-256(`inquiryId + ':' + canonicalPhone`), disallow public listing (`allow list: if isAdmin()`), and only permit admin writes.
9. **Admin Statistics Widgets Isolation**: `/stat_widgets/{widgetId}` and `portal_settings/integration` (including `statsConfig`) are strictly admin-only (`allow get, list, create, update, delete: if isAdmin()`).
10. **Portal Chant Audio Chunks Integrity**: `/portal_audio_chunks/{chunkId}` chunks (strictly `mediaKey == 'chant_audio'`, max 30 chunks of <= 700 KB) are readable by visitors for official chant playback and modifiable strictly by active admins (`isAdmin()`).
11. **Citizen Registration Request & Zero-PII Tracker**: Public visitors may create `/citizen_registrations/{regId}` only with status `'قيد المراجعة'` and `citizenUid: null`, while `/citizen_registration_trackers/{trackerId}` (keyed by SHA-256 of canonical phone, `allow list: if false`) exposes zero PII and only reflects review status (`'قيد المراجعة'`, `'تم التسجيل'`, `'مرفوض'`). Only admins may read, list, approve (`'تم التسجيل'`), or delete citizen registration requests.
12. **Zero-PII Citizen Auth Alias**: `/citizen_auth_aliases/{aliasId}` is keyed by SHA-256(`citizen_alias:` + canonicalPhone), prohibits listing (`allow list: if false`), stores zero PII or passwords (only an anonymized internal auth identifier and `updatedAt`), and is writable strictly by active admins (`isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Unprivileged user attempts `setDoc(doc(db, 'admins', uid), { uid, email, role: 'super_admin', active: true })` -> `PERMISSION_DENIED`.
2. **Unverified Email Admin Spoof**: User with `email: 'systimoffice@gmail.com'` and `email_verified: false` attempts admin write -> `PERMISSION_DENIED`.
3. **Citizen Cross-Account Read**: Citizen A (`uidA`) attempts `getDoc(doc(db, 'citizens', 'uidB'))` -> `PERMISSION_DENIED`.
4. **Citizen Blanket List**: Citizen A attempts `getDocs(collection(db, 'citizens'))` -> `PERMISSION_DENIED`.
5. **Citizen Self-Reactivation**: Suspended citizen (`status: 'موقوف'`) attempts `updateDoc(doc(db, 'citizens', uid), { status: 'فعال' })` -> `PERMISSION_DENIED`.
6. **Unauthenticated Requests Dump**: Anonymous visitor attempts `getDocs(collection(db, 'requests'))` -> `PERMISSION_DENIED`.
7. **Citizen Other-User Request Query**: Citizen A queries `where('citizenUid', '==', 'uidB')` -> `PERMISSION_DENIED`.
8. **Request Status Forgery on Create**: Visitor submits request with `status: 'مقبول'` instead of `'قيد المراجعة'` -> `PERMISSION_DENIED`.
9. **Request Ownership Spoofing on Create**: Guest submits request with `citizenUid: 'victimUid'` -> `PERMISSION_DENIED`.
10. **Shadow Field Injection on Request**: Visitor adds `{ isAdminApproved: true }` ghost field to `/requests/{id}` -> `PERMISSION_DENIED`.
11. **Tracker Enumeration Attack**: Visitor attempts `getDocs(collection(db, 'request_trackers'))` -> `PERMISSION_DENIED`.
12. **Resource Exhaustion / ID Poisoning**: Attacker writes document with 500-char ID or 100KB title string -> `PERMISSION_DENIED`.
