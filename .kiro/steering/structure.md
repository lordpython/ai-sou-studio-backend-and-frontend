# Project Structure

## Top-Level Layout

```
/
├── server/          # @studio/server — Express API + rendering infrastructure
├── shared/          # @studio/shared — all business logic, shared by server and frontend
└── .kiro/           # Kiro configuration (steering, specs)
```

No monorepo root `package.json`. Each package manages its own dependencies. The server references shared via `workspace:*` and path aliases.

---

## `server/`

```
server/
├── index.ts                  # App entry: Express setup, route mounting, graceful shutdown
├── env.ts                    # dotenv loader — MUST be first import in index.ts
├── types.ts                  # Express Request type augmentations
├── middleware/
│   ├── auth.ts               # Bearer token authentication
│   └── productionLimiter.ts  # Rate limiter for /api/production/start
├── routes/                   # One file per API domain
│   ├── gemini.ts             # Gemini text + image proxy
│   ├── director.ts           # Director prompt generation (LangChain)
│   ├── production.ts         # Multi-agent production pipeline + SSE
│   ├── export.ts             # Video export job lifecycle + SSE
│   ├── import.ts             # YouTube audio import
│   ├── suno.ts               # Suno music API proxy
│   ├── deapi.ts              # DeAPI proxy + webhook handler
│   ├── cloud.ts              # Google Cloud Storage operations
│   ├── health.ts             # Health check
│   └── routeUtils.ts         # SSRF protection, webhook auth, shared proxy helpers
├── services/
│   ├── jobQueue/             # Job lifecycle manager (EventEmitter, SSE, retry, persistence)
│   │   ├── index.ts          # JobQueueManager
│   │   ├── jobStore.ts       # File-based JSON persistence (temp/jobs/)
│   │   └── timeoutManager.ts # Heartbeat / stall detection
│   ├── encoding/
│   │   └── encoderStrategy.ts  # Hardware encoder detection (NVENC/QSV/AMF/libx264)
│   └── validation/
│       ├── frameValidator.ts   # Frame checksum + sequence validation
│       └── qualityVerifier.ts  # Post-encode quality check via ffprobe
├── workers/
│   ├── workerPool.ts         # Forked child process pool manager
│   └── ffmpegWorker.ts       # FFmpeg encoding worker (IPC: START_JOB, PROGRESS, COMPLETE…)
├── types/
│   └── renderJob.ts          # RenderJob type + job state machine types
├── utils/
│   ├── index.ts              # Session dir helpers, path sanitization
│   └── response.ts           # Typed response helpers
└── temp/                     # Runtime: frame uploads + job JSON files (gitignored)
```

---

## `shared/src/`

```
shared/src/
├── types/                    # Core domain types (scene, story, audio, media, pipeline…)
├── constants/                # App-wide constants (video, layout, styles, error codes, languages)
├── utils/                    # Pure utility functions (SRT parser, time formatting, cost estimator…)
├── lib/                      # Small shared libs (cinematic motion, cn() utility)
├── stores/                   # Zustand v5 client state
│   ├── appStore.ts           # Root store combining all slices
│   └── slices/               # ui, production, navigation, generation, export, conversation
└── services/
    ├── ai/
    │   ├── production/       # Core production pipeline
    │   │   ├── agentCore.ts          # Entry point: runProductionAgentWithSubagents()
    │   │   ├── store.ts              # In-memory Map<sessionId, ProductionState>
    │   │   ├── persistence.ts        # IndexedDB persistence (debounced 1s writes)
    │   │   ├── parallelExecutionEngine.ts  # Concurrent task runner with retry + backoff
    │   │   ├── productionApi.ts      # Client-side SSE subscription + polling fallback
    │   │   ├── tools/                # LangChain tool implementations (content, media, status, story)
    │   │   └── …
    │   ├── subagents/        # Multi-agent system
    │   │   ├── supervisorAgent.ts    # Orchestrates subagents sequentially via LangChain
    │   │   ├── contentSubagent.ts    # plan → narrate → validate quality loop
    │   │   ├── mediaSubagent.ts      # Visual + SFX generation
    │   │   ├── importSubagent.ts     # YouTube / audio import
    │   │   └── enhancementExportSubagent.ts  # Audio mix + subtitles + export
    │   ├── storyPipeline/    # Linear story mode pipeline (breakdown→screenplay→characters…)
    │   └── rag/              # Retrieval-augmented generation (knowledge base, example library)
    ├── agent/                # Agent tool registry, intent detection, error recovery, metrics
    ├── pipelines/            # Format-specific video pipelines (shorts, documentary, music video…)
    ├── audio-processing/     # Transcription, translation, subtitle generation, audio mixing
    ├── ffmpeg/               # Client-side FFmpeg operations (render pipeline, export, frame rendering)
    ├── media/                # DeAPI integration, image/video services, visual consistency
    ├── music/                # Suno integration, SFX service, music producer agent
    ├── content/              # Content planning, research, prompt formatting, language detection
    ├── cloud/                # GCS client wrapper, server base URL resolution
    ├── firebase/             # Auth, Firestore sync, config
    ├── project/              # Project management, version history, checkpoints, quality monitoring
    ├── prompt/               # Prompt templates, vibe library, style enhancements, persona data
    ├── tracing/              # LangSmith tracing integration
    └── infrastructure/       # Logger, error aggregator, AI log service
```

---

## Key Conventions

- **Route files** handle HTTP concerns only — validation, auth, rate limiting, SSE setup. Business logic lives in `shared/src/services/`.
- **`shared/src/services/ai/production/store.ts`** is the single source of truth for in-progress production state. Tools write to it via `updateProductionSession()`, never directly.
- **Test files** co-locate with the code they test (`*.test.ts` next to the source file). Property-based tests use `fast-check`.
- **Imports** within the server use `.js` extensions (ESM requirement), even for `.ts` source files.
- **Environment gating**: code in `shared/` that uses browser APIs (IndexedDB, `EventSource`, `@ffmpeg/ffmpeg`) must guard with `typeof window !== 'undefined'` or be isolated to browser-only call sites.
- **Job state machine**: `pending → uploading → queued → encoding → complete / failed`. Never skip states or set status outside `JobQueueManager`.
- **SSE pattern**: production and export routes both use `Map<id, Set<Response>>` for connected clients; always clean up on `req.on('close')`.
