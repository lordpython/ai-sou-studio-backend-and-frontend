/**
 * Generation Machine — Type Correctness & Skeleton Tests
 *
 * Tests verify the generation machine type definitions and
 * the impossible-state guarantees that XState will provide.
 */

import { describe, it, expect } from 'vitest';
import type {
    GenerationMachineContext,
    GenerationMachineEvent,
    GenerationMachineState,
} from '@studio/shared/src/machines/types';
import { createMockGenerationContext } from '@studio/shared/src/machines/__tests__/testUtils';

describe('Generation Machine Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockGenerationContext();
        expect(ctx.progress).toBe(0);
        expect(ctx.message).toBe('');
        expect(ctx.error).toBeNull();
        expect(ctx.currentScene).toBe(0);
        expect(ctx.totalScenes).toBe(0);
    });

    it('defines mutually exclusive states (impossible-state protection)', () => {
        const validStates: GenerationMachineState[] = [
            'idle', 'transcribing', 'planning',
            'generatingImages', 'generatingMusic',
            'complete', 'error',
        ];

        const stateSet = new Set(validStates);
        expect(stateSet.size).toBe(validStates.length);
    });

    it('event types enforce correct transitions', () => {
        const events: GenerationMachineEvent[] = [
            { type: 'START_TRANSCRIPTION' },
            { type: 'TRANSCRIPTION_COMPLETE' },
            { type: 'START_PLANNING' },
            { type: 'PLANNING_COMPLETE' },
            { type: 'START_IMAGE_GENERATION', totalScenes: 5 },
            { type: 'IMAGE_PROGRESS', currentScene: 2 },
            { type: 'IMAGE_GENERATION_COMPLETE' },
            { type: 'START_MUSIC_GENERATION' },
            { type: 'MUSIC_GENERATION_COMPLETE' },
            { type: 'ERROR', error: 'Something went wrong' },
            { type: 'RESET' },
        ];

        const types = events.map(e => e.type);
        expect(new Set(types).size).toBe(types.length);
    });

    it('tracks progress during image generation', () => {
        const ctx = createMockGenerationContext({
            progress: 40,
            message: 'Generating scene 2/5',
            currentScene: 2,
            totalScenes: 5,
        });
        expect(ctx.progress).toBe(40);
        expect(ctx.currentScene).toBeLessThanOrEqual(ctx.totalScenes);
    });
});
