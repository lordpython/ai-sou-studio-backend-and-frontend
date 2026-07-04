/**
 * XState Machines — Barrel Export (isomorphic core)
 *
 * Only the server-safe machines remain in @studio/shared:
 *   - types (job / machine context types)
 *   - jobQueueMachine + jobLifecycleMachine
 *   - actors/jobLifecycleAdapter
 *
 * All client-only machines (generation, export, story pipeline, SSE client,
 * production pipeline, parallel engine/task, content quality loop, adapters,
 * and the SSE/persistence/parallel/production actors) now live in
 * @studio/client/src/machines.
 */

export * from './types';

export { jobLifecycleMachine, jobQueueMachine } from './jobQueueMachine';

export {
    startJobLifecycleActor,
    syncJobToMachine,
    jobStatusFromActor,
    diffJobStatus,
    type JobLifecycleActor,
} from './actors/jobLifecycleAdapter';
