I now have a thorough understanding of the entire codebase. Here is the comprehensive analysis:

---

# AI Sou Studio Backend - Complete Codebase Analysis

## 1. Overall Project Structure

```
C:\Users\noone\Documents\Projects\ai-sou-studio-backend\
├── .git/                          # Git repository
├── .kilo/                         # Kilo CLI configuration
│   ├── kilo.json                  # Agent config (code-simplifier)
│   ├── skills/                    # Kilo skills
│   │   └── agent-md-refactor/
│   └── node_modules/
├── server/                        # Express.js backend server
│   ├── index.ts                   # Main entry point (Express app + initialization)
│   ├── env.ts                     # Environment variable loader (dotenv)
│   ├── types.ts                   # Express request type definitions
│   ├── tsconfig.json              # TypeScript config
│   ├── package.json               # Server dependencies (@studio/server)
│   ├── middleware/
│   │   ├── auth.ts                # Bearer token authentication middleware
│   │   └── productionLimiter.ts   # Rate limiter for production start endpoint
│   ├── routes/
│   │   ├── gemini.ts              # Gemini AI proxy (text + image generation)
│   │   ├── director.ts            # Director prompt generation (LangChain)
│   │   ├── production.ts          # AI production pipeline (multi-agent orchestration)
│   │   ├── export.ts              # Video export (FFmpeg encoding via job queue)
│   │   ├── import.ts              # YouTube audio import
│   │   ├── suno.ts                # Suno music API proxy
│   │   ├── deapi.ts               # DeAPI image/video/background removal proxy
│   │   ├── cloud.ts               # Google Cloud Storage operations
│   │   ├── health.ts              # Health check endpoint
│   │   └── routeUtils.ts          # Shared route utilities (SSRF protection, webhook auth, proxy helpers)
│   ├── services/
│   │   ├── jobQueue/
│   │   │   ├── index.ts           # JobQueueManager (EventEmitter, SSE subscriptions, retry logic)
│   │   │   ├── jobStore.ts        # File-based job persistence (JSON on disk)
│   │   │   └── timeoutManager.ts  # Heartbeat monitoring (stall/timeout detection)
│   │   ├── encoding/
│   │   │   └── encoderStrategy.ts # Hardware/software encoder detection & selection
│   │   └── validation/
│   │       ├── frameValidator.ts  # Frame checksum and sequence validation
│   │       └── qualityVerifier.ts # Post-encode quality validation (ffprobe)
│   ├── workers/
│   │   ├── workerPool.ts          # Worker pool manager (forked processes)
│   │   └── ffmpegWorker.ts        # FFmpeg encoding worker (IPC communication)
│   ├── types/
│   │   └── renderJob.ts           # Render job types, state machine, message types
│   └── utils/
│       ├── index.ts               # Utility functions (session dirs, sanitization)
│       └── response.ts            # Response helpers
└── shared/                        # Shared package (@studio/shared)
    ├── package.json               # Shared dependencies
    ├── tsconfig.json
    └── src/
        ├── types.ts               # Root types re-export
        ├── types/
        │   ├── index.ts           # Core type definitions
        │   ├── story.ts           # Story types
        │   ├── scene.ts           # Scene types
        │   ├── pipeline.ts        # Pipeline types
        │   ├── media.ts           # Media types
        │   ├── layout.ts          # Layout types
        │   ├── audio.ts           # Audio types
        │   ├── audio-editor.ts    # Audio editor types
        │   └── assembly.ts        # Assembly types
        ├── constants/             # App-wide constants
        │   ├── index.ts
        │   ├── visualStyles.ts
        │   ├── video.ts
        │   ├── styles.ts
        │   ├── layout.ts
        │   ├── languages.ts
        │   └── errorCodes.ts
        ├── utils/                 # Shared utilities
        │   ├── index.ts
        │   ├── audioAnalysis.ts
        │   ├── costEstimator.ts
        │   ├── platformUtils.ts
        │   ├── srtParser.ts
        │   ├── testData.ts
        │   └── timeFormatting.ts
        ├── stores/                # Zustand state management (client-side)
        │   ├── appStore.ts
        │   ├── index.ts
        │   ├── prompt.md
        │   └── slices/
        │       ├── index.ts
        │       ├── uiSlice.ts
        │       ├── productionSlice.ts
        │       ├── navigationSlice.ts
        │       ├── generationSlice.ts
        │       ├── exportSlice.ts
        │       └── conversationSlice.ts
        └── services/
            ├── ai/                # AI agent system
            │   ├── apiClient.ts       # Gemini/Vertex AI client (hybrid browser+server)
            │   ├── config.ts          # AI configuration
            │   ├── studioAgent.ts     # Studio agent
            │   ├── briefEnrichment.ts # Brief enrichment service
            │   ├── shotBreakdownAgent.ts # Shot breakdown
            │   ├── narrativeEngine.test.ts
            │   ├── production/        # Production pipeline
            │   │   ├── index.ts          # Re-exports
            │   │   ├── agentCore.ts      # Entry point: runProductionAgentWithSubagents
            │   │   ├── types.ts          # ProductionState, ProductionProgress, Zod schemas
            │   │   ├── store.ts          # State management (Map + IndexedDB + cloud autosave)
            │   │   ├── persistence.ts    # IndexedDB persistence layer
            │   │   ├── utils.ts          # Session ID generation, language detection
            │   │   ├── toolRegistration.ts # Tool registry setup
            │   │   ├── resultCache.ts    # Cached result checking
            │   │   ├── productionApi.ts  # Client-side API (SSE + polling fallback)
            │   │   ├── orchestratorTypes.ts
            │   │   ├── parallelExecutionEngine.ts # Parallel task execution with concurrency control
            │   │   ├── errorHandler.ts   # Error handler
            │   │   ├── storyService.ts   # Direct tool invocations for story mode
            │   │   ├── tools/
            │   │   │   ├── index.ts
            │   │   │   ├── contentTools.ts  # plan_video, narrate_scenes, validate_plan, etc.
            │   │   │   ├── mediaTools.ts    # generate_video, animate_image, generate_music
            │   │   │   ├── statusTools.ts   # get_production_status, mark_complete
            │   │   │   └── storyTools.ts    # Story mode tools (screenplay, characters, shotlist)
            │   │   └── store.test.ts
            │   ├── subagents/       # Multi-agent subagent system
            │   │   ├── index.ts        # Base types, Subagent interface, executeSubagent()
            │   │   ├── supervisorAgent.ts   # Supervisor: orchestrates subagents via LangChain
            │   │   ├── contentSubagent.ts   # Content planning + narration + validation
            │   │   ├── mediaSubagent.ts     # Visual/SFX generation
            │   │   ├── importSubagent.ts    # YouTube/audio import
            │   │   └── enhancementExportSubagent.ts # Audio mixing + subtitles + export
            │   ├── storyPipeline/    # Story pipeline
            │   │   ├── index.ts
            │   │   ├── pipeline.ts
            │   │   ├── stages.ts
            │   │   ├── prompts.ts
            │   │   └── schemas.ts
            │   └── rag/              # Retrieval-augmented generation
            │       ├── knowledgeBase.ts
            │       ├── exampleLibrary.ts
            │       └── documents/
            │           ├── styleGuides.ts
            │           └── bestPractices.ts
            ├── agent/              # Agent tools and utilities
            │   ├── index.ts
            │   ├── toolRegistry.ts     # Centralized tool registry with groups
            │   ├── agentTools.ts        # Core agent tools
            │   ├── agentLogger.ts       # Agent-specific logger
            │   ├── agentMetrics.ts      # Agent metrics
            │   ├── intentDetection.ts   # User intent analysis
            │   ├── errorRecovery.ts     # Retry logic, fallback handlers, error tracking
            │   ├── errors.ts            # Agent error types
            │   ├── importTools.ts       # Import tools
            │   ├── importUtils.ts       # Import utilities
            │   ├── exportTools.ts       # Export tools
            │   ├── subtitleTools.ts     # Subtitle generation tools
            │   ├── enhancementTools.ts  # Image enhancement tools
            │   ├── cloudStorageTools.ts # Cloud storage tools
            │   ├── audioMixingTools.ts  # Audio mixing tools
            │   ├── audioUtils.ts        # Audio utilities
            │   └── schemas/
            │       ├── index.ts
            │       ├── importSchemas.ts
            │       └── exportSchemas.ts
            ├── pipelines/          # Format-specific video pipelines
            │   ├── index.ts
            │   ├── BasePipeline.ts
            │   ├── formatRouter.ts
            │   ├── formatRegistry.ts
            │   ├── formatValidation.ts
            │   ├── schemas.ts
            │   ├── exportFormatsService.ts
            │   ├── registerFormatPipelines.ts
            │   ├── youtubeNarrator.ts
            │   ├── shorts.ts
            │   ├── newsPolitics.ts
            │   ├── documentary.ts
            │   ├── educational.ts
            │   ├── advertisement.ts
            │   ├── musicVideo.ts
            │   ├── movieAnimation.ts
            │   └── *.test.ts
            ├── music/              # Music generation
            │   ├── index.ts
            │   ├── musicProducerAgentV2.ts
            │   ├── freesoundService.ts
            │   ├── sfxService.ts
            │   └── sunoService/     # Suno API integration
            │       ├── index.ts
            │       ├── config.ts
            │       ├── generation.ts
            │       ├── audioProcessing.ts
            │       ├── manipulation.ts
            │       ├── rateLimiter.ts
            │       └── types.ts
            ├── content/            # Content generation services
            │   ├── researchService.ts
            │   ├── promptService/
            │   ├── promptFormatService.ts
            │   ├── languageDetector.ts
            │   ├── tripletUtils.ts
            │   ├── assetCalculatorService.ts
            │   └── directorService/  # Director prompt generation
            ├── audio-processing/   # Audio processing services
            │   ├── index.ts
            │   ├── transcriptionService.ts
            │   ├── translationService.ts
            │   ├── subtitleService.ts
            │   ├── textSanitizer.ts
            │   ├── deliveryMarkers.ts
            │   ├── audioMixerService.ts
            │   └── audioConcatService.ts
            ├── ffmpeg/             # Client-side FFmpeg operations
            │   ├── index.ts, exportRouter.ts, renderPipeline.ts, etc.
            ├── media/              # Media services (DeAPI integration)
            │   ├── videoService.ts
            │   ├── visualConsistencyService.ts
            │   └── deapiService/
            ├── cloud/              # Cloud storage services
            │   ├── cloudStorageService.ts
            │   └── serverBaseUrl.ts
            ├── firebase/           # Firebase integration
            │   ├── index.ts, config.ts, authService.ts, storySync.ts
            ├── infrastructure/     # Infrastructure services
            │   └── logger.ts       # Structured logging
            ├── project/            # Project management
            │   ├── index.ts, projectService.ts, versionHistoryService.ts
            │   ├── qualityMonitorService.ts, projectTemplatesService.ts
            │   └── checkpointSystem.ts
            ├── prompt/             # Prompt engineering
            │   ├── index.ts, vibeLibrary.ts, styleEnhancements.ts
            │   ├── templateLoader.ts, personaData.ts, imageStyleGuide.ts
            ├── tracing/            # Observability
            │   ├── index.ts
            │   └── langsmithTracing.ts
            └── utils/              # Service utilities
                ├── index.ts
                ├── robustUtils.ts     # TokenBucket, circuit breaker, retry utilities
                └── textProcessing.ts
```

