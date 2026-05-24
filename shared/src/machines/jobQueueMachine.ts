/**
 * Job Lifecycle Machine — Server-side render job state machine.
 *
 * States: pending → uploading → queued → recovering (transient) → encoding → complete / failed
 *
 * The `uploading` state accumulates a frame manifest chunk by chunk.
 * The `recovering` state is transient (startup-only) and auto-transitions.
 * The `failed` state has a guarded retry transition back to `queued`.
 *
 * The parent `jobQueueMachine` spawns one `jobLifecycleMachine` per job.
 */

import { setup, assign } from 'xstate';
import type {
    JobLifecycleContext,
    JobLifecycleEvent,
    JobStatus,
    FrameChecksum,
    EncodingConfig,
} from './types';

const DEFAULT_ENCODING_CONFIG: EncodingConfig = {
    fps: 24,
    encoder: 'libx264',
    quality: 21,
};

export const jobLifecycleMachine = setup({
    types: {
        context: {} as JobLifecycleContext,
        events: {} as JobLifecycleEvent,
    },
    guards: {
        canRetry: ({ context }) => context.retryCount < context.maxRetries,
        retriesExhausted: ({ context }) => context.retryCount >= context.maxRetries,
        allFramesReceived: ({ context }) =>
            context.frameManifest.totalFrames > 0 &&
            context.frameManifest.receivedFrames >= context.frameManifest.totalFrames,
    },
    actions: {
        initJob: assign({
            sessionId: ({ event }) => {
                if (event.type !== 'CREATE') return '';
                return event.sessionId;
            },
            config: ({ event, context }) => {
                if (event.type !== 'CREATE') return context.config;
                return { ...DEFAULT_ENCODING_CONFIG, ...event.config };
            },
            createdAt: () => Date.now(),
        }),

        recordChunk: assign({
            frameManifest: ({ context, event }) => {
                if (event.type !== 'CHUNK_RECEIVED') return context.frameManifest;
                const checksum = event.checksum;
                return {
                    ...context.frameManifest,
                    receivedFrames: context.frameManifest.receivedFrames + 1,
                    checksums: {
                        ...context.frameManifest.checksums,
                        [checksum.frameIndex]: checksum,
                    },
                };
            },
        }),

        finalizeManifest: assign({
            frameManifest: ({ context, event }) => {
                if (event.type !== 'FINALIZE') return context.frameManifest;
                const totalFrames = event.totalFrames;
                const receivedIndices = Object.keys(context.frameManifest.checksums).map(Number);
                const missingFrames: number[] = [];
                for (let i = 0; i < totalFrames; i++) {
                    if (!receivedIndices.includes(i)) {
                        missingFrames.push(i);
                    }
                }
                return {
                    ...context.frameManifest,
                    totalFrames,
                    validated: missingFrames.length === 0,
                    missingFrames,
                };
            },
        }),

        assignWorker: assign({
            workerId: ({ event }) => {
                if (event.type !== 'WORKER_READY') return null;
                return event.workerId;
            },
            lastHeartbeat: () => Date.now(),
            startedAt: () => Date.now(),
        }),

        updateHeartbeat: assign({
            lastHeartbeat: () => Date.now(),
        }),

        updateProgress: assign({
            progress: ({ event }) => {
                if (event.type !== 'PROGRESS_UPDATE') return 0;
                return event.progress;
            },
            currentFrame: ({ event }) => {
                if (event.type !== 'PROGRESS_UPDATE') return 0;
                return event.currentFrame;
            },
        }),

        markEncodingComplete: assign({
            outputPath: ({ event }) => {
                if (event.type !== 'ENCODING_COMPLETE') return null;
                return event.outputPath;
            },
            completedAt: () => Date.now(),
            progress: () => 100,
        }),

        recordError: assign({
            lastError: ({ event }) => {
                if (event.type === 'ENCODING_FAILED') return event.error;
                if (event.type === 'STALL') return 'Worker stall detected';
                if (event.type === 'TIMEOUT') return 'Job timed out';
                return null;
            },
        }),

        incrementRetry: assign({
            retryCount: ({ context }) => context.retryCount + 1,
            workerId: () => null,
            lastHeartbeat: () => null,
            lastError: () => null,
        }),
    },
}).createMachine({
    id: 'jobLifecycle',
    initial: 'pending',
    context: {
        jobId: '',
        sessionId: '',
        status: 'pending',
        config: DEFAULT_ENCODING_CONFIG,
        frameManifest: {
            totalFrames: 0,
            receivedFrames: 0,
            checksums: {},
            validated: false,
            missingFrames: [],
        },
        progress: 0,
        currentFrame: 0,
        retryCount: 0,
        maxRetries: 3,
        workerId: null,
        lastHeartbeat: null,
        lastError: null,
        createdAt: 0,
        startedAt: null,
        completedAt: null,
        outputPath: null,
    },
    states: {
        pending: {
            on: {
                CREATE: {
                    target: 'uploading',
                    actions: 'initJob',
                },
            },
        },
        uploading: {
            on: {
                CHUNK_RECEIVED: {
                    target: 'uploading',
                    actions: 'recordChunk',
                    reenter: false,
                },
                FINALIZE: [
                    {
                        target: 'queued',
                        actions: 'finalizeManifest',
                        guard: 'allFramesReceived',
                    },
                    {
                        target: 'queued',
                        actions: 'finalizeManifest',
                    },
                ],
            },
        },
        queued: {
            on: {
                RECOVERY_PASS_1: {
                    target: 'recovering',
                },
                WORKER_READY: {
                    target: 'encoding',
                    actions: 'assignWorker',
                },
            },
        },
        recovering: {
            always: [
                {
                    target: 'queued',
                },
            ],
        },
        encoding: {
            on: {
                PROGRESS_UPDATE: {
                    target: 'encoding',
                    actions: 'updateProgress',
                    reenter: false,
                },
                HEARTBEAT: {
                    target: 'encoding',
                    actions: 'updateHeartbeat',
                    reenter: false,
                },
                ENCODING_COMPLETE: {
                    target: 'complete',
                    actions: 'markEncodingComplete',
                },
                ENCODING_FAILED: {
                    target: 'failed',
                    actions: 'recordError',
                },
                STALL: {
                    target: 'failed',
                    actions: 'recordError',
                },
                TIMEOUT: {
                    target: 'failed',
                    actions: 'recordError',
                },
            },
        },
        complete: {
            type: 'final',
        },
        failed: {
            on: {
                RETRY: [
                    {
                        target: 'queued',
                        guard: 'canRetry',
                        actions: 'incrementRetry',
                    },
                    {
                        target: 'failed',
                    },
                ],
            },
        },
    },
});

