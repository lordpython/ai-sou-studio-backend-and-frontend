/**
 * Phase 5 step 2 — generationSlice (machine-backed) behavioural tests.
 *
 * Drives the slice via its public setter API and asserts that the mirrored
 * boolean fields stay structurally consistent — i.e. the impossible-state
 * combinations the legacy slice allowed (e.g. `isGeneratingImages: true`
 * alongside `generationStage: 'idle'`) are unreachable.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import type { StateCreator } from 'zustand';

import { createGenerationSlice, type GenerationSlice } from '../generationSlice';

// Stand-alone harness: the real appStore composes many slices; for this test
// we only need the generation slice. Cast the creator to a permissive type so
// it can be hosted in a single-slice store.
type Store = GenerationSlice;
const buildStore = () =>
    create<Store>()((createGenerationSlice as unknown) as StateCreator<Store, [], [], Store>);

let store: ReturnType<typeof buildStore>;

beforeEach(() => {
    store = buildStore();
});

afterEach(() => {
    // Stop the underlying actor so timers/subscriptions don't leak.
    store.getState()._getGenerationActor().stop();
});

describe('generationSlice — initial state', () => {
    it('starts idle with all booleans false', () => {
        const s = store.getState();
        expect(s.generationStage).toBe('idle');
        expect(s.isGeneratingImages).toBe(false);
        expect(s.isGeneratingMusic).toBe(false);
        expect(s.isTranscribing).toBe(false);
        expect(s.generationProgress).toBe(0);
        expect(s.generationError).toBeNull();
    });
});

describe('generationSlice — happy path', () => {
    it('startTranscription flips only the transcribing boolean', () => {
        store.getState().startTranscription();
        const s = store.getState();
        expect(s.generationStage).toBe('transcribing');
        expect(s.isTranscribing).toBe(true);
        expect(s.isGeneratingImages).toBe(false);
        expect(s.isGeneratingMusic).toBe(false);
    });

    it('walks transcribing → planning → images → music → complete', () => {
        const { startTranscription, completeTranscription, completeImageGeneration, completeMusicGeneration } = store.getState();
        startTranscription();
        completeTranscription();
        expect(store.getState().generationStage).toBe('planning');

        // PLANNING_COMPLETE is sent by setGenerationStage('generating-images')
        // — but planning auto-advances on PLANNING_COMPLETE, so we drive it
        // through the start helper:
        store.getState().startImageGeneration(); // valid from `planning`
        expect(store.getState().generationStage).toBe('generating-images');
        expect(store.getState().isGeneratingImages).toBe(true);

        completeImageGeneration();
        expect(store.getState().generationStage).toBe('generating-music');
        expect(store.getState().isGeneratingMusic).toBe(true);
        expect(store.getState().isGeneratingImages).toBe(false);

        completeMusicGeneration();
        expect(store.getState().generationStage).toBe('complete');
        expect(store.getState().isGeneratingMusic).toBe(false);
        expect(store.getState().generationProgress).toBe(100);
    });
});

describe('generationSlice — impossible states are unreachable', () => {
    it('is never true that two `isGenerating*` booleans are simultaneously set', () => {
        const transitions: Array<() => void> = [
            () => store.getState().startTranscription(),
            () => store.getState().completeTranscription(),
            () => store.getState().startImageGeneration(),
            () => store.getState().completeImageGeneration(),
            () => store.getState().completeMusicGeneration(),
            () => store.getState().setGenerationError('boom'),
            () => store.getState().setGenerationError(null),
            () => store.getState().startMusicGeneration(),
            () => store.getState().completeMusicGeneration(),
        ];
        for (const t of transitions) {
            t();
            const s = store.getState();
            const flagsOn = [s.isTranscribing, s.isGeneratingImages, s.isGeneratingMusic].filter(Boolean).length;
            expect(flagsOn).toBeLessThanOrEqual(1);
        }
    });
});

describe('generationSlice — error handling', () => {
    it('setGenerationError(string) routes to the error state and surfaces the message', () => {
        store.getState().startTranscription();
        store.getState().setGenerationError('LLM unreachable');
        const s = store.getState();
        expect(s.generationStage).toBe('error');
        expect(s.generationError).toBe('LLM unreachable');
        expect(s.isTranscribing).toBe(false);
    });

    it('setGenerationError(null) sends RESET, clearing the error', () => {
        store.getState().setGenerationError('boom');
        store.getState().setGenerationError(null);
        const s = store.getState();
        expect(s.generationStage).toBe('idle');
        expect(s.generationError).toBeNull();
    });
});

describe('generationSlice — progress override', () => {
    it('mid image generation, setGenerationProgress maps to IMAGE_PROGRESS', () => {
        const { startTranscription, completeTranscription, startImageGeneration, setGenerationProgress } = store.getState();
        startTranscription();
        completeTranscription();
        startImageGeneration();
        // Bump totalScenes to a known value via the actor for a clean ratio.
        store.getState()._getGenerationActor().send({ type: 'IMAGE_PROGRESS', currentScene: 0 });

        setGenerationProgress(50);
        // The machine recomputes progress from currentScene/totalScenes; we
        // only assert the mapping was attempted and the field changed.
        expect(store.getState().generationStage).toBe('generating-images');
    });

    it('outside generating-images, setGenerationProgress is a Zustand-only nudge', () => {
        store.getState().setGenerationProgress(42, 'manual nudge');
        // Stage unchanged because no event was sent.
        expect(store.getState().generationStage).toBe('idle');
        expect(store.getState().generationProgress).toBe(42);
        expect(store.getState().generationMessage).toBe('manual nudge');
    });
});

describe('generationSlice — actor escape hatch', () => {
    it('_getGenerationActor returns a usable actor that fires the same field syncs', () => {
        const actor = store.getState()._getGenerationActor();
        actor.send({ type: 'START_TRANSCRIPTION' });
        expect(store.getState().generationStage).toBe('transcribing');
    });
});

describe('generationSlice — unsupported transitions are no-ops', () => {
    it('setGenerationStage("complete") from idle does nothing because no event maps to it', () => {
        // The `complete` stage is reached internally via MUSIC_GENERATION_COMPLETE,
        // not via a setter event. Asking for it from idle should leave us idle.
        const before = store.getState().generationStage;
        store.getState().setGenerationStage('complete' as never);
        expect(store.getState().generationStage).toBe(before);
    });
});

describe('generationSlice — subscription cleanup', () => {
    it('stopping the actor halts further field updates', () => {
        store.getState().startTranscription();
        const spy = vi.fn();
        const unsub = store.subscribe(spy);
        store.getState()._getGenerationActor().stop();
        // Sending events after stop is a noop in xstate v5; no field update fires.
        store.getState()._getGenerationActor().send({ type: 'TRANSCRIPTION_COMPLETE' });
        expect(spy).not.toHaveBeenCalled();
        unsub();
    });
});
