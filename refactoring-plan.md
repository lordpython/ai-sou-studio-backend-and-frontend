I now have a comprehensive understanding of the entire codebase. Let me compile the full pre-migration blueprint.

---

# XState Pre-Migration Blueprint: AI Sou Studio Backend

## PART 1: Structural Audit

### 1.1 Identified State Machines

The codebase contains **6 distinct stateful subsystems**, each with implicit state machines that are currently implemented through scattered imperative logic rather than formal state machine definitions.

---

#### State Machine 1: Production Pipeline (Supervisor + Subagents)

**Current Location:** `shared/src/services/ai/subagents/supervisorAgent.ts`, `agentCore.ts`, `contentSubagent.ts`

**States (implicit):**

| State | Current Implementation | Entry Action | Exit Action |
|---|---|---|---|
| `idle` | Not defined - entry point is function call | Validate API key | — |
| `supervisor_starting` | `onProgress({stage: "supervisor_starting"})` | Analyze intent, build message chain | — |
| `import_stage` | `delegate_to_import_subagent` tool call | Execute import subagent | Record completed stage |
| `content_starting` | `onProgress({stage: "content_starting"})` | RAG knowledge retrieval | — |
| `content_planning` | `plan_video` tool call inside content loop | Force session ID injection | Cache `planVideoResult` |
| `content_narrating` | `narrate_scenes` tool call | — | — |
| `content_validating` | `validate_plan` tool call | — | Read quality score |
| `content_adjusting` | `adjust_timing` tool call | Increment `qualityIterations` | — |
| `content_complete` | String match `"Content complete"` + `"Score:"` | — | — |
| `media_stage` | `delegate_to_media_subagent` tool call | Generate visuals, SFX | — |
| `enhancement_export_stage` | `delegate_to_enhancement_export_subagent` tool call | Mix audio, subtitles, export | — |
| `complete` | String match `"Production complete"` | Build asset summary | Flush persistence |
| `error` | `catch` block | Report error | Clear progress callback |
| `max_iterations_exceeded` | `throw new Error()` | — | — |

**Transitions:**
```
idle → supervisor_starting → (import_stage?) → content_starting
content_starting → content_planning → content_narrating → content_validating
content_validating ─┬─ (score≥80) → content_complete
                     └─ (score<80 && iter<2) → content_adjusting → content_validating
content_complete → media_stage → enhancement_export_stage → complete
ANY_STATE → error (on exception)
ANY_STATE → max_iterations_exceeded (on iteration count)
```

**Internal Events:**
- `SUPERVISOR_ITERATION` — each LLM round-trip (max 20)
- `TOOL_CALL` — LLM requests a tool execution
- `TOOL_RESULT` — tool execution result (success/failure JSON)
- `SESSION_ID_CREATED` — new session ID extracted from tool result
- `STAGE_COMPLETED` — subagent returns `completedStage`
- `DEDUP_GUARD_TRIGGERED` — repeated `plan_video` call blocked

**Context Mutations (scattered across files):**

| Field | Where Mutated | Type of Mutation |
|---|---|---|
| `sessionId` | `supervisorAgent.ts:558`, `contentSubagent.ts:360` | Set once, propagated |
| `messages[]` | `supervisorAgent.ts:485-602` | Append-only (growing context) |
| `completedStages[]` | `supervisorAgent.ts:499,564` | Append on subagent completion |
| `contentPlan` | `contentTools.ts` → `productionStore` | Set via `updateProductionSession()` |
| `narrationSegments[]` | `contentTools.ts` → `productionStore` | Append |
| `validation` | `contentTools.ts` → `productionStore` | Overwrite |
| `qualityScore` | `contentTools.ts` → `productionStore` | Overwrite |
| `visuals[]` | `mediaTools.ts` → `productionStore` | Append |
| `sfxPlan` | `mediaTools.ts` → `productionStore` | Set |
| `mixedAudio` | `enhancementExportSubagent.ts` → `productionStore` | Set |
| `subtitles` | `enhancementExportSubagent.ts` → `productionStore` | Set |
| `exportResult` | `enhancementExportSubagent.ts` → `productionStore` | Set |
| `errors[]` | `errorHandler.ts`, `store.ts` | Append |
| `isComplete` | `store.ts` | Set to `true` |