## 2. Technology Stack

**Runtime & Language:**
- TypeScript (ESM modules, `"type": "module"`)
- Node.js with tsx for TypeScript execution
- Express.js v5 as the HTTP framework

**AI/ML:**
- `@google/genai` - Google Gemini API client (Gemini 3 Flash, 3.1 Pro, Imagen 4.0, Veo 3.1)
- `@langchain/core` + `@langchain/google-genai` - LangChain framework for agent orchestration
- `langsmith` - Tracing/observability for LangChain
- Vertex AI support (ADC authentication)

**External APIs:**
- Suno API (`api.sunoapi.org`) - Music generation
- DeAPI (`api.deapi.ai`) - Image generation, video generation, background removal, prompt enhancement
- Google Cloud Storage - Asset storage
- Firebase - Auth and data sync
- Pusher - WebSocket channel auth (DeAPI)

**Video Processing:**
- FFmpeg (CLI) - Video encoding/decoding
- Hardware encoder support: NVIDIA NVENC, Intel QSV, AMD AMF, software libx264
- Child process workers (forked via Node.js `child_process.fork`)

**State Management (client-side):**
- Zustand v5 - Frontend state stores
- IndexedDB (`idb`) - Client-side persistence
- In-memory Maps - Server-side production state

**Validation:**
- Zod v4 - Schema validation for API inputs and tool parameters

