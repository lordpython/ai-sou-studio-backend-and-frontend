# Tech Stack

## Language & Runtime

- **TypeScript** — strict mode, ESNext modules (`"type": "module"` in both packages)
- **Node.js** — server runtime; `tsx` for dev execution, `node --import tsx/esm` for production
- **Target**: ES2022, `moduleResolution: bundler`

## Server (`@studio/server`)

| Concern | Library |
|---|---|
| HTTP framework | Express v5 |
| AI / LLM | `@google/genai`, `@langchain/core`, `@langchain/google-genai` |
| Observability | `langsmith` |
| Validation | `zod` v4 |
| File uploads | `multer` v2 |
| Rate limiting | `express-rate-limit` |
| Cloud storage | `@google-cloud/storage` |
| Environment | `dotenv` |

## Shared (`@studio/shared`)

| Concern | Library |
|---|---|
| Client state | `zustand` v5 |
| Client persistence | `idb` (IndexedDB) |
| Client-side FFmpeg | `@ffmpeg/ffmpeg` |
| Firebase | `firebase` v12 |
| Real-time | `pusher-js` |
| Animation | `framer-motion` |
| i18n | `i18next` |
| Styling utils | `clsx`, `tailwind-merge` |
| Property-based testing | `fast-check` |

## AI Models in Use

| Model | Purpose |
|---|---|
| Gemini 3 Flash | Supervisor agent, subagent orchestration (temp 0.1) |
| Gemini 3.1 Pro | Higher-quality content generation |
| Imagen 4.0 | Image generation |
| Veo 3.1 | Video generation |
| Gemini TTS 24kHz | Narration / voiceover |

Supports both API key auth (`VITE_GEMINI_API_KEY`) and Vertex AI ADC (`GOOGLE_CLOUD_PROJECT` + `GOOGLE_CLOUD_LOCATION`).

## Key Environment Variables

```
PORT                          # Server port (default 3001)
ALLOWED_ORIGINS               # Comma-separated CORS whitelist
VITE_GEMINI_API_KEY / GEMINI_API_KEY
GOOGLE_CLOUD_PROJECT / VITE_GOOGLE_CLOUD_PROJECT
GOOGLE_CLOUD_LOCATION
GOOGLE_CLOUD_STORAGE_BUCKET
DEAPI_API_KEY
DEAPI_WEBHOOK_SECRET
DEAPI_ALLOWED_WEBHOOK_HOSTS
VITE_SUNO_API_KEY / SUNO_API_KEY
SERVER_API_SECRET             # Bearer token for API auth middleware
FORCE_ENCODER                 # Override hardware encoder selection
MAX_CONCURRENT_RENDER_JOBS    # Job queue concurrency (default 4)
```

## Common Commands

```bash
# Start server in development (hot-reload via tsx)
cd server && npm run dev

# Start server in production
cd server && npm run start

# Run tests (fast-check property-based tests live in shared)
# No top-level test script — run from the package that contains the test file
cd shared && npx vitest run

# Type-check server
cd server && npx tsc --noEmit

# Type-check shared
cd shared && npx tsc --noEmit
```

## Module Path Aliases (server tsconfig)

```
@studio/shared/src/*  →  ../shared/src/*
@shared/*             →  ../shared/src/*
@/*                   →  ../shared/src/*
```

## Strict TypeScript Rules Enforced

`strict`, `noImplicitAny`, `strictNullChecks`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess` — all enabled. Code must satisfy all of these.
