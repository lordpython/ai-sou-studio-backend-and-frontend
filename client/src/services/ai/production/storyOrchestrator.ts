/**
 * Story Pipeline Orchestrator — Phase 5 step 1.
 *
 * Drives `storyPipelineMachine` through the four `storyService` calls,
 * advancing the actor by sending the appropriate event after each tool
 * resolves. Returns the final snapshot plus the hydrated story state.
 *
 * Dependencies are injectable so the orchestrator can be unit-tested without
 * spinning up LangChain, the LLM, or IndexedDB.
 */

import { createActor, type SnapshotFrom } from 'xstate';

import { storyPipelineMachine } from '../../../machines/storyPipelineMachine';
import type { StoryPipelineEvent } from '@studio/shared/src/machines/types';
import type { StoryToolResult } from '@studio/shared/src/services/ai/production/storyService';
import type { StoryModeState } from '@studio/shared/src/services/ai/production/types';

export interface StoryServices {
    invokeGenerateBreakdown(topic: string, sessionId?: string, targetDurationSeconds?: number): Promise<StoryToolResult>;
    invokeCreateScreenplay(sessionId: string): Promise<StoryToolResult>;
    invokeGenerateCharacters(sessionId: string): Promise<StoryToolResult>;
    invokeGenerateShotlist(sessionId: string): Promise<StoryToolResult>;
}

export interface StoryRepositoryReader {
    getState(sessionId: string): StoryModeState | null;
}

export interface RunStoryPipelineInput {
    topic: string;
    sessionId?: string;
    formatId?: string;
    genre?: string;
    language?: 'ar' | 'en';
    targetDurationSeconds?: number;
}

export interface RunStoryPipelineResult {
    snapshot: SnapshotFrom<typeof storyPipelineMachine>;
    storyState: StoryModeState | null;
}

export interface RunStoryPipelineOptions {
    services?: StoryServices;
    repository?: StoryRepositoryReader;
    /**
     * Called once for every event the orchestrator sends to its internal
     * actor. Useful for UIs that want to mirror the pipeline state without
     * subscribing to the (private) actor directly.
     */
    onActorEvent?: (event: StoryPipelineEvent) => void;
}

/**
 * Default service bindings — defer the import so tests can stub the
 * dependency without paying the LangChain import cost.
 */
async function loadDefaultServices(): Promise<StoryServices> {
    const mod = await import('@studio/shared/src/services/ai/production/storyService');
    return {
        invokeGenerateBreakdown: mod.invokeGenerateBreakdown,
        invokeCreateScreenplay: mod.invokeCreateScreenplay,
        invokeGenerateCharacters: mod.invokeGenerateCharacters,
        invokeGenerateShotlist: mod.invokeGenerateShotlist,
    };
}

async function loadDefaultRepository(): Promise<StoryRepositoryReader> {
    const mod = await import('@studio/shared/src/services/ai/production/store');
    return {
        getState: (sessionId: string) => mod.storyModeStore.get(sessionId) ?? null,
    };
}

/**
 * Run the story pipeline end-to-end. Each tool failure short-circuits the
 * pipeline through `STEP_FAILED`, leaving the machine in `error` so the
 * caller can inspect `snapshot.context.error`.
 */
export async function runStoryPipeline(
    input: RunStoryPipelineInput,
    options: RunStoryPipelineOptions = {},
): Promise<RunStoryPipelineResult> {
    const services = options.services ?? (await loadDefaultServices());
    const repository = options.repository ?? (await loadDefaultRepository());
    const emit = options.onActorEvent ?? (() => {});

    const actor = createActor(storyPipelineMachine).start();
    const send = (event: StoryPipelineEvent) => {
        actor.send(event);
        emit(event);
    };

    send({
        type: 'START',
        topic: input.topic,
        sessionId: input.sessionId,
        formatId: input.formatId as never,
        genre: input.genre,
        language: input.language,
        targetDurationSeconds: input.targetDurationSeconds,
    });

    const fail = (step: 'breakdown' | 'screenplay' | 'characters' | 'shotlist', error: string) => {
        send({ type: 'STEP_FAILED', step, error });
    };

    const finish = (sessionId: string): RunStoryPipelineResult => {
        const snapshot = actor.getSnapshot();
        actor.stop();
        return { snapshot, storyState: repository.getState(sessionId) };
    };

    // Step 1: breakdown — establishes the canonical sessionId.
    const breakdown = await services.invokeGenerateBreakdown(input.topic, input.sessionId, input.targetDurationSeconds);
    if (!breakdown.success || !breakdown.sessionId) {
        fail('breakdown', breakdown.error ?? 'Breakdown failed');
        return finish(input.sessionId ?? '');
    }
    const sessionId = breakdown.sessionId;
    const breakdownText =
        (typeof (breakdown as { breakdown?: unknown }).breakdown === 'string'
            ? (breakdown as { breakdown?: unknown }).breakdown as string
            : '') || '';
    send({ type: 'BREAKDOWN_COMPLETE', breakdown: breakdownText, sessionId });

    // Step 2: screenplay.
    const screenplay = await services.invokeCreateScreenplay(sessionId);
    if (!screenplay.success) {
        fail('screenplay', screenplay.error ?? 'Screenplay failed');
        return finish(sessionId);
    }
    const screenplayState = repository.getState(sessionId);
    send({ type: 'SCREENPLAY_COMPLETE', scenes: screenplayState?.screenplay ?? [] });

    // Step 3: characters.
    const characters = await services.invokeGenerateCharacters(sessionId);
    if (!characters.success) {
        fail('characters', characters.error ?? 'Characters failed');
        return finish(sessionId);
    }
    const charactersState = repository.getState(sessionId);
    send({ type: 'CHARACTERS_COMPLETE', characters: charactersState?.characters ?? [] });

    // Step 4: shotlist.
    const shotlist = await services.invokeGenerateShotlist(sessionId);
    if (!shotlist.success) {
        fail('shotlist', shotlist.error ?? 'Shotlist failed');
        return finish(sessionId);
    }
    const shotlistState = repository.getState(sessionId);
    send({ type: 'SHOTLIST_COMPLETE', shotlist: shotlistState?.shotlist ?? [] });

    return finish(sessionId);
}