**Infrastructure:**
- `express-rate-limit` - Rate limiting
- `multer` - File upload handling
- `cors` - Cross-origin resource sharing
- `dotenv` - Environment variable management
- `@google-cloud/storage` - GCS client library

## 3. Entry Points and API Routes

**Server Entry:** `server/index.ts` (Express app on port 3001)

**API Routes:**

| Route | Purpose |
|---|---|
| `POST /api/gemini/proxy/generateContent` | Proxy Gemini text/data generation |
| `POST /api/gemini/proxy/generateImages` | Proxy Gemini image generation (Imagen 4.0) |
| `POST /api/director/generate` | Generate director prompts via LangChain |
| `POST /api/production/start` | Start multi-agent video production |
| `GET /api/production/events/:runId` | SSE stream for production progress |
| `GET /api/production/session/:sessionId` | Get production session snapshot |
| `POST /api/export/init` | Initialize video export session |
| `POST /api/export/chunk` | Upload frame chunks |
| `POST /api/export/finalize` | Queue video encoding |
| `GET /api/export/events/:jobId` | SSE stream for encoding progress |
| `GET /api/export/download/:jobId` | Download encoded video |
| `POST /api/import/youtube` | Import audio from YouTube |
| `POST /api/suno/upload` | Upload file to Suno |
| `* /api/suno/proxy/*` | Proxy Suno API requests |
| `POST /api/deapi/*` | DeAPI proxy (image, video, bg removal, prompt enhance, webhooks) |
| `POST /api/cloud/init` | Initialize cloud storage session |
| `POST /api/cloud/upload-asset` | Upload asset to GCS |
| `GET /api/cloud/file` | Proxy GCS file access (with range support) |
| `GET /api/health` | Health check |

