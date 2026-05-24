/**
 * XState Machines — Barrel Export
 *
 * Machine definitions for all state machines in the application.
 *
 * Migration order (per blueprint Phase 5):
 *   1. Story Pipeline     — linear, no loops, lowest risk
 *   2. Generation Machine — replaces Zustand boolean flags
 *   3. Export Machine      — replaces Zustand export slice
 *   4. Job Queue           — server-side, well-documented states
 *   5. Content Quality     — nested hierarchical quality loop
 *   6. Production Pipeline — most complex, last
 *   7. SSE Client          — supporting machine for production event streaming
 */

export * from './types';

export { storyPipelineMachine } from './storyPipelineMachine';
export { generationMachine } from './generationMachine';
export { exportMachine } from './exportMachine';
export { jobLifecycleMachine, jobQueueMachine } from './jobQueueMachine';
export { contentQualityLoopMachine } from './contentQualityLoopMachine';
export { productionPipelineMachine } from './productionPipelineMachine';
export { sseClientMachine } from './sseClientMachine';

// Phase 3 — Integration helpers
export * from './adapters';
export {
    createPersistenceLogic,
    DEFAULT_PERSISTENCE_DEBOUNCE_MS,
    type PersistenceInputEvent,
    type PersistenceOutputEvent,
    type PersistenceActorInput,
} from './actors/persistenceActor';
export {
    createSSEConnectionLogic,
    type SSEConnectionInput,
    type SSEConnectionInputEvent,
    type SSEConnectionOutputEvent,
    type EventSourceLike,
    type EventSourceFactory,
} from './actors/sseConnectionActor';
export {
    startJobLifecycleActor,
    syncJobToMachine,
    jobStatusFromActor,
    diffJobStatus,
    type JobLifecycleActor,
} from './actors/jobLifecycleAdapter';
export { parallelTaskMachine } from './parallelTaskMachine';
export { parallelEngineMachine } from './parallelEngineMachine';
export {
    startTaskActor,
    startEngineActor,
    syncTaskToMachine,
    taskStateFromActor,
    diffTaskState,
    type ParallelTaskActor,
    type ParallelEngineActor,
} from './actors/parallelExecutionAdapter';
export {
    startProductionPipelineActor,
    syncProgressToMachine,
    imperativeStageFromActor,
    diffPipelineStage,
    type ProductionPipelineActor,
    type StartProductionInput,
} from './actors/productionPipelineAdapter';
