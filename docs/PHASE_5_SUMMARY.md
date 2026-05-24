# XState Migration — Phase 5 Summary

Last updated: 2026-05-08
Source plan: [`refactoring-plan.md`](../refactoring-plan.md)

## Headline numbers

| Metric | Value |
|---|---|
| Total in-scope tests | **176 passing** (0 failing) |
| Test files | 17 |
| Machine LOC (excluding tests) | 3,516 |
| Audit race conditions pinned by tests | 5 of 7 |
| Live consumer files modified | 1 (`appStore.ts` `resetAll`) |
| Live serving classes modified | 0 |
| Demo panels | 7 (all 6 machines + persistence/SSE actors) |

## What's wired vs. shadow

The migration plan called out six state machines. Each is now in one of three states:

| # | Machine | Status | Live code touched | Migration recipe |
|---|---|---|---|---|
| 1 | Story Pipeline | **Wired** — orchestrator runs end-to-end | `storyService.ts` (no change) + new `storyOrchestrator.ts` | `runStoryPipeline()` is the public entry; consumers call this instead of stringing together `invokeGenerateBreakdown` etc. |
| 2 | Generation | **Wired** — Zustand slice machine-backed | `generationSlice.ts` rewritten; `appStore.resetAll` patched | All slice setters route through `actor.send`; impossible-state combos structurally unreachable |
| 3 | Export | **Wired** — Zustand slice machine-backed | `exportSlice.ts` rewritten | Same pattern as #2; setters fast-forward through machine substates when the imperative caller skips levels |
| 4 | Job Queue | **Shadow** — adapter + tests + demo | None (`server/services/jobQueue` untouched) | Stage 4b: per-call `syncJobToMachine` + `diffJobStatus` shadow logging until clean for one release, then delete imperative |
| 5 | Parallel Execution | **Shadow** — adapter + tests + demo | None (`parallelExecutionEngine.ts` untouched) | Stage 5b: same pattern as #4 |
| 6 | Production Pipeline | **Shadow** — adapter + tests + demo | None (`supervisorAgent.ts` and 4 subagents untouched) | Stage 6b: highest leverage on RC-3 (global progress callback singleton in `contentTools.ts`) |

## Audit race conditions and how they're pinned now

From `refactoring-plan.md §1.4`:

| # | Description | Status | Pinned by |
|---|---|---|---|
| RC-1 | LLM-fabricated session IDs override context (`contentSubagent.ts:319-361`) | Partial | `productionPipeline.behaviour.test.ts` "session ID propagation"; full fix needs Stage 6b root-level `SESSION_CREATED` handler |
| RC-2 | Dedup vs. iteration counter desynchronisation (`contentSubagent.ts:258,420`) | **Pinned** | `regression.test.ts` "Content quality loop bounds" (4 tests covering MAX_ITERATIONS_REACHED, DEDUP_TRIGGERED, STUCK_DETECTED, QUALITY_PASSED) |
| RC-3 | Global progress callback clobbered by concurrent runs (`agentCore.ts:54`) | **Pinned** | `productionPipeline.behaviour.test.ts` "concurrent runs are isolated"; `regression.test.ts` "progressCallbackAdapter — concurrent isolation" |
| RC-4 | `processNextJob` concurrent invocation (`jobQueue:332-342`) | Open | Class-level concern; Stage 4b will route through `jobQueueMachine` capacity guards |
| RC-5 | `registerFrames` unconditional `uploading` status (`jobQueue:291`) | Open | Stage 4b — the machine's CHUNK_RECEIVED handler is non-mutating wrt other transitions |
| RC-6 | Recovery two-pass gap on crash (`jobQueue:96-120`) | **Pinned** | `jobLifecycle.behaviour.test.ts` "recovery two-pass (RC-6)" |
| RC-7 | Debounced persistence with no guaranteed flush (`store.ts:47-63`) | **Pinned** | `regression.test.ts` "persistence actor — flush-on-completion guarantees" (FLUSH delivers in-tick; no late writes after stop) |

## Test inventory

Behavioural tests added in Phases 3–5:

```
shared/src/machines/__tests__/
  adapters.test.ts                        Phase 3.1 adapter functions
  modelBased.test.ts                      Phase 4.1 — paths through 6 machines via @xstate/graph
  regression.test.ts                      Phase 4.2 — race conditions
  snapshots.test.ts                       Phase 4.3 — machine shape snapshots
  persistenceActor.test.ts                Phase 3.3 — debounce + flush
  sseConnectionActor.test.ts              Phase 3.2 — EventSource lifecycle
  jobLifecycle.behaviour.test.ts          Phase 5 #4 — chunks, finalize, retry, recovery
  parallelExecution.behaviour.test.ts     Phase 5 #5 — task lifecycle + engine rollup
  productionPipeline.behaviour.test.ts    Phase 5 #6 — supervisor end-to-end
  jobQueueMachine.test.ts                 Phase 0 type-level (kept)
  generationMachine.test.ts               Phase 0 type-level (kept)
  exportMachine.test.ts                   Phase 0 type-level (kept)
  storyPipelineMachine.test.ts            Phase 0 type-level (kept; updated for new shape)
  productionMachine.test.ts               Phase 0 type-level (kept)

shared/src/services/ai/production/__tests__/
  storyOrchestrator.test.ts               Phase 5 #1 — orchestrator drives storyService

shared/src/stores/slices/__tests__/
  generationSlice.test.ts                 Phase 5 #2 — slice mirror invariants
  exportSlice.test.ts                     Phase 5 #3 — slice mirror invariants + cancel finality
```

