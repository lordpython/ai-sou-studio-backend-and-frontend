/**
 * Content Quality Loop Machine — Nested hierarchical state for quality validation.
 *
 * This machine models the content creation quality loop inside the production pipeline:
 *   initializing → planning → narrating → validating (passed / failed → adjusting) → completed
 *
 * Key design decisions:
 * - Quality validation is a nested state with `always` transitions for auto-scoring
 * - The `failed → adjusting → narrating` loop provides iterative quality improvement
 * - A dedup guard prevents repeated plan_video calls (consecutivePlanVideoCalls >= 3)
 * - Stuck detection breaks infinite loops via MAX_ITERATIONS_REACHED
 * - The machine exits to the parent when `completed` is reached
 */

import { setup, assign } from 'xstate';
import type {
    ContentQualityContext,
    ContentQualityEvent,
} from '@studio/shared/src/machines/types';
import type { ContentPlan, NarrationSegment, ValidationResult } from '@studio/shared/src/types';

export const contentQualityLoopMachine = setup({
    types: {
        context: {} as ContentQualityContext,
        events: {} as ContentQualityEvent,
    },
    guards: {
        qualityPassed: ({ context }) => context.qualityScore >= 80,
        qualityBelowThreshold: ({ context }) => context.qualityScore < 80,
        withinMaxIterations: ({ context }) =>
            context.qualityIterations < context.maxQualityIterations,
        maxIterationsReached: ({ context }) =>
            context.qualityIterations >= context.maxQualityIterations,
        dedupTriggered: ({ context }) => context.consecutivePlanVideoCalls >= 3,
    },
    actions: {
        setContentPlan: assign({
            contentPlan: ({ event }) => {
                if (event.type !== 'PLAN_CREATED') return null;
                return event.contentPlan;
            },
        }),

        setNarrationSegments: assign({
            narrationSegments: ({ event }) => {
                if (event.type !== 'NARRATION_COMPLETE') return [];
                return event.segments;
            },
        }),

        recordValidationResult: assign({
            qualityScore: ({ event }) => {
                if (event.type !== 'VALIDATION_RESULT') return 0;
                return event.result.score;
            },
        }),

        recordQualityPassed: assign({
            qualityScore: ({ context }) => context.qualityScore,
        }),

        recordQualityFailed: assign({
            qualityScore: ({ event }) => {
                if (event.type !== 'QUALITY_FAILED') return 0;
                return event.score;
            },
            qualityIterations: ({ context }) => context.qualityIterations + 1,
        }),

        applyTimingAdjustment: assign({
            contentPlan: ({ event }) => {
                if (event.type !== 'TIMING_ADJUSTED') return null;
                return event.adjustedPlan;
            },
        }),

        incrementQualityIteration: assign({
            qualityIterations: ({ context }) => context.qualityIterations + 1,
        }),

        markDedup: assign({
            consecutivePlanVideoCalls: ({ context }) => context.consecutivePlanVideoCalls + 1,
        }),

        markStuck: assign({
            qualityIterations: ({ context }) => context.maxQualityIterations,
        }),
    },
}).createMachine({
    id: 'contentQualityLoop',
    initial: 'initializing',
    context: {
        contentPlan: null,
        narrationSegments: [],
        qualityScore: 0,
        qualityIterations: 0,
        maxQualityIterations: 2,
        consecutivePlanVideoCalls: 0,
        planVideoResult: null,
    },
    states: {
        initializing: {
            on: {
                PLAN_CREATED: {
                    target: 'planning',
                    actions: 'setContentPlan',
                },
            },
        },
        planning: {
            on: {
                NARRATION_COMPLETE: {
                    target: 'narrating',
                    actions: 'setNarrationSegments',
                },
            },
        },
        narrating: {
            on: {
                VALIDATION_RESULT: {
                    target: 'validating',
                    actions: 'recordValidationResult',
                },
            },
        },
        validating: {
            initial: 'scoring',
            states: {
                scoring: {
                    always: [
                        {
                            target: '#contentQualityLoop.completed',
                            guard: 'qualityPassed',
                        },
                        {
                            target: 'failed',
                            guard: 'qualityBelowThreshold',
                        },
                    ],
                },
                failed: {
                    always: [
                        {
                            target: '#contentQualityLoop.adjusting',
                            guard: 'withinMaxIterations',
                        },
                        {
                            target: '#contentQualityLoop.completed',
                        },
                    ],
                },
            },
            on: {
                QUALITY_PASSED: {
                    target: '#contentQualityLoop.completed',
                    actions: 'recordQualityPassed',
                },
                QUALITY_FAILED: {
                    target: '.failed',
                    actions: 'recordQualityFailed',
                },
            },
        },
        adjusting: {
            on: {
                TIMING_ADJUSTED: {
                    target: 'narrating',
                    actions: ['applyTimingAdjustment', 'incrementQualityIteration'],
                },
                DEDUP_TRIGGERED: {
                    target: 'completed',
                    actions: 'markDedup',
                },
                STUCK_DETECTED: {
                    target: 'completed',
                    actions: 'markStuck',
                },
                MAX_ITERATIONS_REACHED: {
                    target: 'completed',
                },
            },
        },
        completed: {
            type: 'final',
        },
    },
});
