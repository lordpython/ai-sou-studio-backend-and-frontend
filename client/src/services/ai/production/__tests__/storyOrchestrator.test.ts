/**
 * Phase 5.1 — runStoryPipeline orchestrator tests.
 *
 * Each service call is stubbed; the repository returns a hand-built
 * `StoryModeState`. The assertions cover the happy path, every short-circuit
 * step (each tool failing in isolation), and the fact that the canonical
 * sessionId from breakdown propagates to subsequent calls.
 */

import { describe, expect, it, vi } from 'vitest';

import { runStoryPipeline, type StoryServices, type StoryRepositoryReader } from '../storyOrchestrator';
import type { StoryToolResult } from '@studio/shared/src/services/ai/production/storyService';
import type { StoryModeState } from '@studio/shared/src/services/ai/production/types';

const ok = (extra: Record<string, unknown> = {}): StoryToolResult => ({ success: true, ...extra });
const err = (error: string): StoryToolResult => ({ success: false, error });

function buildServices(overrides: Partial<StoryServices> = {}): StoryServices {
    return {
        invokeGenerateBreakdown: vi.fn().mockResolvedValue(ok({ sessionId: 's1', breakdown: 'a story' })),
        invokeCreateScreenplay: vi.fn().mockResolvedValue(ok({ sceneCount: 2 })),
        invokeGenerateCharacters: vi.fn().mockResolvedValue(ok({ characterCount: 1 })),
        invokeGenerateShotlist: vi.fn().mockResolvedValue(ok({ shotCount: 4 })),
        ...overrides,
    };
}

function buildRepository(state: Partial<StoryModeState> = {}): StoryRepositoryReader {
    const built: StoryModeState = {
        id: 's1',
        topic: '',
        breakdown: '',
        screenplay: [],
        characters: [],
        shotlist: [],
        currentStep: 'breakdown',
        updatedAt: 0,
        ...state,
    } as StoryModeState;
    return { getState: () => built };
}

describe('runStoryPipeline — happy path', () => {
    it('walks the four steps and lands on complete', async () => {
        const services = buildServices();
        const repository = buildRepository({
            screenplay: [{ heading: 'INT. CAFE — DAY', action: '', dialogue: [] }] as never,
            characters: [{ name: 'Hero' }] as never,
            shotlist: [{ shotId: 'sh1' }] as never,
        });

        const { snapshot, storyState } = await runStoryPipeline({ topic: 'A spy in Paris' }, { services, repository });

        expect(snapshot.value).toBe('complete');
        expect(snapshot.status).toBe('done');
        expect(snapshot.context.sessionId).toBe('s1');
        expect(snapshot.context.breakdown).toBe('a story');
        expect(snapshot.context.screenplay).toHaveLength(1);
        expect(snapshot.context.characters).toHaveLength(1);
        expect(snapshot.context.shotlist).toHaveLength(1);
        expect(snapshot.context.error).toBeNull();
        expect(storyState).not.toBeNull();
    });

    it('threads the canonical sessionId from breakdown into every subsequent call', async () => {
        const screenplay = vi.fn().mockResolvedValue(ok());
        const characters = vi.fn().mockResolvedValue(ok());
        const shotlist = vi.fn().mockResolvedValue(ok());
        const services = buildServices({
            invokeGenerateBreakdown: vi.fn().mockResolvedValue(ok({ sessionId: 'canonical_id', breakdown: 'b' })),
            invokeCreateScreenplay: screenplay,
            invokeGenerateCharacters: characters,
            invokeGenerateShotlist: shotlist,
        });

        await runStoryPipeline({ topic: 't', sessionId: 'placeholder' }, { services, repository: buildRepository() });

        expect(screenplay).toHaveBeenCalledWith('canonical_id');
        expect(characters).toHaveBeenCalledWith('canonical_id');
        expect(shotlist).toHaveBeenCalledWith('canonical_id');
    });

    it('passes targetDurationSeconds to invokeGenerateBreakdown', async () => {
        const breakdown = vi.fn().mockResolvedValue(ok({ sessionId: 'x', breakdown: '' }));
        const services = buildServices({ invokeGenerateBreakdown: breakdown });

        await runStoryPipeline({ topic: 't', targetDurationSeconds: 90 }, { services, repository: buildRepository() });

        expect(breakdown).toHaveBeenCalledWith('t', undefined, 90);
    });
});

