/**
 * Generation Slice — Pipeline progress and stage tracking.
 *
 * Phase 5 step 2: backed by `generationMachine`. The slice owns a private
 * XState actor and mirrors its snapshot into Zustand fields via the
 * `generationStateToZustandShape` adapter, so every legacy reader
 * (`state.isGeneratingImages`, `state.generationStage`, …) sees a value that
 * is structurally consistent with the others — the impossible-state bugs
 * tracked in `refactoring-plan.md §1.1 Machine 6` cannot be reached anymore.
 *
 * The setter API is preserved. Each setter now sends the corresponding event
 * to the actor; the machine guards govern legality. Consumers asking for an
 * unreachable transition get a deterministic no-op (the actor stays in its
 * current state) rather than a half-updated boolean field.
 */

import type { StateCreator } from 'zustand';
import { type Actor, createActor } from 'xstate';

import type { GenerationStage, AppStore } from '../appStore';
import { generationMachine } from '../../machines/generationMachine';
import { generationStateToZustandShape } from '../../machines/adapters';

export interface GenerationSlice {
    generationStage: GenerationStage;
    generationProgress: number;
    generationMessage: string;
    generationError: string | null;
    isGeneratingImages: boolean;
    isGeneratingMusic: boolean;
    isTranscribing: boolean;

    setGenerationStage: (stage: GenerationStage) => void;
    setGenerationProgress: (progress: number, message?: string) => void;
    setGenerationError: (error: string | null) => void;
    startImageGeneration: () => void;
    completeImageGeneration: () => void;
    startMusicGeneration: () => void;
    completeMusicGeneration: () => void;
    startTranscription: () => void;
    completeTranscription: () => void;

    /**
     * Escape hatch for advanced consumers (devtools, integration tests, the
     * XState inspector). Most callers should stay on the setter API above.
     */
    _getGenerationActor: () => Actor<typeof generationMachine>;
}

const STAGE_TO_EVENT: Partial<Record<GenerationStage, { type: string }>> = {
    transcribing: { type: 'START_TRANSCRIPTION' },
    planning: { type: 'START_PLANNING' },
    'generating-images': { type: 'START_IMAGE_GENERATION', totalScenes: 0 } as never,
    'generating-music': { type: 'START_MUSIC_GENERATION' },
    idle: { type: 'RESET' },
    error: { type: 'ERROR', error: 'Manual error transition' },
};

export const createGenerationSlice: StateCreator<AppStore, [], [], GenerationSlice> = (set, get) => {
    const actor = createActor(generationMachine).start();

    const sync = () => {
        const shape = generationStateToZustandShape(actor.getSnapshot());
        const message = actor.getSnapshot().context.message ?? '';
        set({
            generationStage: shape.generationStage,
            generationProgress: shape.generationProgress,
            generationMessage: message,
            generationError: shape.generationError,
            isGeneratingImages: shape.isGeneratingImages,
            isGeneratingMusic: shape.isGeneratingMusic,
            isTranscribing: shape.isTranscribing,
        } as Partial<GenerationSlice>);
    };

    actor.subscribe(sync);

    const initial = generationStateToZustandShape(actor.getSnapshot());

    return {
        generationStage: initial.generationStage,
        generationProgress: initial.generationProgress,
        generationMessage: '',
        generationError: initial.generationError,
        isGeneratingImages: initial.isGeneratingImages,
        isGeneratingMusic: initial.isGeneratingMusic,
        isTranscribing: initial.isTranscribing,

        setGenerationStage: (stage) => {
            const event = STAGE_TO_EVENT[stage];
            if (event) actor.send(event as never);
        },

        // Progress and message updates are owned by the machine — each event
        // recomputes them. We allow direct override for callers who need to
        // stream a fine-grained percentage during image generation; this maps
        // to IMAGE_PROGRESS when the machine is in `generatingImages`, and to
        // a Zustand-only nudge otherwise (preserves legacy behaviour).
        setGenerationProgress: (progress, message) => {
            const value = actor.getSnapshot().value;
            if (value === 'generatingImages') {
                const totalScenes = actor.getSnapshot().context.totalScenes || 100;
                const currentScene = Math.round((progress / 100) * totalScenes);
                actor.send({ type: 'IMAGE_PROGRESS', currentScene });
            } else {
                set({ generationProgress: progress, generationMessage: message ?? get().generationMessage } as Partial<GenerationSlice>);
            }
        },

        setGenerationError: (error) => {
            if (error) {
                actor.send({ type: 'ERROR', error });
            } else {
                actor.send({ type: 'RESET' });
            }
        },

        startImageGeneration: () => actor.send({ type: 'START_IMAGE_GENERATION', totalScenes: 0 }),
        completeImageGeneration: () => actor.send({ type: 'IMAGE_GENERATION_COMPLETE' }),
        startMusicGeneration: () => actor.send({ type: 'START_MUSIC_GENERATION' }),
        completeMusicGeneration: () => actor.send({ type: 'MUSIC_GENERATION_COMPLETE' }),
        startTranscription: () => actor.send({ type: 'START_TRANSCRIPTION' }),
        completeTranscription: () => actor.send({ type: 'TRANSCRIPTION_COMPLETE' }),

        _getGenerationActor: () => actor,
    };
};