## 4. AI Workflow Implementation

### Multi-Agent Architecture (Supervisor + Subagents)

The production pipeline uses a **supervisor-subagent pattern** built on LangChain:

```
SupervisorAgent (supervisorAgent.ts)
  ├── delegate_to_import_subagent      (optional)
  ├── delegate_to_content_subagent     (required)
  ├── delegate_to_media_subagent       (required)
  └── delegate_to_enhancement_export_subagent (required)
```

**Flow:**
1. `server/routes/production.ts` receives POST `/start`, calls `runProductionAgentWithSubagents()`
2. `agentCore.ts` creates a `SupervisorAgent` with 4 delegation tools
3. The Supervisor uses `ChatGoogleGenerativeAI` (Gemini 3 Flash) with `temperature: 0.1` to decide which subagent to call
4. Each subagent runs its own LangChain agent loop with specialized tools
5. Progress is streamed via SSE to the client

**Supervisor Agent (`supervisorAgent.ts`):**
- Uses LangChain's `tool()` to create delegation tools
- Analyzes user intent via `analyzeIntent()` before routing
- Maintains conversation history with `SystemMessage`, `HumanMessage`, `AIMessage`, `ToolMessage`
- Sequential execution (subagents run one at a time, NOT in parallel)
- Session ID propagation is enforced via explicit reminders in the message chain
- Max 20 iterations before forced termination

**Content Subagent (`contentSubagent.ts`):**
- Tools: `plan_video`, `narrate_scenes`, `validate_plan`, `adjust_timing`
- Uses RAG knowledge base for enhanced content creation
- Includes a quality validation loop (score < 80 triggers timing adjustment)
- Dedup guard prevents repeated `plan_video` calls
- Max 15 iterations

**Media Subagent (`mediaSubagent.ts`):**
- Tools: `generate_visuals`, `animate_image`, `plan_sfx`

**Import Subagent (`importSubagent.ts`):**
- Tools: YouTube/audio import, transcription

**Enhancement/Export Subagent (`enhancementExportSubagent.ts`):**
- Tools: audio mixing, subtitle generation, video export, cloud upload

### Tool Registration System