**Side Effects:**
- LLM API calls (Gemini via LangChain) — `modelWithTools.invoke(messages)`
- TTS generation (Gemini TTS 24kHz)
- Image/video generation (DeAPI, Veo 3.1)
- IndexedDB writes (debounced 1s) via `schedulePersistence()`
- Cloud autosave (fire-and-forget)
- SSE progress broadcasting (via `onProgress` callback)
- Session creation/initialization via `initializeProductionSession()`

---

#### State Machine 2: Content Quality Loop (Hierarchical, nested within SM1)

**Current Location:** `shared/src/services/ai/subagents/contentSubagent.ts:257-421`

**States:**
```
content_planning → content_narrating → content_validating
                                           ├─ (score≥80 || iter≥2) → [exit to parent]
                                           └─ (score<80 && iter<2) → content_adjusting → content_validating
```

**Guard Conditions:**
- `qualityScore >= 80` → pass
- `qualityIterations >= 2` → forced exit
- `consecutivePlanVideoCalls > 3` → throw error (stuck detection)
- `planVideoResult !== null` → dedup guard activated

**Race Conditions Identified:**
1. **Session ID race** (`contentSubagent.ts:319-321` vs `357-361`): The LLM may fabricate its own `sessionId` which overrides the context's session ID. The code forces injection of `context.sessionId` into `plan_video` args, but the LLM's next invocation may still invent a new one.
2. **Dedup counter vs iteration counter** (`contentSubagent.ts:258,420`): `iteration` only increments when `hadRealWork=true`, but `consecutivePlanVideoCalls` is a separate counter. These can desynchronize.
3. **Global progress callback** (`agentCore.ts:54,122`): `setGlobalProgressCallback` is a module-level singleton, meaning concurrent production runs would clobber each other's callback.

---

#### State Machine 3: Job Queue / Export Pipeline

**Current Location:** `server/services/jobQueue/index.ts`, `server/types/renderJob.ts`

**Explicit State Machine (documented but not enforced):**
```
pending → uploading → queued → encoding → complete
                          ↑         ↓
                   recovering   failed (with retry → queued)
```

**States:**

| State | Entry Action | Transitions |
|---|---|---|
| `pending` | Create `RenderJob`, persist to disk | → `uploading` (on first frame) |
| `uploading` | Register frame checksums | → `queued` (on finalize) |
| `recovering` | Transient: disk validation on restart | → `queued` (2nd pass) or → `failed` (missing data) |
| `queued` | Push to `processingQueue` | → `encoding` (worker available) |
| `encoding` | Assign to worker, start heartbeat tracking | → `complete` or → `failed` |
| `complete` | Set `completedAt`, schedule cleanup (30min) | Terminal |
| `failed` | Untrack from timeout manager | → `queued` (retry < maxRetries) or terminal |

**Internal Events:**
- `CHUNK_RECEIVED` — frame chunk uploaded
- `FINALIZE` — all frames uploaded, queue for encoding
- `WORKER_READY` — worker pool has capacity
- `HEARTBEAT` — worker sends periodic ping
- `PROGRESS_UPDATE` — encoding frame progress
- `TIMEOUT` — no heartbeat for 60s
- `STALL` — no progress for 60s
- `ERROR` — worker crash/encoding failure
- `CLEANUP` — 30-minute retention timer

**Side Effects:**
- Disk persistence (`saveJob()`) on every state transition
- SSE broadcast to subscribers (`emitProgress()`)
- Worker process spawn/fork
- FFmpeg encoding subprocess
- File I/O for frame assembly
- Timeout manager heartbeat monitoring