describe('runStoryPipeline — short-circuits on failure', () => {
    it('breakdown failure leaves the machine in error and does not call later steps', async () => {
        const screenplay = vi.fn();
        const services = buildServices({
            invokeGenerateBreakdown: vi.fn().mockResolvedValue(err('LLM down')),
            invokeCreateScreenplay: screenplay,
        });

        const { snapshot } = await runStoryPipeline({ topic: 't' }, { services, repository: buildRepository() });

        expect(snapshot.value).toBe('error');
        expect(snapshot.context.error).toBe('LLM down');
        expect(screenplay).not.toHaveBeenCalled();
    });

    it('screenplay failure stops at error after a successful breakdown', async () => {
        const characters = vi.fn();
        const services = buildServices({
            invokeCreateScreenplay: vi.fn().mockResolvedValue(err('parse error')),
            invokeGenerateCharacters: characters,
        });

        const { snapshot } = await runStoryPipeline({ topic: 't' }, { services, repository: buildRepository() });

        expect(snapshot.value).toBe('error');
        expect(snapshot.context.error).toBe('parse error');
        expect(snapshot.context.sessionId).toBe('s1');
        expect(characters).not.toHaveBeenCalled();
    });

    it('characters failure short-circuits before shotlist', async () => {
        const shotlist = vi.fn();
        const services = buildServices({
            invokeGenerateCharacters: vi.fn().mockResolvedValue(err('extraction failed')),
            invokeGenerateShotlist: shotlist,
        });

        const { snapshot } = await runStoryPipeline({ topic: 't' }, { services, repository: buildRepository() });

        expect(snapshot.value).toBe('error');
        expect(snapshot.context.error).toBe('extraction failed');
        expect(shotlist).not.toHaveBeenCalled();
    });

    it('shotlist failure leaves error with prior steps populated', async () => {
        const services = buildServices({
            invokeGenerateShotlist: vi.fn().mockResolvedValue(err('shotlist parser')),
        });
        const repository = buildRepository({
            screenplay: [{ heading: 'h', action: '', dialogue: [] }] as never,
            characters: [{ name: 'A' }] as never,
        });

        const { snapshot } = await runStoryPipeline({ topic: 't' }, { services, repository });

        expect(snapshot.value).toBe('error');
        expect(snapshot.context.error).toBe('shotlist parser');
        expect(snapshot.context.screenplay).toHaveLength(1);
        expect(snapshot.context.characters).toHaveLength(1);
        expect(snapshot.context.shotlist).toEqual([]);
    });

    it('breakdown success without sessionId is treated as failure', async () => {
        const services = buildServices({
            invokeGenerateBreakdown: vi.fn().mockResolvedValue({ success: true } as StoryToolResult),
        });

        const { snapshot } = await runStoryPipeline({ topic: 't' }, { services, repository: buildRepository() });

        expect(snapshot.value).toBe('error');
        expect(snapshot.context.error).toBe('Breakdown failed');
    });
});

describe('runStoryPipeline — repository hydration', () => {
    it('exposes the final storyState read from the repository', async () => {
        const expected = {
            id: 's1', topic: 't', breakdown: 'b', screenplay: [], characters: [], shotlist: [],
            currentStep: 'shotlist', updatedAt: 1,
        } as unknown as StoryModeState;
        const services = buildServices();
        const repository: StoryRepositoryReader = { getState: vi.fn().mockReturnValue(expected) };

        const { storyState } = await runStoryPipeline({ topic: 't' }, { services, repository });

        expect(storyState).toBe(expected);
    });
});
