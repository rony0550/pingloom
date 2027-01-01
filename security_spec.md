# Security Specification — Phase 1 Multi-Tenant WhatsApp SaaS

## 1. Data Invariants

1. **Identity Binding**: Every `/users/{userId}` document is strictly keyed by `request.auth.uid`. A user can only read or update their own user record and cannot escalate `role` or modify `firebaseUid` or `createdAt`.
2. **Tenant Isolation**: Every customer-owned resource (`whatsapp_accounts`, `whatsapp_phone_numbers`, `webhook_events`) lives under `/tenants/{tenantId}/...` and carries an immutable `tenantId`. Cross-tenant reads and writes are strictly denied.
3. **Atomic Onboarding & Slug Uniqueness**: Creating an initial `Tenant` reserves its unique `slug` in `/tenant_slugs/{slug}` and creates the owner's `TenantMember` document at `/tenants/{tenantId}/members/{userId}`.
4. **No Fake Connections in Phase 1**: Client writes to `whatsapp_accounts`, `whatsapp_phone_numbers`, and `webhook_events` are denied (`if false`) in Phase 1 until Meta Embedded Signup is implemented in a later phase.
5. **No Secret Storage**: No Meta access tokens, app secrets, or encryption keys exist anywhere in Firestore documents or client code.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. Unauthenticated read of `/users/{uid}` -> DENIED.
2. Authenticated User A reading `/users/{userB}` -> DENIED.
3. User A updating `/users/{userA}` with `{ role: "admin" }` (privilege escalation) -> DENIED.
4. User A creating `/users/{userA}` with extra shadow field `{ isVerified: true }` -> DENIED.
5. User A creating `/users/{userA}` with forged `createdAt` timestamp not equal to `request.time` -> DENIED.
6. User A creating `/tenants/{tenantId}` with `ownerId: userB` (identity spoofing) -> DENIED.
7. User A reading `/tenants/{tenantB}` where User A is not a member -> DENIED.
8. User A listing `/tenants` without filtering `ownerId == request.auth.uid` -> DENIED.
9. User A injecting a 2KB oversized string into `tenantId` or `fullName` -> DENIED.
10. User A listing `/tenants/{tenantB}/whatsapp_accounts` -> DENIED.
11. User A creating a fake `/tenants/{tenantA}/whatsapp_accounts/{id}` in Phase 1 -> DENIED.
12. User A mutating `ownerId` or `createdAt` on `/tenants/{tenantA}` -> DENIED.
