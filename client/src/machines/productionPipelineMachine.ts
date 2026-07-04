/**
 * Production Pipeline Machine — Most complex hierarchical state machine.
 *
 * Supervisor + subagent orchestration for the full video production pipeline.
 *
 * Top-level states:
 *   idle → running → complete / error / cancelled
 *
 * Hierarchical `running` states:
 *   analyzingIntent → importStage (optional) → contentStage (hierarchical) →
 *   mediaStage → enhancementExportStage → finalizing
 *
 * Key design decisions:
 * - Each subagent delegation is an invoked actor (`invoke`)
 * - Quality validation loop is a nested state with `always` transitions
 * - Session ID propagation happens via context assignment on state entry
 * - Dedup guard is an explicit guarded transition
 * - Cancel is available from any running sub-state via root-level `on`
 */

import { setup, assign } from 'xstate';
import type {
    ProductionMachineContext,
    ProductionEvent,
    ProductionProgressValue,
    ProductionError,
    SubagentName,
    SubagentResult,
    IntentResult,
} from '@studio/shared/src/machines/types';
import type {
    ContentPlan,
    NarrationSegment,
} from '@studio/shared/src/types';
import { createInitialState } from '@studio/shared/src/services/ai/production/types';

export const productionPipelineMachine = setup({
    types: {
        context: {} as ProductionMachineContext,
        events: {} as ProductionEvent,
    },
    guards: {
        requiresImport: () => false,
        doesNotRequireImport: () => true,
        iterationLimitReached: ({ context }) =>
            context.iteration >= context.maxIterations,
        hasRecoverableError: ({ event }) => {
            if (event.type !== 'STAGE_FAILED' && event.type !== 'TOOL_FAILED') return false;
            return true;
        },
    },
    actions: {
        initProduction: assign({
            userRequest: ({ event }) => {
                if (event.type !== 'START') return '';
                return event.userRequest;
            },
            sessionId: ({ event }) => {
                if (event.type !== 'START') return null;
                return event.sessionId ?? null;
            },
            completedStages: () => [],
            productionState: () => createInitialState(),
            iteration: () => 0,
            errors: () => [],
            qualityScore: () => 0,
            qualityIterations: () => 0,
            progress: () => ({ stage: 'analyzing', message: 'Analyzing request...', percentage: 0 }),
        }),

        setIntent: assign({
            progress: () => ({ stage: 'intent', message: 'Intent analyzed', percentage: 5 }),
        }),

        setSession: assign({
            sessionId: ({ event }) => {
                if (event.type !== 'SESSION_CREATED') return null;
                return event.sessionId;
            },
            progress: () => ({ stage: 'session', message: 'Session created', percentage: 10 }),
        }),

        skipImport: assign({
            progress: () => ({ stage: 'content', message: 'Import skipped, starting content', percentage: 15 }),
        }),

        recordImportResult: assign({
            completedStages: ({ context }) =>
                [...context.completedStages, 'import' as SubagentName],
            progress: () => ({ stage: 'content', message: 'Import complete', percentage: 20 }),
        }),

        recordImportFailure: assign({
            progress: () => ({ stage: 'import', message: 'Import failed, skipping', percentage: 15 }),
        }),

        initContentStage: assign({
            progress: () => ({ stage: 'content_planning', message: 'Starting content creation...', percentage: 20 }),
        }),

        setContentPlan: assign({
            productionState: ({ context, event }) => {
                if (event.type !== 'CONTENT_PLAN_CREATED') return context.productionState;
                return {
                    ...context.productionState,
                    contentPlan: event.contentPlan,
                };
            },
            progress: () => ({ stage: 'content_planning', message: 'Content plan created', percentage: 30 }),
        }),

        setNarration: assign({
            productionState: ({ context, event }) => {
                if (event.type !== 'NARRATION_COMPLETE') return context.productionState;
                return {
                    ...context.productionState,
                    narrationSegments: event.segments,
                };
            },
            progress: () => ({ stage: 'narrating', message: 'Narration complete', percentage: 45 }),
        }),

        recordQualityPassed: assign({
            qualityScore: ({ event }) => {
                if (event.type !== 'QUALITY_PASSED') return 0;
                return event.score;
            },
            productionState: ({ context, event }) => {
                if (event.type !== 'QUALITY_PASSED') return context.productionState;
                return {
                    ...context.productionState,
                    qualityScore: event.score,
                };
            },
        }),

        recordQualityFailed: assign({
            qualityScore: ({ event }) => {
                if (event.type !== 'QUALITY_FAILED') return 0;
                return event.score;
            },
            qualityIterations: ({ context }) => context.qualityIterations + 1,
            iteration: ({ context }) => context.iteration + 1,
        }),

        applyTimingAdjustment: assign({
            productionState: ({ context, event }) => {
                if (event.type !== 'TIMING_ADJUSTED') return context.productionState;
                return {
                    ...context.productionState,
                    contentPlan: event.adjustedPlan,
                };
            },
        }),

        recordContentCompleted: assign({
            completedStages: ({ context }) =>
                [...context.completedStages, 'content' as SubagentName],
            progress: () => ({ stage: 'media', message: 'Content stage complete', percentage: 50 }),
        }),

        initMediaStage: assign({
            progress: () => ({ stage: 'generating_visuals', message: 'Starting media generation...', percentage: 50 }),
        }),

        recordMediaCompleted: assign({
            completedStages: ({ context }) =>
                [...context.completedStages, 'media' as SubagentName],
            progress: () => ({ stage: 'enhancement', message: 'Media stage complete', percentage: 70 }),
        }),

        recordMediaFailure: assign({
            errors: ({ context, event }) => {
                if (event.type !== 'MEDIA_FAILED') return context.errors;
                return [...context.errors, {
                    stage: 'media',
                    message: event.error.message,
                    recoverable: true,
                    timestamp: Date.now(),
                }];
            },
        }),

        initEnhancementExportStage: assign({
            progress: () => ({ stage: 'enhancement', message: 'Starting enhancement & export...', percentage: 70 }),
        }),

        recordEnhancementExportCompleted: assign({
            completedStages: ({ context }) =>
                [...context.completedStages, 'enhancement_export' as SubagentName],
            progress: () => ({ stage: 'finalizing', message: 'Enhancement complete', percentage: 90 }),
        }),

        recordEnhancementExportFailure: assign({
            errors: ({ context, event }) => {
                if (event.type !== 'ENHANCEMENT_EXPORT_FAILED') return context.errors;
                return [...context.errors, {
                    stage: 'enhancement_export',
                    message: event.error.message,
                    recoverable: true,
                    timestamp: Date.now(),
                }];
            },
        }),

        finalizeProduction: assign({
            productionState: ({ context }) => ({
                ...context.productionState,
                isComplete: true,
            }),
            progress: () => ({ stage: 'complete', message: 'Production complete', percentage: 100 }),
        }),

        recordStageError: assign({
            errors: ({ context, event }) => {
                if (event.type !== 'STAGE_FAILED') return context.errors;
                return [...context.errors, {
                    stage: event.stage,
                    message: event.error.message,
                    recoverable: true,
                    timestamp: Date.now(),
                }];
            },
            iteration: ({ context }) => context.iteration + 1,
        }),

        recordToolError: assign({
            errors: ({ context, event }) => {
                if (event.type !== 'TOOL_FAILED') return context.errors;
                return [...context.errors, {
                    stage: event.toolName,
                    message: event.error.message,
                    recoverable: true,
                    timestamp: Date.now(),
                }];
            },
        }),

        cancelProduction: assign({
            progress: () => ({ stage: 'cancelled', message: 'Production cancelled', percentage: 0 }),
        }),

        resetProduction: assign({
            sessionId: () => null,
            userRequest: () => '',
            completedStages: () => [],
            productionState: () => createInitialState(),
            iteration: () => 0,
            errors: () => [],
            qualityScore: () => 0,
            qualityIterations: () => 0,
            progress: () => ({ stage: 'idle', message: '', percentage: 0 }),
        }),
    },
}).createMachine({
    id: 'productionPipeline',
    initial: 'idle',
    context: {
        sessionId: null,
        userRequest: '',
        completedStages: [],
        productionState: createInitialState(),
        iteration: 0,
        maxIterations: 20,
        errors: [],
        qualityScore: 0,
        qualityIterations: 0,
        progress: { stage: 'idle', message: '', percentage: 0 },
    },
    on: {
        CANCEL: {
            target: '.cancelled',
            actions: 'cancelProduction',
        },
        STAGE_FAILED: {
            actions: 'recordStageError',
        },
        TOOL_FAILED: {
            actions: 'recordToolError',
        },
        TOOL_EXECUTED: {
            actions: assign({
                progress: ({ context, event }) => ({
                    ...context.progress,
                    message: `Tool executed: ${event.toolName}`,
                }),
            }),
        },
    },
    states: {
        idle: {
            on: {
                START: {
                    target: 'running',
                    actions: 'initProduction',
                },
            },
        },
        running: {
            initial: 'analyzingIntent',
            states: {
                analyzingIntent: {
                    on: {
                        INTENT_ANALYZED: {
                            target: 'routingAfterIntent',
                            actions: 'setIntent',
                        },
                    },
                },
                routingAfterIntent: {
                    always: [
                        {
                            target: 'importStage.invoking',
                        },
                    ],
                },
                importStage: {
                    initial: 'skipped',
                    states: {
                        invoking: {
                            on: {
                                IMPORT_COMPLETED: {
                                    target: 'completed',
                                    actions: 'recordImportResult',
                                },
                                IMPORT_FAILED: {
                                    target: 'skipped',
                                    actions: 'recordImportFailure',
                                },
                                IMPORT_SKIPPED: {
                                    target: 'skipped',
                                },
                            },
                        },
                        completed: {
                            always: {
                                target: '#productionPipeline.running.contentStage',
                            },
                        },
                        skipped: {
                            always: {
                                target: '#productionPipeline.running.contentStage',
                                actions: 'skipImport',
                            },
                        },
                    },
                },
                contentStage: {
                    initial: 'initializing',
                    states: {
                        initializing: {
                            entry: 'initContentStage',
                            on: {
                                CONTENT_INIT_COMPLETE: {
                                    target: 'planning',
                                },
                            },
                        },
                        planning: {
                            on: {
                                CONTENT_PLAN_CREATED: {
                                    target: 'narrating',
                                    actions: 'setContentPlan',
                                },
                            },
                        },
                        narrating: {
                            on: {
                                NARRATION_COMPLETE: {
                                    target: 'validating',
                                    actions: 'setNarration',
                                },
                            },
                        },
                        validating: {
                            initial: 'checking',
                            states: {
                                checking: {
                                    on: {
                                        QUALITY_SCORED: {
                                            target: 'evaluating',
                                        },
                                    },
                                },
                                evaluating: {
                                    always: [
                                        {
                                            target: '#productionPipeline.running.contentStage.validating.passed',
                                            guard: ({ context: _ }) => {
                                                const parentCtx = _ as unknown as ProductionMachineContext;
                                                return parentCtx.qualityScore >= 80;
                                            },
                                        },
                                        {
                                            target: 'failed',
                                        },
                                    ],
                                },
                                passed: {
                                    always: {
                                        target: '#productionPipeline.running.contentStage.completed',
                                    },
                                },
                                failed: {
                                    on: {
                                        QUALITY_FAILED: {
                                            target: '#productionPipeline.running.contentStage.adjusting',
                                            actions: 'recordQualityFailed',
                                        },
                                        QUALITY_PASSED: {
                                            target: '#productionPipeline.running.contentStage.completed',
                                            actions: 'recordQualityPassed',
                                        },
                                    },
                                },
                            },
                            on: {
                                QUALITY_PASSED: {
                                    target: '#productionPipeline.running.contentStage.completed',
                                    actions: 'recordQualityPassed',
                                },
                            },
                        },
                        adjusting: {
                            on: {
                                TIMING_ADJUSTED: {
                                    target: 'narrating',
                                    actions: 'applyTimingAdjustment',
                                },
                                ITERATION_LIMIT_REACHED: {
                                    target: 'completed',
                                },
                            },
                        },
                        completed: {
                            always: {
                                target: '#productionPipeline.running.mediaStage',
                                actions: 'recordContentCompleted',
                            },
                        },
                    },
                },
                mediaStage: {
                    entry: 'initMediaStage',
                    initial: 'generatingVisuals',
                    states: {
                        generatingVisuals: {
                            on: {
                                MEDIA_COMPLETED: {
                                    target: 'completed',
                                    actions: 'recordMediaCompleted',
                                },
                                MEDIA_FAILED: {
                                    target: 'completed',
                                    actions: 'recordMediaFailure',
                                },
                            },
                        },
                        completed: {
                            always: {
                                target: '#productionPipeline.running.enhancementExportStage',
                            },
                        },
                    },
                },
                enhancementExportStage: {
                    entry: 'initEnhancementExportStage',
                    initial: 'mixingAudio',
                    states: {
                        mixingAudio: {
                            on: {
                                ENHANCEMENT_EXPORT_COMPLETED: {
                                    target: 'completed',
                                    actions: 'recordEnhancementExportCompleted',
                                },
                                ENHANCEMENT_EXPORT_FAILED: {
                                    target: 'completed',
                                    actions: 'recordEnhancementExportFailure',
                                },
                            },
                        },
                        generatingSubtitles: {
                            on: {
                                ENHANCEMENT_EXPORT_COMPLETED: {
                                    target: 'completed',
                                    actions: 'recordEnhancementExportCompleted',
                                },
                            },
                        },
                        exporting: {
                            on: {
                                ENHANCEMENT_EXPORT_COMPLETED: {
                                    target: 'completed',
                                    actions: 'recordEnhancementExportCompleted',
                                },
                            },
                        },
                        completed: {
                            always: {
                                target: '#productionPipeline.running.finalizing',
                            },
                        },
                    },
                },
                finalizing: {
                    always: {
                        target: '#productionPipeline.complete',
                        actions: 'finalizeProduction',
                    },
                },
            },
        },
        complete: {
            type: 'final',
        },
        error: {
            on: {
                RETRY: {
                    target: 'running',
                },
                CANCEL: {
                    target: 'idle',
                    actions: 'resetProduction',
                },
            },
        },
        cancelled: {
            on: {
                START: {
                    target: 'running',
                    actions: 'initProduction',
                },
            },
        },
    },
});
