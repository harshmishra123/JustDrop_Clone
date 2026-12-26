# JustDrop Clone

A full-stack vertical reel creation and multi-platform publishing web app built for small businesses and creators. Record or upload a raw product clip, let Google Gemini plan cuts, styling, and synced captions, render the finished vertical MP4 locally with FFmpeg, and publish directly to connected social media accounts via Zernio.

---

## 1. Main Features

- **Firebase Authentication** — Sign in via Firebase Auth on the frontend with server-side ID token verification via Firebase Admin SDK on the Express backend.
- **Business Profile & Onboarding** — Save business name, category, logo, and WhatsApp call-to-action details, with daily free credit tracking.
- **AI Reel Director (Google Gemini)** — Generates editing plans, color grading palettes, headlines, hook captions, hashtags, and audio-transcribed, cut-synced subtitles (supports English, Hindi/Hinglish, Marathi-Roman, and auto-detect).
- **Local FFmpeg Reel Rendering** — Cuts and stitches segments, overlays optional B-roll photos and extra video clips, mixes optional background music from `public/music/`, burns in ASS subtitles and branding overlays, and outputs a social-ready `720x1280` H.264/AAC MP4.
- **Browser Video Storage** — Stores rendered and raw video blobs locally in IndexedDB so clips stay accessible without mandatory cloud egress during editing.
- **Multi-Platform Social Connections & Publishing (Zernio API v2)** — Connect and publish to Instagram Reels, YouTube Shorts, TikTok, Facebook Reels, LinkedIn, Threads, Pinterest Video Pins (with board selection), Bluesky (handle + app password), Telegram (bot code or direct chat ID), and Discord (with channel selection).
- **Idempotent Publishing Queue** — Tracks per-account publish jobs with `idempotencyKey` deduplication and live status polling.
- **Built-in Support Center** — Interactive FAQ accordion and local support ticket log.

---

## 2. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons |
| **Backend API** | Node.js, Express 4, TypeScript, Zod |
| **Authentication** | Firebase Auth (client), Firebase Admin SDK (Express backend token verification) |
| **Database** | MongoDB with Mongoose 8 |
| **AI & Media** | Google Gemini REST API (`generateContent`), FFmpeg / FFprobe |
| **Social Publishing** | Zernio API v2 (`@zernio/node`), plus optional direct OAuth publisher adapters |
| **Client Storage** | IndexedDB (videos) and `localStorage` (profile, metadata, tickets) |

---

## 3. Architecture Overview

```text
Browser (Next.js App Router, IndexedDB)
  ├── /api/enhance-reel   ──► Google Gemini API (server-side, x-goog-api-key header)
  ├── /api/render-reel    ──► Local FFmpeg / FFprobe + Gemini Audio Director
  ├── /api/user           ──► MongoDB (User profile)
  ├── /api/reels          ──► MongoDB (Reel metadata)
  └── Express Backend (NEXT_PUBLIC_BACKEND_URL, default :4000)
        ├── Firebase Admin ID token verification (requireFirebaseAuth)
        ├── /api/social/* ──► Zernio API v2 (profile sync, OAuth, Bluesky, Telegram)
        └── /api/reels/*  ──► Zernio presigned uploads + idempotent PublishJob queue
```

---

## 4. Project Folder Structure

```text
justdrop-clone/
├── app/
│   ├── api/
│   │   ├── enhance-reel/route.ts   # Gemini edit plan generation
│   │   ├── render-reel/route.ts    # FFmpeg rendering + Gemini audio direction
│   │   ├── reels/route.ts          # Reel metadata persistence
│   │   └── user/route.ts           # User profile persistence
│   ├── auth/page.tsx               # Sign-in screen
│   ├── dashboard/page.tsx          # Reels dashboard & credits
│   ├── new-video/page.tsx          # Video upload, AI prompt & rendering flow
│   ├── onboarding/page.tsx         # Initial business setup
│   ├── profile/page.tsx            # Business profile & account controls
│   ├── settings/connections/       # Social media account management
│   ├── support/page.tsx            # FAQ & local ticket log
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── ReelPlayerModal.tsx         # In-app reel preview & download
│   └── ReelPublishModal.tsx        # Multi-account publish modal & status polling
├── lib/
│   ├── audioCheck.ts
│   ├── ffmpeg.ts                   # FFmpeg/FFprobe discovery & rendering pipeline
│   ├── firebase.ts                 # Firebase client SDK initialization
│   ├── geminiTranscribe.ts         # Gemini audio director & caption remapping
│   ├── mongodb.ts                  # Cached Mongoose connection (server-side)
│   ├── profile.ts                  # Client profile & credit helpers
│   ├── reelTypes.ts                # Shared types & fallback edit plans
│   ├── socialApi.ts                # Authenticated client for Express backend
│   ├── socials.ts                  # Platform metadata
│   └── videoStore.ts               # IndexedDB video blob storage
├── models/                         # Next.js Mongoose models (User, Reel)
├── public/                         # Static demo images (optional music/ folder)
├── backend/
│   ├── src/
│   │   ├── config/env.ts           # Environment variable loader
│   │   ├── middleware/auth.ts      # Firebase Admin Bearer token verification
│   │   ├── models/                 # SocialConnection, PublishJob, OAuthState, Reel, ZernioProfile
│   │   ├── routes/                 # /api/social and /api/reels Express routers
│   │   ├── services/               # Zernio client, publish queue, idempotency, direct OAuth adapters
│   │   ├── utils/                  # AES-256-GCM encryption & HMAC OAuth state helpers
│   │   └── server.ts               # Express entry point
│   ├── tests/                      # Node test runner unit tests
│   ├── .env.example                # Safe backend environment template
│   └── package.json
├── .env.local.example              # Safe frontend environment template
├── .gitignore
└── package.json
```

