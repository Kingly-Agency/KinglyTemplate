# Kingly Stack Architecture

Expo (managed) + Firebase (auth/db/storage) + Cloudflare Workers (compute/D1/KV/Queues)

Replace the PRD. Keep this architecture. Ship fast.

---

## Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Mobile** | Expo (managed) + expo-router | Cross-platform app, fast iteration via Expo Go |
| **Auth** | Firebase Authentication | Anonymous auth → upgrade to email/social |
| **Database** | Cloud Firestore + Cloudflare D1 | User data (Firestore), reference/catalog data (D1 edge SQLite) |
| **Storage** | Firebase Cloud Storage | User uploads + generated assets |
| **Backend** | Cloudflare Workers + D1 | API proxy, AI orchestration, content moderation, rate limiting |
| **Auth Triggers** | Firebase Cloud Functions (v2) | Minimal: onUserCreate → init user doc |
| **IAP** | RevenueCat (or expo-in-app-purchases) | Subscription + one-time purchases |
| **State** | Zustand | Lightweight client state |
| **Analytics** | Firebase Analytics | Funnel tracking, retention |

---

## Architecture Diagram

```
Firebase Project (auth + data + storage)
├── Authentication
│   ├── Anonymous (first launch — zero friction)
│   └── Email/Google/Apple (upgrade when needed)
│
├── Firestore
│   ├── /users/{uid}
│   │   ├── displayName, email, createdAt
│   │   ├── subscription: { tier, status, expiresAt }
│   │   └── settings: { ... }
│   │
│   └── /users/{uid}/items/{itemId}
│       ├── type, status, metadata
│       ├── originalUrl, resultUrl, thumbnailUrl
│       ├── createdAt, isFavorite
│       └── metadata: { ... }
│
├── Cloud Storage
│   ├── /users/{uid}/originals/{fileId}.*
│   ├── /users/{uid}/results/{itemId}.*
│   └── /public/{allPaths=**}
│
└── Cloud Functions (v2) — MINIMAL
    └── onUserCreate → initialize user doc in Firestore

Cloudflare Workers (all compute)
├── Auth Middleware
│   └── Verify Firebase ID tokens via jose + Google JWKS (edge JWT verification)
│
├── Endpoints (define per project in PRD)
│   ├── POST /generate — AI proxy + moderation pipeline
│   ├── GET  /catalog  — D1 query, cached at edge
│   └── POST /webhooks/revenuecat — subscription lifecycle
│
├── D1 Database
│   └── Catalog/reference tables (read-heavy, write-rare, admin-managed)
│
├── KV Namespace (rate-limits)
│   └── {uid}:daily → count (TTL: end of day)
│
└── Queue (async-jobs)
    └── Consumer: long-running jobs that exceed Worker CPU limits
```

---

## Security Rules (Firestore)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
      match /{subcollection=**} {
        allow read, write: if request.auth != null && request.auth.uid == uid;
      }
    }
  }
}
```

## Storage Rules

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/{allPaths=**} {
      allow read, write: if request.auth.uid == uid
                         && request.resource.size < 10 * 1024 * 1024
                         && request.resource.contentType.matches('image/.*');
    }
    match /public/{allPaths=**} {
      allow read: if true;
    }
  }
}
```

---

## Key Boundaries

1. **All AI/compute calls go through Cloudflare Workers** — never call external APIs from client. Workers handle auth verification, rate limiting, content moderation, and API key security at the edge.
2. **Anonymous auth first** — zero friction to first value. Upgrade to email/social only when needed (cross-device sync, account recovery).
3. **Catalog data in D1, user data in Firestore** — read-heavy reference data (styles, templates, categories) lives in D1 for instant edge reads. Firestore handles user-scoped data only.
4. **Rate limiting in Workers KV** — free tier limits tracked server-side via KV with daily TTL. Never trust client-side enforcement.
5. **Storage lifecycle rules** — auto-delete originals after 30 days (keep results indefinitely). Reduces storage costs.
6. **No sensitive data in Firestore** — subscription validation via RevenueCat server-side. Firestore stores results, not payment details.
7. **Content moderation before storage** — never store unmoderated AI output. Run safety checks in the Worker pipeline before writing to Storage.
8. **Offline support via Firestore persistence** — enable offline persistence for user-facing collections. Content viewable without network.
9. **Cross-boundary writes** — Workers write to Firestore via REST API (service account). Use a dedicated service account with minimal permissions (not the default Firebase Admin SA). Non-transactional — acceptable for single-doc writes.
10. **Long-running jobs are async** — enqueue to Cloudflare Queue. Client observes status via Firestore `onSnapshot` (real-time, no polling needed).

