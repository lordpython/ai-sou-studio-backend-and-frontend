/**
 * Export Machine — Client-side export workflow Zustand replacement.
 *
 * Hierarchical states:
 *   idle → configuring → exporting (initializing → uploading → queued → encoding → finalizing) → complete
 *   Any state can transition to `cancelled` or `error`.
 *
 * The `exporting` parent state groups the server-side job lifecycle that
 * the client observes via SSE. The machine does NOT manage the server-side
 * encoding — it tracks client-side progress for the UI.
 */

import { setup, assign } from 'xstate';
import type {
    ExportMachineContext,
    ExportMachineEvent,
} from '@studio/shared/src/machines/types';

export const exportMachine = setup({
    types: {
        context: {} as ExportMachineContext,
        events: {} as ExportMachineEvent,
    },
    actions: {
        applyConfig: assign({
            format: ({ event, context }) => {
                if (event.type !== 'CONFIGURE') return context.format;
                return event.format ?? context.format;
            },
            quality: ({ event, context }) => {
                if (event.type !== 'CONFIGURE') return context.quality;
                return event.quality ?? context.quality;
            },
            aspectRatio: ({ event, context }) => {
                if (event.type !== 'CONFIGURE') return context.aspectRatio;
                return event.aspectRatio ?? context.aspectRatio;
            },
            includeAudio: ({ event, context }) => {
                if (event.type !== 'CONFIGURE') return context.includeAudio;
                return event.includeAudio ?? context.includeAudio;
            },
        }),

        initExport: assign({
            jobId: ({ event }) => {
                if (event.type !== 'START_EXPORT') return null;
                return event.jobId;
            },
            progress: () => 0,
            exportedUrl: () => null,
            error: () => null,
        }),

        updateUploadProgress: assign({
            progress: ({ event }) => {
                if (event.type !== 'UPLOAD_PROGRESS') return 0;
                if (event.totalFrames === 0) return 0;
                return Math.round((event.framesUploaded / event.totalFrames) * 40);
            },
        }),

        markQueued: assign({
            progress: () => 45,
        }),

        updateEncodingProgress: assign({
            progress: ({ event }) => {
                if (event.type !== 'ENCODING_PROGRESS') return 0;
                return 45 + Math.round(event.progress * 0.5);
            },
        }),

        markFinalizing: assign({
            progress: () => 95,
        }),

        markComplete: assign({
            exportedUrl: ({ event }) => {
                if (event.type !== 'EXPORT_COMPLETE') return null;
                return event.url;
            },
            progress: () => 100,
        }),

        setError: assign({
            error: ({ event }) => {
                if (event.type !== 'ERROR') return null;
                return event.error;
            },
        }),

        resetExport: assign({
            format: () => 'mp4',
            quality: () => 'standard',
            aspectRatio: () => '16:9',
            includeAudio: () => true,
            progress: () => 0,
            exportedUrl: () => null,
            jobId: () => null,
            error: () => null,
        }),
    },
}).createMachine({
    id: 'export',
    initial: 'idle',
    context: {
        format: 'mp4',
        quality: 'standard',
        aspectRatio: '16:9',
        includeAudio: true,
        progress: 0,
        exportedUrl: null,
        jobId: null,
        error: null,
    },
    on: {
        CANCEL: {
            target: '#export.cancelled',
        },
        ERROR: {
            target: '#export.error',
            actions: 'setError',
        },
        RESET: {
            target: '#export.idle',
            actions: 'resetExport',
        },
    },
    states: {
        idle: {
            on: {
                CONFIGURE: {
                    target: 'configuring',
                    actions: 'applyConfig',
                },
                START_EXPORT: {
                    target: 'exporting',
                    actions: 'initExport',
                },
            },
        },
        configuring: {
            on: {
                CONFIGURE: {
                    target: 'configuring',
                    actions: 'applyConfig',
                    reenter: false,
                },
                START_EXPORT: {
                    target: 'exporting',
                    actions: 'initExport',
                },
            },
        },
        exporting: {
            initial: 'initializing',
            states: {
                initializing: {
                    on: {
                        UPLOAD_PROGRESS: {
                            target: 'uploading',
                            actions: 'updateUploadProgress',
                        },
                        QUEUED: {
                            target: 'queued',
                        },
                    },
                },
                uploading: {
                    on: {
                        UPLOAD_PROGRESS: {
                            target: 'uploading',
                            actions: 'updateUploadProgress',
                            reenter: false,
                        },
                        UPLOAD_COMPLETE: {
                            target: 'queued',
                        },
                        QUEUED: {
                            target: 'queued',
                        },
                    },
                },
                queued: {
                    on: {
                        ENCODING_PROGRESS: {
                            target: 'encoding',
                            actions: 'updateEncodingProgress',
                        },
                    },
                },
                encoding: {
                    on: {
                        ENCODING_PROGRESS: {
                            target: 'encoding',
                            actions: 'updateEncodingProgress',
                            reenter: false,
                        },
                        ENCODING_COMPLETE: {
                            target: 'finalizing',
                            actions: 'markFinalizing',
                        },
                    },
                },
                finalizing: {
                    on: {
                        EXPORT_COMPLETE: {
                            target: '#export.complete',
                            actions: 'markComplete',
                        },
                    },
                },
            },
        },
        complete: {
            on: {
                RESET: {
                    target: 'idle',
                    actions: 'resetExport',
                },
            },
        },
        cancelled: {
            on: {
                RESET: {
                    target: 'idle',
                    actions: 'resetExport',
                },
            },
        },
        error: {
            on: {
                RESET: {
                    target: 'idle',
                    actions: 'resetExport',
                },
            },
        },
    },
});