**Race Conditions Identified:**
4. **`processNextJob` concurrent invocation** (`jobQueue/index.ts:332-342`): Guarded by `isProcessing` boolean flag, but this is a synchronous guard that doesn't prevent concurrent async calls from interleaving at the `await` boundary inside `_processNextJobInner`.
5. **`registerFrames` status clobber** (`jobQueue/index.ts:291`): Unconditionally sets `status = 'uploading'` on every chunk, potentially reverting a status set by a concurrent operation.
6. **Recovery two-pass integrity** (`jobQueue/index.ts:78-120`): If the server crashes between first pass (marking `recovering`) and second pass (transition to `queued`), jobs are left in `recovering` state permanently.

---

#### State Machine 4: Parallel Execution Engine

**Current Location:** `shared/src/services/ai/production/parallelExecutionEngine.ts`

**States (per task):**
```
queued → in-progress → completed
                     → failed → queued (retry with backoff)
                     → cancelled
```

**Engine-level states:**
- `idle` → `executing` → `idle` (after all workers complete)
- `cancelled` (via `cancel()`)

**Side Effects:**
- Per-task `execute()` callbacks (external API calls)
- `onProgress`, `onTaskComplete`, `onTaskFail` callbacks
- `AbortController` lifecycle management

**Race Conditions Identified:**
7. **`taskQueue.shift()` in workers** (`parallelExecutionEngine.ts:265`): Multiple concurrent workers call `shift()` on a shared array. JavaScript's single-threaded model protects against true data races, but the design is fragile and would break in a worker-thread environment.

---

#### State Machine 5: Story Pipeline

**Current Location:** `shared/src/services/ai/storyPipeline/pipeline.ts`

**States:**
```
idle → breakdown → screenplay → characters → voiceover → visuals → character_refs → complete
                                                                                      → error
```

**Context (`StoryModeState`):**
```typescript
{
  id: string;
  topic: string;
  breakdown: string;
  screenplay: ScreenplayScene[];
  characters: CharacterProfile[];
  shotlist: ShotlistEntry[];
  currentStep: 'breakdown' | 'screenplay' | 'characters' | 'shotlist' | 'production';
  formatId?: string;
  language?: 'ar' | 'en';
  voiceovers?: Record<string, string>;
  genre?: string;
}
```

**This is the cleanest state machine** — linear, no loops, well-defined transitions. Easiest migration candidate.

---

#### State Machine 6: Client-Side Zustand Store (UI State)

**Current Location:** `shared/src/stores/`

**Implicit states embedded in flat fields:**

| Slice | Implicit State Machine | Current Implementation |
|---|---|---|
| `GenerationSlice` | `idle → transcribing → planning → generating-images → generating-music → complete → error` | Flat boolean flags (`isGeneratingImages`, etc.) + `generationStage` string enum |
| `ExportSlice` | `idle → exporting → complete` | `isExporting` boolean + `exportProgress` number |
| `ProductionSlice` | `AppState.IDLE → ... → COMPLETE` | `productionAppState` enum |
| `ConversationSlice` | Chat history + workflow state | `messages[]` + `WorkflowState` |

**Problems:**
- No impossible-state protection (e.g., `isGeneratingImages=true` + `generationStage='idle'` is valid in current types)
- Boolean flags can diverge from `generationStage` string
- `startExport`/`cancelExport`/`completeExport` manually synchronize 3 fields

---

### 1.2 Identified Implicit States

These are behavioral states that exist in the code but have no explicit representation:

1. **"Waiting for session ID"** — `supervisorAgent.ts:557` (`if (!sessionId)`) — The system is in an implicit state between content subagent call and receiving the session ID. No timeout or recovery.

2. **"Dedup-guarded"** — `contentSubagent.ts:325-346` — When `planVideoResult` is non-null, the system returns error responses to the LLM to force it to move on. This is an implicit "already planned" state.

3. **"Stuck detection"** — `contentSubagent.ts:329-334` — After 3 consecutive `plan_video` calls, an error is thrown. This is an implicit state that should be a formal state with a counter.

