/**
 * Story Pipeline Machine — Type Correctness & Skeleton Tests
 *
 * The story pipeline is the simplest machine (linear, no loops).
 * These tests verify the type definitions are sound and establish
 * patterns for testing more complex machines.
 */

import { describe, it, expect } from 'vitest';
import type {
    StoryPipelineContext,
    StoryPipelineEvent,
    StoryPipelineStep,
} from '@studio/shared/src/machines/types';
import { createMockStoryPipelineContext } from '@studio/shared/src/machines/__tests__/testUtils';

describe('Story Pipeline Machine Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockStoryPipelineContext();
        expect(ctx.currentStep).toBe('idle');
        expect(ctx.breakdown).toBeNull();
        expect(ctx.screenplay).toEqual([]);
        expect(ctx.characters).toEqual([]);
        expect(ctx.error).toBeNull();
    });

    it('accepts partial context overrides', () => {
        const ctx = createMockStoryPipelineContext({
            topic: 'Desert Adventure',
            formatId: 'movie-animation',
            genre: 'Adventure',
        });
        expect(ctx.topic).toBe('Desert Adventure');
        expect(ctx.formatId).toBe('movie-animation');
    });

    it('defines all expected pipeline steps', () => {
        const steps: StoryPipelineStep[] = [
            'idle', 'breakdown', 'screenplay', 'characters',
            'shotlist', 'complete', 'error',
        ];
        expect(steps).toHaveLength(7);
    });

    it('event types are discriminated correctly', () => {
        const events: StoryPipelineEvent[] = [
            { type: 'START', topic: 'Test' },
            { type: 'BREAKDOWN_COMPLETE', breakdown: 'text', sessionId: 's1' },
            { type: 'SCREENPLAY_COMPLETE', scenes: [] },
            { type: 'CHARACTERS_COMPLETE', characters: [] },
            { type: 'SHOTLIST_COMPLETE', shotlist: [] },
            { type: 'STEP_FAILED', step: 'breakdown', error: 'test error' },
            { type: 'CANCEL' },
        ];

        for (const event of events) {
            expect(event.type).toBeDefined();
        }
    });

    it('context accumulates pipeline results', () => {
        const ctx = createMockStoryPipelineContext({
            breakdown: 'Three-act structure about desert exploration',
            screenplay: [{ id: 'scene_0', sceneNumber: 1, heading: 'EXT. DESERT - DAY', action: 'A traveler crosses the dunes.', dialogue: [], charactersPresent: [] }],
            characters: [{ name: 'Traveler', role: 'protagonist', visualDescription: 'Weathered explorer' }],
            currentStep: 'shotlist',
        });

        expect(ctx.breakdown).toBeTruthy();
        expect(ctx.screenplay).toHaveLength(1);
        expect(ctx.characters).toHaveLength(1);
        expect(ctx.currentStep).toBe('shotlist');
    });
});