---

## 5. Prerequisites

- **Node.js** 18+ (20+ recommended) and **npm**
- **MongoDB** database (local instance or MongoDB Atlas cluster)
- **Firebase** project with Authentication enabled and a service account for Firebase Admin
- **Google Gemini API key** (from Google AI Studio) — optional for demo fallback mode, required for live AI editing and captions
- **Zernio API key** — required for social account connections, media hosting, and multi-platform publishing
- **FFmpeg & FFprobe** installed on your `PATH` (or configured via `FFMPEG_PATH` / `FFPROBE_PATH`) for local MP4 rendering

---

## 6. Installation

Clone the repository and install dependencies for both frontend and backend:

```bash
git clone <your-github-repo-url>
cd justdrop-clone

# Frontend dependencies
npm install

# Backend dependencies
cd backend
npm install
cd ..
```

---

## 7. Frontend Environment Setup

Copy the template and fill in your own values (never commit `.env.local`):

```bash
cp .env.local.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.local.example .env.local
```

Variables in `.env.local`:

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_BACKEND_URL` | Express backend base URL (e.g., `http://localhost:4000`) |
| `GEMINI_API_KEY` | Server-only Google Gemini API key (do **not** prefix with `NEXT_PUBLIC_`) |
| `GEMINI_MODEL` | Optional Gemini model override (defaults to `gemini-3.5-flash-lite`) |
| `FFMPEG_PATH` / `FFPROBE_PATH` | Optional absolute binary paths if FFmpeg/FFprobe are not on `PATH` |
| `MONGODB_URI` | MongoDB connection string used by Next.js API routes |
| `NEXT_PUBLIC_FIREBASE_*` | Public Firebase web app configuration keys |

> Optional background music: add royalty-free `.mp3`, `.m4a`, `.wav`, `.aac`, or `.ogg` tracks under `public/music/`.

---

## 8. Backend Environment Setup

Copy the backend template and configure your own secrets (never commit `backend/.env`):

```bash
cp backend/.env.example backend/.env
```

On Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
```

Generate fresh 32-byte cryptographic keys for token encryption and OAuth state signing:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Variables in `backend/.env`:

| Variable | Description |
| --- | --- |
| `PORT` / `NODE_ENV` | Express listen port (`4000`) and environment (`development` / `production`) |
| `FRONTEND_URL` / `BACKEND_PUBLIC_URL` | Allowed CORS origin and public backend URL for callbacks |
| `MONGODB_URI` | MongoDB connection string |
| `SOCIAL_TOKEN_ENC_KEY` | 32-byte key (64 hex chars or 44 base64 chars) for AES-256-GCM encryption |
| `OAUTH_STATE_SECRET` | Random secret for HMAC-SHA256 OAuth state signing |
| `FIREBASE_PROJECT_ID` | Firebase Admin project ID |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin service account client email |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin PEM private key (keep `\n` escapes inside quotes) |
| `ZERNIO_API_KEY` | Zernio API v2 key (server-only) |
| `ZERNIO_API_BASE_URL` | Zernio API base URL (`https://api.zernio.com/v2`) |
| `META_APP_ID` / `META_APP_SECRET` / `META_GRAPH_VERSION` | Optional direct Meta OAuth credentials |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional direct Google/YouTube OAuth credentials |
| `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET` | Optional direct TikTok OAuth credentials |
| `ENABLE_TIKTOK_PUBLISH` / `ENABLE_FB_PUBLISH` | Feature flags for direct publishing adapters (`false` by default) |

---

## 9. Running Locally

Start the **Express backend** in one terminal:

