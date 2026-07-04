/**
 * XState Machines — Barrel Export (browser-only)
 *
 * Client-side machines moved out of @studio/shared. Server-safe machines
 * (jobQueueMachine, jobLifecycleMachine, jobLifecycleAdapter) and machine
 * context types remain in @studio/shared/src/machines.
 */

export { storyPipelineMachine } from './storyPipelineMachine';
export { generationMachine } from './generationMachine';
export { exportMachine } from './exportMachine';
export { contentQualityLoopMachine } from './contentQualityLoopMachine';
export { productionPipelineMachine } from './productionPipelineMachine';
export { sseClientMachine } from './sseClientMachine';
export { parallelTaskMachine } from './parallelTaskMachine';
export { parallelEngineMachine } from './parallelEngineMachine';

// Adapters — bridge legacy callback/store APIs to XState actor events.
export {
    progressCallbackAdapter,
    sseEventToActorEvent,
    generationStateToZustandShape,
    exportStateToZustandShape,
    type GenerationZustandShape,
    type ExportZustandShape,
} from './adapters';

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