---

## Expo App Structure

```
mobile/
├── app/                          # expo-router screens
│   ├── (tabs)/
│   │   ├── _layout.tsx           # Tab navigator
│   │   ├── index.tsx             # Home screen
│   │   └── profile.tsx           # Profile screen
│   ├── (modals)/
│   │   └── ...                   # Full-screen modal flows
│   └── _layout.tsx               # Root layout
│
├── components/
│   ├── ui/                       # Shared UI primitives
│   └── ...                       # Feature-specific components
│
├── lib/
│   ├── firebase.ts               # Firebase init + config
│   ├── auth.ts                   # Auth helpers
│   ├── api.ts                    # Cloudflare Workers API client
│   ├── storage.ts                # Upload/download helpers
│   └── purchases.ts             # IAP / RevenueCat
│
├── state/
│   └── use*.ts                   # Zustand stores
│
├── constants/
│   └── config.ts                 # App config
│
└── assets/
    └── ...
```

---

## Workers Project Structure

```
workers/
├── wrangler.toml                 # D1, KV, Queue bindings + secrets
├── schema.sql                    # D1 schema
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts                  # Hono router + middleware chain
    ├── middleware/
    │   ├── auth.ts               # Firebase JWT verification (jose + JWKS)
    │   ├── rateLimit.ts          # KV-based daily counter
    │   └── cors.ts
    ├── routes/
    │   └── ...                   # Define per project
    ├── services/
    │   ├── firebase.ts           # Firestore + Storage REST helpers
    │   └── ...                   # AI provider, moderation, etc.
    └── types.ts
```

---

## API Contract Pattern

All endpoints served by Cloudflare Workers. Auth via `Authorization: Bearer <firebase-id-token>`.

```typescript
// Sync generation (Worker proxies to AI API)
interface GenerateRequest {
  inputPath: string;   // Firebase Storage path (Worker reads via REST)
  configId: string;    // D1 lookup key
}
interface GenerateResponse {
  itemId: string;
  resultUrl: string;
  thumbnailUrl: string;
  durationMs: number;
}

// Async generation (enqueues to Cloudflare Queue)
interface AsyncGenerateRequest {
  inputPath: string;
  configId: string;
}
interface AsyncGenerateResponse {
  itemId: string;
  status: 'queued';    // Client watches via Firestore onSnapshot
}

// Catalog read (D1, cached at edge)
interface CatalogItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  previewUrl: string;
  isPremium: boolean;
  sortOrder: number;
}
```

---

## Wrangler Config Template

```toml
name = "my-app-api"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[[d1_databases]]
binding = "DB"
database_name = "my-app-catalog"
database_id = ""  # Created via: wrangler d1 create my-app-catalog

[[kv_namespaces]]
binding = "RATE_LIMITS"
id = ""  # Created via: wrangler kv namespace create RATE_LIMITS

[[queues.producers]]
binding = "ASYNC_JOBS"
queue = "async-jobs"

[[queues.consumers]]
queue = "async-jobs"

[vars]
FIREBASE_PROJECT_ID = ""

# Secrets (set via wrangler secret put):
# FIREBASE_SERVICE_ACCOUNT_KEY
# AI_API_KEY
# REVENUECAT_WEBHOOK_SECRET
```

---

## D1 Schema Template

```sql
CREATE TABLE catalog (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  slug             TEXT NOT NULL UNIQUE,
  category         TEXT NOT NULL,
  preview_url      TEXT NOT NULL,
  is_premium       INTEGER NOT NULL DEFAULT 0,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  config_json      TEXT,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_catalog_category ON catalog(category);
CREATE INDEX idx_catalog_sort_order ON catalog(sort_order);
```

---

## Environment Variables

```bash
# Firebase Configuration (client-side, safe to expose)
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=

# API URL (Cloudflare Workers)
EXPO_PUBLIC_API_URL=
```

---

## Dev Setup

```bash
# Mobile
cd mobile && npx expo start

# Workers (local, no Cloudflare account needed)
cd workers && npx wrangler dev --local

# D1 local
npx wrangler d1 execute my-app-catalog --local --file=schema.sql
```

---

## Review Triggers

Re-evaluate this architecture when:
- **>10K DAU** — Workers KV rate-limit may need Durable Objects for precision
- **>500 catalog items** — D1 still fine, but add pagination
- **Async jobs >2min avg** — tune Queue retry/timeout policy
- **Team >3 engineers** — add Turborepo for monorepo management
