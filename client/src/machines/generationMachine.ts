/**
 * Generation Machine — Client-side Zustand GenerationSlice replacement.
 *
 * Replaces boolean flags (isGeneratingImages, isGeneratingMusic, isTranscribing)
 * with a single deterministic finite state machine.
 *
 * States: idle → transcribing → planning → generatingImages → generatingMusic → complete
 *         Any state can transition to `error` or reset to `idle`.
 *
 * The machine is mutually exclusive — only one generation stage is active at a time,
 * eliminating the impossible-state bugs that arise from independent boolean flags.
 */

import { setup, assign } from 'xstate';
import type {
    GenerationMachineContext,
    GenerationMachineEvent,
} from '@studio/shared/src/machines/types';

export const generationMachine = setup({
    types: {
        context: {} as GenerationMachineContext,
        events: {} as GenerationMachineEvent,
    },
    actions: {
        startTranscription: assign({
            progress: () => 0,
            message: () => 'Transcribing audio...',
            error: () => null,
        }),

        completeTranscription: assign({
            progress: () => 20,
            message: () => 'Transcription complete.',
        }),

        startPlanning: assign({
            progress: () => 20,
            message: () => 'Planning content...',
        }),

        completePlanning: assign({
            progress: () => 40,
            message: () => 'Content plan ready.',
        }),

        startImageGeneration: assign({
            progress: () => 40,
            message: () => 'Starting image generation...',
            totalScenes: ({ event }) => {
                if (event.type !== 'START_IMAGE_GENERATION') return 0;
                return event.totalScenes;
            },
            currentScene: () => 0,
        }),

        updateImageProgress: assign({
            currentScene: ({ event }) => {
                if (event.type !== 'IMAGE_PROGRESS') return 0;
                return event.currentScene;
            },
            progress: ({ event, context }) => {
                if (event.type !== 'IMAGE_PROGRESS') return context.progress;
                if (context.totalScenes === 0) return context.progress;
                return 40 + Math.round((event.currentScene / context.totalScenes) * 30);
            },
            message: ({ event, context }) => {
                if (event.type !== 'IMAGE_PROGRESS') return context.message;
                return `Generating image ${event.currentScene}/${context.totalScenes}`;
            },
        }),

        completeImageGeneration: assign({
            progress: () => 70,
            message: () => 'Image generation complete.',
            currentScene: ({ context }) => context.totalScenes,
        }),

        startMusicGeneration: assign({
            progress: () => 70,
            message: () => 'Generating music...',
        }),

        completeMusicGeneration: assign({
            progress: () => 100,
            message: () => 'Music generation complete.',
        }),

        markComplete: assign({
            progress: () => 100,
            message: () => 'Generation complete.',
        }),

        setError: assign({
            error: ({ event }) => {
                if (event.type !== 'ERROR') return null;
                return event.error;
            },
            message: ({ event }) => {
                if (event.type !== 'ERROR') return '';
                return `Error: ${event.error}`;
            },
        }),

        resetGeneration: assign({
            progress: () => 0,
            message: () => '',
            error: () => null,
            currentScene: () => 0,
            totalScenes: () => 0,
        }),
    },
}).createMachine({
    id: 'generation',
    initial: 'idle',
    context: {
        progress: 0,
        message: '',
        error: null,
        currentScene: 0,
        totalScenes: 0,
    },
    states: {
        idle: {
            on: {
                START_TRANSCRIPTION: {
                    target: 'transcribing',
                    actions: 'startTranscription',
                },
                START_PLANNING: {
                    target: 'planning',
                    actions: 'startPlanning',
                },
                START_IMAGE_GENERATION: {
                    target: 'generatingImages',
                    actions: 'startImageGeneration',
                },
                START_MUSIC_GENERATION: {
                    target: 'generatingMusic',
                    actions: 'startMusicGeneration',
                },
            },
        },
        transcribing: {
            on: {
                TRANSCRIPTION_COMPLETE: {
                    target: 'planning',
                    actions: 'completeTranscription',
                },
                ERROR: {
                    target: 'error',
                    actions: 'setError',
                },
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
            },
        },
        planning: {
            on: {
                PLANNING_COMPLETE: {
                    target: 'generatingImages',
                    actions: 'completePlanning',
                },
                START_IMAGE_GENERATION: {
                    target: 'generatingImages',
                    actions: 'startImageGeneration',
                },
                ERROR: {
                    target: 'error',
                    actions: 'setError',
                },
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
            },
        },
        generatingImages: {
            on: {
                IMAGE_PROGRESS: {
                    target: 'generatingImages',
                    actions: 'updateImageProgress',
                    reenter: false,
                },
                IMAGE_GENERATION_COMPLETE: {
                    target: 'generatingMusic',
                    actions: 'completeImageGeneration',
                },
                START_MUSIC_GENERATION: {
                    target: 'generatingMusic',
                    actions: 'startMusicGeneration',
                },
                ERROR: {
                    target: 'error',
                    actions: 'setError',
                },
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
            },
        },
        generatingMusic: {
            on: {
                MUSIC_GENERATION_COMPLETE: {
                    target: 'complete',
                    actions: 'completeMusicGeneration',
                },
                ERROR: {
                    target: 'error',
                    actions: 'setError',
                },
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
            },
        },
        complete: {
            on: {
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
            },
        },
        error: {
            on: {
                RESET: {
                    target: 'idle',
                    actions: 'resetGeneration',
                },
                START_TRANSCRIPTION: {
                    target: 'transcribing',
                    actions: 'startTranscription',
                },
                START_PLANNING: {
                    target: 'planning',
                    actions: 'startPlanning',
                },
            },
        },
    },
});
