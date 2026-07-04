/**
 * Parallel Task Machine — Per-task lifecycle inside ParallelExecutionEngine.
 *
 * States: queued → inProgress → (completed | retrying → inProgress | failed | cancelled)
 *
 * The engine spawns one actor per task. RETRY only re-enters `inProgress`
 * while `attempts < maxAttempts`; once the cap is hit, FAILURE routes
 * straight to `failed` and the actor reaches its final state.
 */

import { setup, assign } from 'xstate';
import type { ParallelTaskContext, ParallelTaskEvent } from '@studio/shared/src/machines/types';

export const parallelTaskMachine = setup({
    types: {
        context: {} as ParallelTaskContext,
        events: {} as ParallelTaskEvent,
    },
    guards: {
        canRetry: ({ context }) => context.attempts < context.maxAttempts,
        retriesExhausted: ({ context }) => context.attempts >= context.maxAttempts,
    },
    actions: {
        markStarted: assign({
            startTime: () => Date.now(),
            attempts: ({ context }) => context.attempts + 1,
            error: () => null,
        }),

        recordSuccess: assign({
            result: ({ event }) => {
                if (event.type !== 'SUCCESS') return null;
                return event.result;
            },
            endTime: () => Date.now(),
            error: () => null,
        }),

        recordFailure: assign({
            error: ({ event }) => {
                if (event.type !== 'FAILURE') return null;
                return event.error;
            },
            endTime: () => Date.now(),
        }),

        clearError: assign({
            error: () => null,
        }),
    },
}).createMachine({
    id: 'parallelTask',
    initial: 'queued',
    context: {
        taskId: '',
        taskType: 'research',
        state: 'queued',
        attempts: 0,
        maxAttempts: 3,
        startTime: null,
        endTime: null,
        result: null,
        error: null,
    },
    states: {
        queued: {
            on: {
                EXECUTE: { target: 'inProgress', actions: 'markStarted' },
                START: { target: 'inProgress', actions: 'markStarted' },
                CANCEL: { target: 'cancelled' },
            },
        },
        inProgress: {
            on: {
                SUCCESS: { target: 'completed', actions: 'recordSuccess' },
                FAILURE: [
                    {
                        target: 'retrying',
                        guard: 'canRetry',
                        actions: 'recordFailure',
                    },
                    {
                        target: 'failed',
                        actions: 'recordFailure',
                    },
                ],
                MAX_RETRIES_EXCEEDED: { target: 'failed', actions: 'recordFailure' },
                CANCEL: { target: 'cancelled' },
            },
        },
        retrying: {
            on: {
                RETRY: { target: 'inProgress', actions: ['markStarted', 'clearError'] },
                MAX_RETRIES_EXCEEDED: { target: 'failed' },
                CANCEL: { target: 'cancelled' },
            },
        },
        completed: { type: 'final' },
        failed: { type: 'final' },
        cancelled: { type: 'final' },
    },
});