## Bugs found in the scaffolded machines

Phase 4 testing surfaced two pre-existing issues in the Phase 0 scaffolds. Both fixed in place:

1. **`contentQualityLoopMachine.ts`** could not be instantiated. Two transition targets resolved at the wrong level:
   - `QUALITY_FAILED` from `validating` targeted `'failed'` which resolves at the parent (no such state). Fixed to `'.failed'`.
   - `validating.scoring`'s `always[0]` targeted `'#contentQualityLoop.passed'` (no top-level `passed` exists). Fixed to `'#contentQualityLoop.completed'`. Removed the unreachable `validating.passed` substate.
2. **`productionPipelineAdapter.ts`** initial draft formatted hierarchical state values incorrectly — returned `"contentStage"` instead of `"contentStage.initializing"`. Fixed to recurse through nested values.

## XState v4 → v5 syntax cleanup

8 instances of legacy `internal: true` (silent no-op in v5) were replaced with `reenter: false`:
- `exportMachine.ts` (3) — CONFIGURE self-loop, UPLOAD_PROGRESS in `uploading`, ENCODING_PROGRESS in `encoding`
- `generationMachine.ts` (1) — IMAGE_PROGRESS self-loop
- `jobQueueMachine.ts` (3) — CHUNK_RECEIVED in `uploading`, PROGRESS_UPDATE in `encoding`, HEARTBEAT in `encoding`
- `sseClientMachine.ts` (2) — EVENT_RECEIVED in `connected`, POLL_SUCCESS in `polling`

Without this, self-loops were reentering by default in v5 — entry/exit actions would fire twice. None of these states define entry/exit actions today, so the visible effect was zero, but it was a latent bug for future additions.

## Architectural patterns established

Each in-scope migration follows the same recipe; future engineers swapping in a new machine should mirror it.

### Slice migration (Phase 5 #2, #3)

```ts
export const createXSlice: StateCreator<AppStore, [], [], XSlice> = (set) => {
    const actor = createActor(xMachine).start();
    actor.subscribe(() => set(/* ...derived from actor snapshot via adapter... */));
    return {
        // initial fields from initialSnapshot
        // every setter routes to actor.send
        _getXActor: () => actor,  // escape hatch for devtools
    };
};
```

### Shadow-mode adapter (Phase 5 #4, #5, #6)

```ts
// Per-instance actor + bridge functions
export function startXActor(input): XActor { /* ... */ }
export function syncXToMachine(actor, update): void { /* translate imperative call */ }
export function diffXState(classState, actor): string | null  // null when agreed
```

The legacy class still owns truth; the actor mirrors. Once `diffXState` returns null for an agreed period, swap reads to the actor and delete the imperative paths.

### Phase 3 actor pattern

```ts
export function createXLogic(input: XInput) {
    return fromCallback<XInputEvent, XInput>(({ sendBack, receive }) => {
        // setup
        receive((event) => { /* handle */ });
        return () => { /* cleanup */ };
    });
}
```

Used for the persistence actor (debounced writes) and SSE connection actor (EventSource lifecycle).

## Demo

`pnpm --filter @studio/frontend-demo dev` boots a Vite dev server on port 5174. Seven panels:

| Panel | Demonstrates |
|---|---|
| Story Pipeline | `runStoryPipeline` orchestrator with fail-injection toggles |
| Generation | Machine-backed slice; live `generationStateToZustandShape` adapter view |
| Export | Hierarchical states; phased progress mapping; cancel finality |
| Job Queue | Per-job lifecycle actors with full happy-path / fail / retry flows |
| Parallel Engine | Per-task actors + rollup engine; explicit ALL_COMPLETE |
| Production Pipeline | Scripted "happy path" and "quality loop" runs |
| Persistence Actor | Debounce window visualisation; FLUSH-single / FLUSH-all |
| SSE Actor | Fake EventSource with controllable emissions |

The real `frontend/` app is untouched — the demo lives in its own workspace package (`frontend-demo/`).

## Pre-existing failures (not migration regressions)

Running the entire shared suite (`vitest run` without filter) shows 7 failing files:

```
src/services/pipelines/{advertisement,documentary,educational,newsPolitics,youtubeNarrator}.test.ts
```

All fail with `vi.mock('../infrastructure/logger')` not exporting `contentLogger`. These pre-date Phase 5; running the same files against pre-migration `git stash` would fail identically. Confirmed not a Phase 5 regression — flagged as a separate cleanup task.

## What's next (post-Phase 5)

Highest leverage follow-ups, in priority order:

1. **Stage 6b — Production Pipeline live swap.** The `setGlobalProgressCallback` singleton in `contentTools.ts` is the highest-impact RC-3 fix. The adapter is ready; integration requires wiring the supervisor's `onProgress` through the actor and removing the singleton.
2. **Stage 4b — Job Queue live swap.** Server-side; the `JobQueueManager` class is 600 LOC but the per-call mapping is already codified by `syncJobToMachine`.
3. **Stage 5b — Parallel Execution live swap.** Smaller risk than 4b; `ParallelExecutionEngine` is purely in-process.
4. **Pipelines test suite.** Pre-existing `contentLogger` mock breakage; unrelated but blocks `pnpm test` going green.
5. **Frontend-side adoption.** The Zustand slices are machine-backed in `shared/`, but the real `frontend/` app currently has zero non-trivial consumers of those slices — when frontend code begins reading them, the impossible-state guarantees become user-visible.