All production tools are registered in `toolRegistration.ts` via a centralized `toolRegistry`:
- Tools are organized into groups: IMPORT, CONTENT, MEDIA, ENHANCEMENT, EXPORT
- Each tool declares dependencies (e.g., `narrate_scenes` depends on `plan_video`)
- Tools are combined into `productionTools[]` array for model binding

## 5. State Management Patterns

### Server-Side Production State
- **In-memory Map**: `productionStore: Map<string, ProductionState>` in `store.ts`
- **IndexedDB persistence**: `persistence.ts` provides debounced writes (1s debounce) to IndexedDB for session recovery
- **Cloud autosave**: Google Cloud Storage via `cloudAutosave` for redundancy
- **Story Mode**: Separate `storyModeStore: Map<string, StoryModeState>`

### ProductionState Interface (key fields):
```typescript
interface ProductionState {
  contentPlan: ContentPlan | null;
  narrationSegments: NarrationSegment[];
  visuals: GeneratedImage[];
  sfxPlan: VideoSFXPlan | null;
  musicTaskId: string | null;
  errors: ToolError[];
  isComplete: boolean;
  importedContent: ImportedContent | null;
  qualityScore: number;
  mixedAudio: MixedAudioResult | null;
  subtitles: SubtitleResult | null;
  exportResult: ExportResult | null;
}
```

### Job Queue State
- **Job status state machine**: `pending -> uploading -> queued -> encoding -> complete/failed`
- **Recovery state**: `recovering` (transient startup-only state)
- **File-based persistence**: JSON files in `temp/jobs/{jobId}.json`
- **SSE subscriptions**: `Map<jobId, Set<JobProgressCallback>>` for real-time progress

### Client-Side State (Zustand)
- 6 slices: `uiSlice`, `productionSlice`, `navigationSlice`, `generationSlice`, `exportSlice`, `conversationSlice`

## 6. Asynchronous Operations

### Server-Side Async Patterns:
- **Express route handlers**: All use `async/await`
- **Worker pool**: Forked child processes communicate via IPC messages
- **SSE (Server-Sent Events)**: Used for real-time progress streaming in both production and export routes
- **File operations**: Use `fs.promises` for non-blocking I/O
- **Job queue**: Event-driven via `EventEmitter` pattern
- **Cloud operations**: Fire-and-forget with `.catch()` for non-critical operations

### Worker Pool Async Pattern:
```
Main Process → fork() → Worker Process
         ← IPC messages (STARTED, PROGRESS, HEARTBEAT, COMPLETE, ERROR) ←
         → IPC messages (START_JOB, CANCEL_JOB, SHUTDOWN) →
```

### Parallel Execution Engine (`parallelExecutionEngine.ts`):
- Worker pool with configurable concurrency (3-5 workers)
- Task queue with priority ordering
- Retry logic with exponential backoff
- Rate limit detection with special re-queue handling
- Cancellation support via `AbortController`

### Client-Side SSE:
- `subscribeToProductionRun()` in `productionApi.ts` uses `EventSource`
- Auto-reconnect with exponential backoff (max 5 attempts)
- Falls back to snapshot polling if SSE fails

## 7. Event-Driven Patterns

### EventEmitter (Node.js):
- `JobQueueManager extends EventEmitter` - emits `progress` events
- `timeoutManager` - heartbeat monitoring triggers timeout callbacks

### SSE Broadcasting:
- Production routes maintain `Map<runId, Set<Response>>` for connected SSE clients
- Export routes use `jobQueue.subscribe()` for per-job SSE subscriptions
- Rolling window of 500 events per production run to prevent unbounded memory

### IPC (Inter-Process Communication):
- Worker pool uses `process.send()` / `worker.on('message')` for structured messages
- Message types: START_JOB, CANCEL_JOB, SHUTDOWN (main to worker); STARTED, PROGRESS, HEARTBEAT, COMPLETE, ERROR, MEMORY_WARNING (worker to main)

### Webhook System:
- DeAPI webhook handler (`POST /api/deapi/webhook`) receives job completion notifications
- HMAC-SHA256 signature verification with timing-safe comparison
- 5-minute timestamp tolerance for replay protection
- Pending jobs tracked via `Map<requestId, {resolve, reject, timeout}>`

## 8. Error Handling Patterns

