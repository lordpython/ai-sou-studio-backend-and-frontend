/**
 * Job Lifecycle Adapter — Phase 5 step 4 (Stage 4a, shadow mode).
 *
 * The server's `JobQueueManager` (server/services/jobQueue/index.ts) is a
 * 600-line imperative class that owns disk persistence, worker dispatch,
 * timeout monitoring, and SSE broadcasting. Wholesale replacement is the
 * eventual goal (Stage 4b) but lands a lot of risk at once.
 *
 * This adapter lets the existing class run unchanged while spawning a
 * `jobLifecycleMachine` actor per job in parallel. Each imperative status
 * update calls into one of the helpers below, which translate to the
 * appropriate event. Divergence between the class's `job.status` and the
 * actor's `value` becomes a bug visible in tests.
 *
 * When the class is ready to migrate, callers swap their reads from
 * `job.status` to `actor.getSnapshot().value` and the imperative logic
 * collapses around the machine.
 */

import { type Actor, createActor } from 'xstate';

import { jobLifecycleMachine } from '../jobQueueMachine';
import type {
    EncodingConfig,
    FrameChecksum,
    JobLifecycleEvent,
    JobStatus,
} from '../types';

export type JobLifecycleActor = Actor<typeof jobLifecycleMachine>;

/**
 * Spawn a fresh job lifecycle actor and immediately fire the CREATE event.
 * The returned actor is started and ready to receive lifecycle events.
 */
export function startJobLifecycleActor(
    sessionId: string,
    config: Partial<EncodingConfig> = {},
): JobLifecycleActor {
    const actor = createActor(jobLifecycleMachine).start();
    actor.send({ type: 'CREATE', sessionId, config });
    return actor;
}

/**
 * Translate a JobQueueManager imperative call into the machine event(s) that
 * mirror it. Idempotent — calling twice with the same payload only advances
 * the actor on the first call (the machine ignores events not legal in the
 * current state).
 */
export function syncJobToMachine(
    actor: JobLifecycleActor,
    update:
        | { kind: 'chunkReceived'; checksum: FrameChecksum }
        | { kind: 'finalize'; totalFrames: number }
        | { kind: 'recoveryPass1'; jobId: string }
        | { kind: 'workerReady'; workerId: string }
        | { kind: 'heartbeat'; workerId: string }
        | { kind: 'progress'; progress: number; currentFrame: number; encodingSpeed?: string }
        | { kind: 'encodingComplete'; outputPath: string; outputSize: number }
        | { kind: 'encodingFailed'; error: string }
        | { kind: 'timeout' }
        | { kind: 'stall' }
        | { kind: 'retry' },
): void {
    const event = toEvent(update);
    if (event) actor.send(event);
}

function toEvent(
    update: Parameters<typeof syncJobToMachine>[1],
): JobLifecycleEvent | null {
    switch (update.kind) {
        case 'chunkReceived':
            return { type: 'CHUNK_RECEIVED', frameIndex: update.checksum.frameIndex, checksum: update.checksum };
        case 'finalize':
            return { type: 'FINALIZE', totalFrames: update.totalFrames };
        case 'recoveryPass1':
            return { type: 'RECOVERY_PASS_1', jobId: update.jobId };
        case 'workerReady':
            return { type: 'WORKER_READY', workerId: update.workerId };
        case 'heartbeat':
            return { type: 'HEARTBEAT', workerId: update.workerId };
        case 'progress':
            return {
                type: 'PROGRESS_UPDATE',
                progress: update.progress,
                currentFrame: update.currentFrame,
                encodingSpeed: update.encodingSpeed,
            };
        case 'encodingComplete':
            return { type: 'ENCODING_COMPLETE', outputPath: update.outputPath, outputSize: update.outputSize };
        case 'encodingFailed':
            return { type: 'ENCODING_FAILED', error: update.error };
        case 'timeout':
            return { type: 'TIMEOUT' };
        case 'stall':
            return { type: 'STALL' };
        case 'retry':
            return { type: 'RETRY' };
        default:
            return null;
    }
}

/**
 * Map an actor snapshot back to the imperative `JobStatus` string the class
 * already exposes through `job.status`. Used by the shadow-mode invariant
 * checks: "actor and class agree on every transition."
 */
export function jobStatusFromActor(actor: JobLifecycleActor): JobStatus {
    const value = actor.getSnapshot().value;
    if (typeof value !== 'string') {
        // The lifecycle machine has no nested states; this branch is
        // defensive in case future revisions add some.
        return Object.keys(value)[0] as JobStatus;
    }
    switch (value) {
        case 'pending':
        case 'uploading':
        case 'queued':
        case 'recovering':
        case 'encoding':
        case 'complete':
        case 'failed':
            return value;
        default:
            return 'pending';
    }
}

/**
 * Compare a class-side status string against the machine's view. Returns
 * null if they agree, a diff message if they disagree. Use this in shadow
 * mode to surface drift.
 */
export function diffJobStatus(
    classStatus: JobStatus,
    actor: JobLifecycleActor,
): string | null {
    const machineStatus = jobStatusFromActor(actor);
    if (classStatus === machineStatus) return null;
    return `class=${classStatus} machine=${machineStatus}`;
}