// ============================================================================
// Job Queue Machine — Parent that manages job lifecycle instances
// ============================================================================

export interface JobQueueContext {
    activeJobs: Map<string, { jobId: string; sessionId: string; status: JobStatus }>;
    maxConcurrentJobs: number;
}

export type JobQueueEvent =
    | { type: 'SUBMIT_JOB'; jobId: string; sessionId: string; config: Partial<EncodingConfig> }
    | { type: 'JOB_COMPLETED'; jobId: string; outputPath: string }
    | { type: 'JOB_FAILED'; jobId: string; error: string }
    | { type: 'CLEANUP_JOB'; jobId: string }
    | { type: 'SHUTDOWN' };

export const jobQueueMachine = setup({
    types: {
        context: {} as JobQueueContext,
        events: {} as JobQueueEvent,
    },
}).createMachine({
    id: 'jobQueue',
    initial: 'running',
    context: {
        activeJobs: new Map(),
        maxConcurrentJobs: 4,
    },
    states: {
        running: {
            on: {
                SUBMIT_JOB: [
                    {
                        target: 'running',
                        guard: ({ context }) => context.activeJobs.size < context.maxConcurrentJobs,
                        actions: assign({
                            activeJobs: ({ context, event }) => {
                                const next = new Map(context.activeJobs);
                                next.set(event.jobId, {
                                    jobId: event.jobId,
                                    sessionId: event.sessionId,
                                    status: 'pending' as JobStatus,
                                });
                                return next;
                            },
                        }),
                    },
                ],
                JOB_COMPLETED: {
                    target: 'running',
                    actions: assign({
                        activeJobs: ({ context, event }) => {
                            const next = new Map(context.activeJobs);
                            next.delete(event.jobId);
                            return next;
                        },
                    }),
                },
                JOB_FAILED: {
                    target: 'running',
                    actions: assign({
                        activeJobs: ({ context, event }) => {
                            const next = new Map(context.activeJobs);
                            next.delete(event.jobId);
                            return next;
                        },
                    }),
                },
                CLEANUP_JOB: {
                    target: 'running',
                    actions: assign({
                        activeJobs: ({ context, event }) => {
                            const next = new Map(context.activeJobs);
                            next.delete(event.jobId);
                            return next;
                        },
                    }),
                },
                SHUTDOWN: {
                    target: 'shutdown',
                },
            },
        },
        shutdown: {
            type: 'final',
        },
    },
});