4. **"Persistence pending"** — `store.ts:47-63` — Between a state mutation and the debounced IndexedDB write. If the user navigates away, data is lost (partially mitigated by `flushPendingPersistence()`).

5. **"Recovery mode"** — `jobQueue/index.ts:96` — Jobs in `recovering` state during startup. This is a transient state but has no formal lifecycle management.

6. **"SSE reconnecting"** — `productionApi.ts:134-141` — The client is between an SSE disconnect and reconnect attempt. State exists only in closure variables.

7. **"SSE → polling fallback"** — `productionApi.ts:205-260` — The system transitions from SSE to HTTP polling when SSE fails. This is an implicit state transition with no formal representation.

---

### 1.3 Coupling Analysis

**Tight Coupling Hotspots:**

| Coupling | Files Involved | Severity |
|---|---|---|
| State mutations scattered across tools | `contentTools.ts`, `mediaTools.ts`, `statusTools.ts`, `storyTools.ts` all directly write to `productionStore` | **Critical** |
| Progress callback threading | `onProgress` passed through 4+ layers: `agentCore → supervisor → subagent → tool → progressCallback` | **High** |
| Session ID propagation | Session ID must be manually threaded through every subagent call via message reminders | **High** |
| Global singleton progress callback | `setGlobalProgressCallback()` in `contentTools.ts` — module-level state | **Critical** |
| Store-as-Map pattern | `productionStore: Map<string, ProductionState>` — no access control, any code can mutate any field | **High** |
| Zustand field synchronization | Boolean flags + stage strings must be manually kept in sync | **Medium** |
| Error accumulation pattern | `errors[]` array in `ProductionState` + `ErrorTracker` class + `ToolError` objects — three separate error tracking systems | **Medium** |

---

### 1.4 Summary of Race Conditions / Hazards

| # | Location | Description | Severity |
|---|---|---|---|
| RC-1 | `contentSubagent.ts:319-361` | LLM-fabricated session IDs may override context session ID | Critical |
| RC-2 | `contentSubagent.ts:258,420` | Dedup counter and iteration counter desynchronization | Medium |
| RC-3 | `agentCore.ts:54` / `contentTools.ts` | Global progress callback clobbered by concurrent runs | Critical |
| RC-4 | `jobQueue/index.ts:332-342` | `isProcessing` flag doesn't fully prevent concurrent `processNextJob` | Medium |
| RC-5 | `jobQueue/index.ts:291` | `registerFrames` unconditionally sets `uploading` status | Low |
| RC-6 | `jobQueue/index.ts:96-120` | Recovery two-pass gap on crash | Low |
| RC-7 | `store.ts:47-63` | Debounced persistence with no guaranteed flush on navigation | Medium |

---

## PART 2: Pre-Migration Plan

### Phase 0: Foundation (1-2 days)

#### Step 0.1: Install and Configure XState

```bash
npm install xstate @xstate/react
```

No structural changes yet — just adding the dependency and verifying build.

#### Step 0.2: Create Type Definitions for Events and Contexts

Create `shared/src/machines/types.ts` defining canonical event types and context schemas for ALL 6 state machines. This is a pure type-level step with zero runtime impact.

**Production Pipeline Context Schema:**
```typescript
interface ProductionMachineContext {
  sessionId: string | null;
  userRequest: string;
  messages: LangChainMessage[];
  completedStages: CompletedStage[];
  productionState: ProductionState;
  iteration: number;
  maxIterations: number;
  errors: ToolError[];
}
```