```bash
cd backend
npm run dev
```

Start the **Next.js frontend** in a second terminal:

```bash
npm run dev
```

- Frontend: `http://localhost:3000`
- Backend health check: `http://localhost:4000/health`

Run backend type-checking, build, and unit tests:

```bash
cd backend
npm run typecheck
npm run build
npm test
```

Build the frontend:

```bash
npm run build
```

---

## 10. API & Integration Overview

### Next.js Route Handlers (`app/api/*`)
- `POST /api/enhance-reel` — Requests a structured vertical reel editing plan from Google Gemini (falls back to a local demo plan if unconfigured).
- `GET /api/render-reel` — Reports local FFmpeg, FFprobe, Gemini configuration status, and available music tracks.
- `POST /api/render-reel` — Runs optional Gemini audio direction and renders a vertical MP4 via FFmpeg.
- `GET / POST /api/user` — Reads or upserts a user profile in MongoDB.
- `POST /api/reels` — Records reel metadata and decrements user credits in MongoDB.

### Express Backend (`backend/src/routes/*`)
- `GET /health` — Service, database, and social provider readiness.
- `GET /api/social/platforms` — Lists supported free video platforms.
- `GET /api/social/connections` *(auth)* — Syncs and returns connected accounts (never returns tokens).
- `GET /api/social/connections/:connectionId/targets` *(auth)* — Lists Pinterest boards or Discord channels.
- `POST /api/social/:platform/connect/start` *(auth)* — Initiates Zernio OAuth or Telegram access-code connection.
- `POST /api/social/bluesky/connect/credentials` *(auth)* — Connects Bluesky using handle and App Password.
- `POST /api/social/telegram/connect/check` & `/direct` *(auth)* — Completes Telegram linking.
- `DELETE /api/social/:connectionId` *(auth)* — Disconnects and revokes a connected account.
- `POST /api/reels/media/presign` *(auth)* — Generates a Zernio presigned upload URL for browser-stored videos.
- `POST /api/reels/:id/publish` *(auth)* — Enqueues idempotent per-account `PublishJob`s.
- `GET /api/reels/:id/publish-status` *(auth)* — Polls publish job statuses and refreshes in-flight Zernio posts.

---

## 11. Security Considerations

- **Never commit real secrets**: `.env`, `.env.*`, `backend/.env`, service account JSON files, private keys, and certificates are excluded via `.gitignore`.
- **Server-only credentials**: `GEMINI_API_KEY`, `MONGODB_URI`, `ZERNIO_API_KEY`, `FIREBASE_PRIVATE_KEY`, `SOCIAL_TOKEN_ENC_KEY`, and `OAUTH_STATE_SECRET` are strictly server-side.
- **Public Firebase keys**: `NEXT_PUBLIC_FIREBASE_*` values are client-side identifiers designed to be exposed in the browser; protect Firebase resources using Authentication settings, authorized domains, and Security Rules.
- **Encrypted token storage**: Stored OAuth tokens use AES-256-GCM with per-token random IVs (`select: false` in Mongoose).
- **Gemini API key transport**: Keys are sent in the `x-goog-api-key` HTTP header rather than URL query parameters.
- **Production error handling**: The Express global error handler suppresses internal error messages when `NODE_ENV=production`.

---

## 12. Current Limitations

- **Next.js legacy API auth**: `app/api/user` and `app/api/reels` do not yet verify Firebase ID tokens server-side (unlike the Express backend). Add token verification before exposing them in production.
- **Rendering & AI endpoints**: `app/api/enhance-reel` and `app/api/render-reel` do not yet enforce authentication or rate limiting, which is recommended for any public deployment.
- **In-process publish queue**: Publish jobs are dispatched asynchronously via `setImmediate` inside the Express process rather than a durable worker queue (e.g., BullMQ / Redis).
- **Local video storage**: Rendered videos are stored in browser IndexedDB until uploaded to Zernio for publishing.
- **CORS configuration**: Express CORS currently includes `http://localhost:3000` alongside `FRONTEND_URL`.
- **Direct OAuth adapters**: Direct TikTok and Facebook publishing require platform app review and are disabled by default behind feature flags.

---

## 13. Future Improvements

- Verify Firebase ID tokens on all Next.js API routes (`/api/user`, `/api/reels`, `/api/enhance-reel`, `/api/render-reel`).
- Add rate limiting and stricter HTTPS/private-IP SSRF checks on `videoUrl` validation.
- Move the publishing job runner to a persistent queue with retry/backoff policies.
- Add cloud object storage (S3/R2/GCS) for cross-device reel persistence.
- Add automated frontend E2E tests and CI secret scanning (e.g., Gitleaks via GitHub Actions).
