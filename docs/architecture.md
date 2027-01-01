# Architecture Overview — Phase 1 Foundation

## Multi-Tenant Isolation Model

1. **Identity Layer (Supabase Auth)**: Users register and sign in with Email/Password or Google Sign-In. The frontend obtains a short-lived access token from Supabase and passes `Authorization: Bearer <token>` on API calls.
2. **Backend Verification (`apps/api/src/middleware/auth.ts`)**: `verifySupabaseToken` (`apps/api/src/config/supabaseAuth.ts`) verifies the access token cryptographically on every protected endpoint.
3. **Tenant Provisioning (`POST /api/v1/users/bootstrap`)**: On first sign-in or registration, an atomic transaction creates:
   - `User` record keyed by `firebaseUid`
   - `Tenant` workspace with `subscriptionPlan = "free"` and `status = "active"`
   - Unique `TenantSlug` reservation
   - Owner `TenantMember` record
4. **Tenant Boundary Enforcement (`apps/api/src/middleware/tenant.ts`)**: Client-supplied `X-Tenant-Id` headers are never trusted directly. Every protected route verifies active membership on the server (`TenantMember(tenantId, uid)`) and returns `403 TENANT_ACCESS_DENIED` on cross-tenant attempts.

## Meta Tech Provider Readiness

- One central Meta Developer App (`META_APP_ID`, `META_CONFIG_ID`, `META_GRAPH_API_VERSION`).
- `META_APP_SECRET`, `META_WEBHOOK_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, and `CREDENTIAL_ENCRYPTION_KEY` remain strictly server-side.
- Future Phase 2 Embedded Signup will store encrypted customer access tokens via `AES-256-GCM` (`apps/api/src/utils/crypto.ts`) isolated per `tenantId`.