**Production Pipeline Events:**
```typescript
type ProductionEvent =
  | { type: 'START'; userRequest: string; sessionId?: string }
  | { type: 'INTENT_ANALYZED'; intent: IntentResult }
  | { type: 'SESSION_CREATED'; sessionId: string }
  | { type: 'STAGE_COMPLETED'; stage: SubagentName; result: SubagentResult }
  | { type: 'STAGE_FAILED'; stage: SubagentName; error: Error }
  | { type: 'QUALITY_SCORED'; score: number; suggestions: string[] }
  | { type: 'TOOL_EXECUTED'; toolName: string; result: unknown }
  | { type: 'TOOL_FAILED'; toolName: string; error: Error }
  | { type: 'ITERATION_LIMIT_REACHED' }
  | { type: 'CANCEL' }
```

Repeat this for all 6 machines (job queue, story pipeline, export, generation, parallel execution).

#### Step 0.3: Establish Test Harness

Create a test infrastructure that can validate state machines in isolation:

```
shared/src/machines/__tests__/
  productionMachine.test.ts
  jobQueueMachine.test.ts
  storyPipelineMachine.test.ts
  exportMachine.test.ts
  generationMachine.test.ts
```

Use XState's `createTestMachine` / `getShortestPaths` / `getSimplePaths` for model-based testing.

---

### Phase 1: Decouple Business Logic (3-5 days)

#### Step 1.1: Extract Pure Logic from Side Effects

**Target: Content tools, media tools, status tools**

For each tool function (e.g., `plan_video`, `narrate_scenes`, `generate_visuals`), refactor into two layers:

```
Layer A: Pure function — takes input, returns output, no external calls
Layer B: Effect handler — performs API calls, file I/O, DB writes
```

**Example refactoring pattern:**

Current (tightly coupled):
```typescript
// contentTools.ts — does everything
export const planVideoTool = tool(async ({ topic, sessionId }) => {
  const session = sessionId ? productionStore.get(sessionId) : null;
  // ... LLM call ...
  productionStore.set(sessionId, newState); // direct mutation
  onProgress?.({ stage: "planning", ... }); // callback
  return JSON.stringify(result);
}, { ... });
```

Target (decoupled):
```typescript
// tools/planVideo.logic.ts — pure business logic
export function buildPlanVideoPrompt(topic: string, options: PlanOptions): string { ... }
export function parsePlanVideoResult(llmOutput: string): PlanVideoResult { ... }
export function validatePlan(plan: ContentPlan): ValidationResult { ... }

// tools/planVideo.effects.ts — side effects only
export async function executePlanVideo(input: PlanVideoInput): Promise<PlanVideoResult> {
  const prompt = buildPlanVideoPrompt(input.topic, input.options);
  const llmOutput = await callLLM(prompt); // injectable dependency
  const result = parsePlanVideoResult(llmOutput);
  return result;
}
```

**Files to refactor:**
- `shared/src/services/ai/production/tools/contentTools.ts`
- `shared/src/services/ai/production/tools/mediaTools.ts`
- `shared/src/services/ai/production/tools/statusTools.ts`
- `shared/src/services/ai/production/tools/storyTools.ts`
- `shared/src/services/ai/subagents/contentSubagent.ts`
- `shared/src/services/ai/subagents/mediaSubagent.ts`
- `shared/src/services/ai/subagents/enhancementExportSubagent.ts`

#### Step 1.2: Eliminate Global Singleton State

**Target: `setGlobalProgressCallback()` in `contentTools.ts`**

Replace the global progress callback with an explicitly passed context object:

```typescript
// Before (global singleton)
let globalProgressCallback: ((p: ProductionProgress) => void) | null = null;
export function setGlobalProgressCallback(cb: typeof globalProgressCallback) { ... }

// After (explicit context)
interface ToolExecutionContext {
  sessionId: string;
  onProgress?: (p: ProductionProgress) => void;
  signal?: AbortSignal;
}
```

This must be done before XState migration because XState actors communicate through events, not shared globals.

#### Step 1.3: Abstract Store Access Behind an Interface

**Target: Direct `productionStore.get()` / `productionStore.set()` calls scattered everywhere**

Create a repository interface:

```typescript
interface ProductionRepository {
  getState(sessionId: string): Promise<ProductionState | null>;
  updateState(sessionId: string, updates: Partial<ProductionState>): Promise<void>;
  createSession(sessionId: string, initial?: Partial<ProductionState>): Promise<void>;
  deleteSession(sessionId: string): Promise<void>;
}
```

Implementations: `InMemoryProductionRepository` (current behavior), `PersistentProductionRepository` (adds IndexedDB + cloud autosave).

This allows XState machines to interact with state through a clean interface rather than direct Map mutations.

#### Step 1.4: Isolate LLM Calls Behind an Interface

**Target: Direct `ChatGoogleGenerativeAI` / `modelWithTools.invoke()` calls**

```typescript
interface LLMService {
  invoke(messages: LangChainMessage[], tools?: ToolDefinition[]): Promise<LLMResponse>;
}
```

This makes XState machines testable with mock LLMs and allows swapping Gemini for other models without touching state logic.

---

### Phase 2: Design XState Machine Schemas (2-3 days)

#### Step 2.1: Production Pipeline Machine (Highest Priority)

This is the most complex machine. Design it with hierarchical states:

```
productionPipeline
├── idle
├── running
│   ├── analyzingIntent
│   ├── importStage (optional)
│   │   ├── invoking
│   │   ├── completed
│   │   └── failed → skipped
│   ├── contentStage (hierarchical)
│   │   ├── initializing
│   │   ├── planning
│   │   ├── narrating
│   │   ├── validating
│   │   │   ├── passed
│   │   │   └── failed → adjusting
│   │   └── completed
│   ├── mediaStage
│   │   ├── generatingVisuals
│   │   ├── planningSFX
│   │   └── completed
│   ├── enhancementExportStage
│   │   ├── mixingAudio
│   │   ├── generatingSubtitles
│   │   ├── exporting
│   │   └── completed
│   └── finalizing
├── complete
├── error
└── cancelled
```

Key design decisions:
- Each subagent delegation becomes an **invoked actor** (`invoke`)
- Quality validation loop becomes a **nested state with `always` transitions**
- Session ID propagation becomes part of **context assignment on state entry**
- Dedup guard becomes an **explicit guarded transition**

#### Step 2.2: Job Queue Machine

```
jobLifecycle
├── pending
├── uploading
│   └── [persistent: frameManifest accumulation]
├── queued
├── recovering (transient, startup-only)
├── encoding
│   └── [invoked: worker actor]
├── complete
├── failed
│   └── [guard: retryCount < maxRetries → queued]
```

Design this as a **spawning machine** — the parent `jobQueueMachine` spawns child `jobLifecycleMachine` instances for each job.

#### Step 2.3: Story Pipeline Machine

```
storyPipeline
├── idle
├── breakdown
├── screenplay
├── characters
├── voiceover
├── visuals (with nested progress)
├── characterRefs
├── complete
└── error
```

Simplest machine — linear with no loops. Good first migration candidate for a proof-of-concept.

#### Step 2.4: Export Machine (Client-Side)

```
exportMachine
├── idle
├── configuring (settings selection)
├── exporting
│   ├── initializing
│   ├── uploading (chunk by chunk)
│   ├── queued
│   ├── encoding (progress via SSE)
│   └── finalizing
├── complete
├── cancelled
└── error
```

#### Step 2.5: Generation Machine (Client-Side Zustand Replacement)

```
generationMachine
├── idle
├── transcribing
├── planning
├── generatingImages
├── generatingMusic
├── complete
└── error
```

This replaces the `GenerationSlice` + boolean flags with a single deterministic state.

---

### Phase 3: Integration Strategy (2-3 days)

#### Step 3.1: Adapter Pattern for Backward Compatibility

During migration, both systems will coexist. Create adapter functions:

```typescript
// adapter.ts — bridges old callback-based API to XState events
function productionProgressAdapter(actor: ActorRef): (p: ProductionProgress) => void {
  return (progress) => {
    actor.send({ type: 'PROGRESS_UPDATE', progress });
  };
}

// Bridge XState state to Zustand-compatible shape
function stateToZustandShape(state: StateFrom<typeof productionMachine>): Partial<AppStore> {
  return {
    generationStage: mapXStateToGenerationStage(state),
    generationProgress: state.context.progress,
    // ...
  };
}
```

