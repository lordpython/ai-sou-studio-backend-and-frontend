/**
 * Story Pipeline Machine — Linear sequential pipeline for story mode.
 *
 * States: idle → breakdown → screenplay → characters → shotlist → complete
 *         Any state can transition to `error` on STEP_FAILED or `idle` on CANCEL.
 *
 * The machine is the formal counterpart to the four `storyService` direct-tool
 * calls. The orchestrator (`runStoryPipeline`) drives the actor through these
 * events as each tool resolves.
 */

import { setup, assign } from 'xstate';
import type {
    StoryPipelineContext,
    StoryPipelineEvent,
    StoryPipelineStep,
} from '@studio/shared/src/machines/types';

export const storyPipelineMachine = setup({
    types: {
        context: {} as StoryPipelineContext,
        events: {} as StoryPipelineEvent,
    },
    actions: {
        setStartContext: assign({
            topic: ({ event }) => {
                if (event.type !== 'START') return '';
                return event.topic;
            },
            sessionId: ({ event, context }) => {
                if (event.type !== 'START') return context.sessionId;
                return event.sessionId ?? `story_${Date.now()}`;
            },
            formatId: ({ event }) => {
                if (event.type !== 'START') return undefined;
                return event.formatId;
            },
            genre: ({ event }) => {
                if (event.type !== 'START') return undefined;
                return event.genre;
            },
            language: ({ event }) => {
                if (event.type !== 'START') return undefined;
                return event.language;
            },
            targetDurationSeconds: ({ event }) => {
                if (event.type !== 'START') return undefined;
                return event.targetDurationSeconds;
            },
            currentStep: () => 'breakdown' as StoryPipelineStep,
            error: () => null,
        }),

        setBreakdownResult: assign({
            breakdown: ({ event }) => {
                if (event.type !== 'BREAKDOWN_COMPLETE') return null;
                return event.breakdown;
            },
            // The breakdown tool is what creates the canonical sessionId on the
            // server side. We adopt whatever the tool returned so subsequent
            // calls reuse that ID instead of the placeholder set in `START`.
            sessionId: ({ event, context }) => {
                if (event.type !== 'BREAKDOWN_COMPLETE') return context.sessionId;
                return event.sessionId;
            },
            currentStep: () => 'screenplay' as StoryPipelineStep,
        }),

        setScreenplayResult: assign({
            screenplay: ({ event }) => {
                if (event.type !== 'SCREENPLAY_COMPLETE') return [];
                return event.scenes;
            },
            currentStep: () => 'characters' as StoryPipelineStep,
        }),

        setCharactersResult: assign({
            characters: ({ event }) => {
                if (event.type !== 'CHARACTERS_COMPLETE') return [];
                return event.characters;
            },
            currentStep: () => 'shotlist' as StoryPipelineStep,
        }),

        setShotlistResult: assign({
            shotlist: ({ event }) => {
                if (event.type !== 'SHOTLIST_COMPLETE') return [];
                return event.shotlist;
            },
            currentStep: () => 'complete' as StoryPipelineStep,
        }),

        setError: assign({
            error: ({ event }) => {
                if (event.type !== 'STEP_FAILED') return null;
                return event.error;
            },
            currentStep: () => 'error' as StoryPipelineStep,
        }),

        resetPipeline: assign({
            topic: () => '',
            sessionId: () => '',
            breakdown: () => null,
            screenplay: () => [],
            characters: () => [],
            shotlist: () => [],
            currentStep: () => 'idle' as StoryPipelineStep,
            error: () => null,
        }),
    },
}).createMachine({
    id: 'storyPipeline',
    initial: 'idle',
    context: {
        sessionId: '',
        topic: '',
        formatId: undefined,
        genre: undefined,
        language: undefined,
        targetDurationSeconds: undefined,
        breakdown: null,
        screenplay: [],
        characters: [],
        shotlist: [],
        currentStep: 'idle',
        error: null,
    },
    states: {
        idle: {
            on: {
                START: {
                    target: 'breakdown',
                    actions: 'setStartContext',
                },
            },
        },
        breakdown: {
            on: {
                BREAKDOWN_COMPLETE: {
                    target: 'screenplay',
                    actions: 'setBreakdownResult',
                },
                STEP_FAILED: { target: 'error', actions: 'setError' },
                CANCEL: { target: 'idle', actions: 'resetPipeline' },
            },
        },
        screenplay: {
            on: {
                SCREENPLAY_COMPLETE: {
                    target: 'characters',
                    actions: 'setScreenplayResult',
                },
                STEP_FAILED: { target: 'error', actions: 'setError' },
                CANCEL: { target: 'idle', actions: 'resetPipeline' },
            },
        },
        characters: {
            on: {
                CHARACTERS_COMPLETE: {
                    target: 'shotlist',
                    actions: 'setCharactersResult',
                },
                STEP_FAILED: { target: 'error', actions: 'setError' },
                CANCEL: { target: 'idle', actions: 'resetPipeline' },
            },
        },
        shotlist: {
            on: {
                SHOTLIST_COMPLETE: {
                    target: 'complete',
                    actions: 'setShotlistResult',
                },
                STEP_FAILED: { target: 'error', actions: 'setError' },
                CANCEL: { target: 'idle', actions: 'resetPipeline' },
            },
        },
        complete: {
            type: 'final',
        },
        error: {
            on: {
                CANCEL: { target: 'idle', actions: 'resetPipeline' },
            },
        },
    },
});