### Error Recovery System (`errorRecovery.ts`):
- **Error categorization**: `transient` (network/rate limits), `recoverable` (tool-specific), `fatal` (auth/config)
- **Recovery strategies**: Per-tool configuration with `maxRetries`, `initialDelayMs`, `backoffFactor`, `continueOnFailure`
- **Fallback handlers**: `use_placeholder`, `use_static_image`, `keep_original_image`, `use_narration_only`, `skip_subtitles`, `provide_asset_bundle`, `assume_valid`
- **ErrorTracker class**: Accumulates errors across a production run, generates `PartialSuccessReport`

### Subagent Error Recovery (`subagents/index.ts`):
- `executeSubagent()` wraps each subagent invocation with retry logic
- `getRecoveryStrategy()` returns per-subagent config (e.g., IMPORT: continue on failure, CONTENT: abort on failure)
- Exponential backoff between retries

### Route-Level Error Handling:
- Global Express error handler returns `{success: false, error: message}`
- Zod schema validation at route boundaries (`parseBody()`)
- Detailed error IDs (`crypto.randomUUID()`) for correlation in logs
- Webhook authorization failures logged with delivery IDs

### Worker Error Handling:
- Worker processes catch uncaught exceptions and unhandled rejections
- On worker exit (crash), the pool automatically restarts after 1s delay
- Hardware encoder failures fall back to software encoding (libx264)
- Memory warning threshold at 1.5GB triggers notifications

## 9. Agent Orchestration Patterns

### Sequential Pattern (Supervisor):
- The SupervisorAgent enforces strict sequential execution of subagents
- Dependencies: IMPORT -> CONTENT -> MEDIA -> ENHANCEMENT/EXPORT
- Session ID must flow through all stages (enforced via message reminders)

### Parallel Pattern (ParallelExecutionEngine):
- Available for independent tasks like batch image generation
- Worker pool with concurrency limit
- Priority-based task queue

### Quality Loop Pattern (Content Subagent):
- Iterative validation: `plan_video` -> `narrate_scenes` -> `validate_plan` -> (if score < 80) `adjust_timing` -> `validate_plan` -> repeat
- Max 2 quality improvement iterations

### Retry Pattern:
- `executeWithRetry()` with exponential backoff
- `executeSubagent()` with per-subagent retry strategies
- Worker-level retry with automatic re-queuing

## 10. Configuration Files

| File | Purpose |
|---|---|
| `.kilo/kilo.json` | Kilo CLI agent configuration (code-simplifier mode with full permissions) |
| `server/package.json` | Server package: Express 5, Gemini, LangChain, Zod |
| `shared/package.json` | Shared package: Firebase, Zustand, FFmpeg, Capacitor, i18next |
| `server/tsconfig.json` | TypeScript config for server |
| `shared/tsconfig.json` | TypeScript config for shared |
| `server/env.ts` | Loads `.env` and `.env.local` with dotenv override |
| `shared/src/services/ai/config.ts` | AI model configuration (RAG toggle, etc.) |
| `shared/src/services/ai/apiClient.ts` | Model definitions (MODELS constant), API key/Vertex AI config |
| `shared/src/constants/errorCodes.ts` | Error code constants |
| `shared/src/constants/languages.ts` | Language definitions |

**Environment Variables Used:**
- `PORT` (default 3001)
- `ALLOWED_ORIGINS` (CORS whitelist)
- `VITE_GEMINI_API_KEY` / `GEMINI_API_KEY` - Gemini API key
- `GOOGLE_CLOUD_PROJECT` / `VITE_GOOGLE_CLOUD_PROJECT` - Vertex AI project
- `GOOGLE_CLOUD_LOCATION` - Vertex AI location
- `GOOGLE_CLOUD_STORAGE_BUCKET` - GCS bucket name
- `DEAPI_API_KEY` (via utils) - DeAPI authentication
- `VITE_SUNO_API_KEY` / `SUNO_API_KEY` - Suno API key
- `SERVER_API_SECRET` - Bearer token auth for API routes
- `DEAPI_WEBHOOK_SECRET` - Webhook signature verification
- `DEAPI_ALLOWED_WEBHOOK_HOSTS` - SSRF whitelist for webhook URLs
- `FORCE_ENCODER` - Override encoder selection
- `MAX_CONCURRENT_RENDER_JOBS` (default 4) - Job queue concurrency