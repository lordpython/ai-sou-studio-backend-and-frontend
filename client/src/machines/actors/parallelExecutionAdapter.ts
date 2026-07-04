/**
 * Parallel Execution Adapter — Phase 5 step 5 (Stage 5a, shadow mode).
 *
 * Same shadow pattern as the job-lifecycle adapter. The live
 * `ParallelExecutionEngine` class (526 LOC) is unchanged; this module spawns
 * one `parallelTaskMachine` actor per task plus a single
 * `parallelEngineMachine` actor for the rollup, lets callers translate
 * imperative method calls into machine events, and exposes diff helpers so
 * shadow-mode logging can flag drift before the production swap.
 */

import { type Actor, createActor } from 'xstate';

import { parallelTaskMachine } from '../parallelTaskMachine';
import { parallelEngineMachine } from '../parallelEngineMachine';
import type { TaskState, TaskType } from '@studio/shared/src/machines/types';

export type ParallelTaskActor = Actor<typeof parallelTaskMachine>;
export type ParallelEngineActor = Actor<typeof parallelEngineMachine>;

export function startTaskActor(
    taskId: string,
    taskType: TaskType,
    maxAttempts = 3,
): ParallelTaskActor {
    const actor = createActor(parallelTaskMachine, {
        input: undefined,
        snapshot: parallelTaskMachine.resolveState({
            value: 'queued',
            context: {
                taskId,
                taskType,
                state: 'queued',
                attempts: 0,
                maxAttempts,
                startTime: null,
                endTime: null,
                result: null,
                error: null,
            },
        }) as never,
    });
    actor.start();
    return actor;
}

export function startEngineActor(concurrencyLimit = 3): ParallelEngineActor {
    const actor = createActor(parallelEngineMachine, {
        snapshot: parallelEngineMachine.resolveState({
            value: 'idle',
            context: {
                executionId: '',
                totalTasks: 0,
                completedTasks: 0,
                failedTasks: 0,
                inProgressTasks: 0,
                queuedTasks: 0,
                concurrencyLimit,
                isCancelled: false,
            },
        }) as never,
    });
    actor.start();
    return actor;
}

/**
 * Translate a per-task imperative call into the machine event(s) that mirror
 * it. Idempotent — events not legal in the current state are dropped.
 */
export function syncTaskToMachine(
    actor: ParallelTaskActor,
    update:
        | { kind: 'execute' }
        | { kind: 'success'; result: unknown }
        | { kind: 'failure'; error: Error }
        | { kind: 'retry' }
        | { kind: 'maxRetriesExceeded' }
        | { kind: 'cancel' },
): void {
    switch (update.kind) {
        case 'execute':
            actor.send({ type: 'EXECUTE' });
            break;
        case 'success':
            actor.send({ type: 'SUCCESS', result: update.result });
            break;
        case 'failure':
            actor.send({ type: 'FAILURE', error: update.error });
            break;
        case 'retry':
            actor.send({ type: 'RETRY' });
            break;
        case 'maxRetriesExceeded':
            actor.send({ type: 'MAX_RETRIES_EXCEEDED' });
            break;
        case 'cancel':
            actor.send({ type: 'CANCEL' });
            break;
    }
}

/**
 * Map a task actor snapshot back to the imperative `TaskState` string so
 * shadow-mode comparisons can use the live class's vocabulary.
 */
export function taskStateFromActor(actor: ParallelTaskActor): TaskState {
    const value = actor.getSnapshot().value;
    if (typeof value !== 'string') return 'queued';
    switch (value) {
        case 'queued':
            return 'queued';
        case 'inProgress':
            return 'in-progress';
        case 'completed':
            return 'completed';
        case 'failed':
            return 'failed';
        case 'cancelled':
            return 'cancelled';
        case 'retrying':
            // The class doesn't have a dedicated "retrying" state; it
            // re-queues failed-but-retryable tasks. Map to "queued" so the
            // diff helper sees them as equivalent.
            return 'queued';
        default:
            return 'queued';
    }
}

export function diffTaskState(
    classState: TaskState,
    actor: ParallelTaskActor,
): string | null {
    const machineState = taskStateFromActor(actor);
    if (classState === machineState) return null;
    return `class=${classState} machine=${machineState}`;
}