#### Step 3.2: SSE Integration

The current SSE client (`productionApi.ts:98-152`) manages its own state via closure variables. Redesign as an XState actor:

```typescript
const sseClientMachine = createMachine({
  id: 'sseClient',
  initial: 'connecting',
  states: {
    connecting: { invoke: { src: 'connectSSE', onDone: 'connected', onError: 'reconnecting' } },
    connected: { on: { EVENT_RECEIVED: { actions: 'forwardEvent' }, COMPLETE: 'done' } },
    reconnecting: { on: { ... }, after: { [delay]: 'connecting' } },
    polling: { invoke: { src: 'pollSnapshot', ... } },
    done: { type: 'final' },
  }
});
```

This eliminates the manual reconnect logic and state tracking in closures.

#### Step 3.3: Persistence as XState Actors

The IndexedDB persistence layer (`persistence.ts`) becomes an invoked actor that receives events:

```
persistenceActor
├── listening for STATE_UPDATED events
├── debouncing writes (1s)
├── handling FLUSH requests (immediate write)
└── responding with PERSISTENCE_SUCCESS / PERSISTENCE_FAILED
```

---

### Phase 4: Testing Strategy (1-2 days)

#### Step 4.1: Model-Based Testing

For each machine, generate test paths:

```typescript
import { getShortestPaths, getSimplePaths } from '@xstate/test';

const productionMachine = createMachine(/* ... */);
const paths = getShortestPaths(productionMachine);

for (const path of paths) {
  test(path.description, async () => {
    // Mock LLM, tools, store
    // Traverse path
    // Assert final state and context
  });
}
```

#### Step 4.2: Specific Regression Tests

Test the previously identified race conditions:

| Test | Validates |
|---|---|
| Concurrent production runs don't clobber progress callbacks | RC-3 |
| Session ID from content stage propagates to media and export | RC-1 |
| Dedup guard prevents stuck `plan_video` loop | Implicit state #2 |
| Quality loop exits after 2 iterations regardless of score | Content loop guard |
| Job recovery two-pass survives crash between passes | RC-6 |
| Debounced persistence flushes on session completion | RC-7 |

#### Step 4.3: Snapshot Testing

Snapshot machine definitions to catch unintended state diagram changes:

```typescript
test('production machine matches snapshot', () => {
  expect(productionMachine).toMatchSnapshot();
});
```

---

### Phase 5: Migration Order (Recommended Sequence)

| Order | Machine | Rationale |
|---|---|---|
| 1 | **Story Pipeline** | Linear, no loops, cleanest code, lowest risk |
| 2 | **Generation Machine** (client) | Replaces Zustand booleans, immediate impossible-state elimination |
| 3 | **Export Machine** (client) | Replaces Zustand export slice |
| 4 | **Job Queue Machine** (server) | Well-documented state transitions, high value |
| 5 | **Parallel Execution Engine** | Medium complexity, isolated system |
| 6 | **Production Pipeline** (supervisor) | Most complex, migrate last after patterns established |

---

### Summary of Key Risks and Mitigations

| Risk | Mitigation |
|---|---|
| LLM non-determinism in supervisor agent | XState machines must not depend on LLM output structure; use guard functions with string matching |
| LangChain tool system incompatibility | Wrap LangChain tools as XState actors via adapter pattern |
| Zustand-XState coexistence period | Use `useSelector` from `@xstate/react` alongside Zustand; gradually replace slices |
| IndexedDB async operations in XState actions | Use `invoke` for async persistence, never in `actions` |
| SSE reconnection complexity | Formalize as state machine (Phase 3.2) rather than closure-based reconnect |
| Bundle size impact (~15KB for XState) | Tree-shakeable; only import `createMachine` and needed utilities |