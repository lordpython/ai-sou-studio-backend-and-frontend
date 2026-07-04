/**
 * Parallel Engine Machine — Engine-level lifecycle for ParallelExecutionEngine.
 *
 * States: idle → executing → idle | cancelled
 *
 * The engine tracks aggregate task counters in context. Tasks themselves are
 * managed by `parallelTaskMachine` actors spawned per task; the engine
 * machine only tracks the rollup.
 */

import { setup, assign } from 'xstate';
import type { ParallelEngineContext, ParallelEngineEvent } from '@studio/shared/src/machines/types';

export const parallelEngineMachine = setup({
    types: {
        context: {} as ParallelEngineContext,
        events: {} as ParallelEngineEvent,
    },
    actions: {
        initExecution: assign({
            queuedTasks: ({ event, context }) => {
                if (event.type !== 'SUBMIT_TASKS') return context.queuedTasks;
                return event.count;
            },
            totalTasks: ({ event, context }) => {
                if (event.type !== 'SUBMIT_TASKS') return context.totalTasks;
                return event.count;
            },
            completedTasks: () => 0,
            failedTasks: () => 0,
            inProgressTasks: () => 0,
            isCancelled: () => false,
        }),

        markStarted: assign({
            queuedTasks: ({ context }) => Math.max(0, context.queuedTasks - 1),
            inProgressTasks: ({ context }) => context.inProgressTasks + 1,
        }),

        markCompleted: assign({
            inProgressTasks: ({ context }) => Math.max(0, context.inProgressTasks - 1),
            completedTasks: ({ context }) => context.completedTasks + 1,
        }),

        markFailed: assign({
            inProgressTasks: ({ context }) => Math.max(0, context.inProgressTasks - 1),
            failedTasks: ({ context }) => context.failedTasks + 1,
        }),

        markRetried: assign({
            // A retried task moves back to inProgress on its next EXECUTE; on
            // FAILURE it already left inProgress, so re-add it here.
            inProgressTasks: ({ context }) => context.inProgressTasks + 1,
            failedTasks: ({ context }) => Math.max(0, context.failedTasks - 1),
        }),

        markCancelled: assign({
            isCancelled: () => true,
        }),
    },
    guards: {
        allTasksFinished: ({ context }) =>
            context.inProgressTasks === 0 &&
            context.queuedTasks === 0 &&
            context.completedTasks + context.failedTasks >= context.totalTasks &&
            context.totalTasks > 0,
    },
}).createMachine({
    id: 'parallelEngine',
    initial: 'idle',
    context: {
        executionId: '',
        totalTasks: 0,
        completedTasks: 0,
        failedTasks: 0,
        inProgressTasks: 0,
        queuedTasks: 0,
        concurrencyLimit: 3,
        isCancelled: false,
    },
    states: {
        idle: {
            on: {
                SUBMIT_TASKS: {
                    target: 'executing',
                    actions: 'initExecution',
                },
            },
        },
        executing: {
            // The engine wrapper decides when execution is over; it sends
            // ALL_COMPLETE explicitly. We deliberately do not auto-bounce to
            // `idle` from a guard on the counters: a task that just hit
            // `failed` may be eligible for TASK_RETRIED, so completed+failed
            // hitting `totalTasks` is not necessarily terminal.
            on: {
                TASK_STARTED: { actions: 'markStarted' },
                TASK_COMPLETED: { actions: 'markCompleted' },
                TASK_FAILED: { actions: 'markFailed' },
                TASK_RETRIED: { actions: 'markRetried' },
                ALL_COMPLETE: { target: 'idle' },
                CANCEL: { target: 'cancelled', actions: 'markCancelled' },
            },
        },
        cancelled: {
            on: {
                SUBMIT_TASKS: {
                    target: 'executing',
                    actions: 'initExecution',
                },
            },
        },
    },
});
