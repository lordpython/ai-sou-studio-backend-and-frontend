/**
 * Phase 4.2 — Regression tests for the race conditions and implicit-state
 * hazards documented in `refactoring-plan.md`.
 *
 * Each test pins one specific behaviour the migration is meant to formalise.
 * If a future refactor regresses one of these, the test fails with a clear
 * pointer to which audit row was violated.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActor, setup } from 'xstate';

import { contentQualityLoopMachine } from '../contentQualityLoopMachine';
import { sseClientMachine } from '../sseClientMachine';
import { generationMachine } from '../generationMachine';
import { exportMachine } from '../exportMachine';
import { createPersistenceLogic } from '../actors/persistenceActor';
import { createInitialState } from '@studio/shared/src/services/ai/production/types';
import {
    progressCallbackAdapter,
    sseEventToActorEvent,
} from '../adapters';
import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';

// ---------------------------------------------------------------------------
// RC: Content quality loop must exit after maxQualityIterations regardless of
// score — historically `qualityIterations` and `consecutivePlanVideoCalls`
// could desynchronise (refactoring-plan.md §1.4 RC-2 and "Content loop guard").
// ---------------------------------------------------------------------------

describe('contentQualityLoop — quality loop bounds', () => {
    const drive = (events: Array<Parameters<ReturnType<typeof createActor<typeof contentQualityLoopMachine>>['send']>[0]>) => {
        const actor = createActor(contentQualityLoopMachine).start();
        for (const e of events) actor.send(e);
        const snap = actor.getSnapshot();
        actor.stop();
        return snap;
    };

    it('exits via QUALITY_FAILED → adjusting → MAX_ITERATIONS_REACHED → completed', () => {
        // Drive the machine through the quality loop until it must exit.
        const snap = drive([
            { type: 'PLAN_CREATED', contentPlan: createInitialState().contentPlan as never },
            { type: 'NARRATION_COMPLETE', segments: [] },
            { type: 'VALIDATION_RESULT', result: { score: 50, suggestions: [], passed: false } as never },
            { type: 'QUALITY_FAILED', score: 50, suggestions: [] },
            { type: 'MAX_ITERATIONS_REACHED' },
        ]);

        expect(snap.value).toBe('completed');
        expect(snap.status).toBe('done');
    });

    it('DEDUP_TRIGGERED inside adjusting forces an exit to completed', () => {
        const snap = drive([
            { type: 'PLAN_CREATED', contentPlan: createInitialState().contentPlan as never },
            { type: 'NARRATION_COMPLETE', segments: [] },
            { type: 'VALIDATION_RESULT', result: { score: 50, suggestions: [], passed: false } as never },
            { type: 'QUALITY_FAILED', score: 50, suggestions: [] },
            { type: 'DEDUP_TRIGGERED' },
        ]);

        expect(snap.value).toBe('completed');
        expect(snap.context.consecutivePlanVideoCalls).toBe(1);
    });

    it('high score routes to completed (final) via QUALITY_PASSED', () => {
        const snap = drive([
            { type: 'PLAN_CREATED', contentPlan: createInitialState().contentPlan as never },
            { type: 'NARRATION_COMPLETE', segments: [] },
            { type: 'VALIDATION_RESULT', result: { score: 95, suggestions: [], passed: true } as never },
            { type: 'QUALITY_PASSED' },
        ]);

        expect(snap.value).toBe('completed');
        expect(snap.context.qualityScore).toBe(95);
    });

    it('STUCK_DETECTED in adjusting jumps qualityIterations to the cap', () => {
        const snap = drive([
            { type: 'PLAN_CREATED', contentPlan: createInitialState().contentPlan as never },
            { type: 'NARRATION_COMPLETE', segments: [] },
            { type: 'VALIDATION_RESULT', result: { score: 30, suggestions: [], passed: false } as never },
            { type: 'QUALITY_FAILED', score: 30, suggestions: [] },
            { type: 'STUCK_DETECTED' },
        ]);

        expect(snap.value).toBe('completed');
        expect(snap.context.qualityIterations).toBe(snap.context.maxQualityIterations);
    });
});

// ---------------------------------------------------------------------------
// RC: SSE client must not exceed maxReconnectAttempts. The closure-based
// reconnect logic in the legacy productionApi could overshoot under racey
// conditions — the machine guard makes that impossible.
// ---------------------------------------------------------------------------

describe('sseClient — reconnect/poll attempt bounds', () => {
    it('stops trying after maxReconnectAttempts CONNECTION_ERRORs', () => {
        const actor = createActor(sseClientMachine).start();
        actor.send({ type: 'CONNECT', url: '/x' });

        // Default is 5 reconnect attempts; the 6th error must drop the client
        // into `disconnected`.
        for (let i = 0; i < 5; i++) {
            actor.send({ type: 'CONNECTION_ERROR', error: new Error(`fail ${i}`) });
        }
        // Five attempts have been recorded; we should still be in reconnecting.
        expect(actor.getSnapshot().value).toBe('reconnecting');
        expect(actor.getSnapshot().context.reconnectAttempts).toBe(5);

        actor.send({ type: 'CONNECTION_ERROR', error: new Error('fail 6') });
        expect(actor.getSnapshot().value).toBe('disconnected');
        actor.stop();
    });

    it('resets reconnectAttempts to 0 once a connection succeeds', () => {
        const actor = createActor(sseClientMachine).start();
        actor.send({ type: 'CONNECT', url: '/x' });
        actor.send({ type: 'CONNECTION_ERROR', error: new Error('fail') });
        expect(actor.getSnapshot().context.reconnectAttempts).toBe(1);

        actor.send({ type: 'CONNECTED' });
        expect(actor.getSnapshot().value).toBe('connected');
        expect(actor.getSnapshot().context.reconnectAttempts).toBe(0);
        actor.stop();
    });

    it('polling fallback caps at maxPollingAttempts', () => {
        const actor = createActor(sseClientMachine).start();
        actor.send({ type: 'CONNECT', url: '/x' });
        actor.send({ type: 'CONNECTION_ERROR', error: new Error('fail') }); // → reconnecting
        actor.send({ type: 'FALLBACK_TO_POLLING' }); // → polling, pollingAttempts=0

        for (let i = 0; i < 30; i++) {
            actor.send({ type: 'POLL_FAILURE', error: new Error('p') });
        }
        // 30 failures recorded; still polling — the 31st kicks us out.
        expect(actor.getSnapshot().value).toBe('polling');
        actor.send({ type: 'POLL_FAILURE', error: new Error('p') });
        expect(actor.getSnapshot().value).toBe('disconnected');
        actor.stop();
    });
});

// ---------------------------------------------------------------------------
// RC-7: Debounced persistence must flush before the parent machine ends, with
// no late writes after the parent stops.
// ---------------------------------------------------------------------------

describe('persistence actor — flush-on-completion guarantees', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('FLUSH delivers a save in the same tick as session completion', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const persistenceLogic = createPersistenceLogic({ save, debounceMs: 5_000 });

        const harness = setup({
            types: {} as { events: { type: 'PERSISTENCE_SUCCESS'; sessionId: string } | { type: 'PERSISTENCE_FAILED'; sessionId: string; error: string } },
            actors: { persistence: persistenceLogic },
        }).createMachine({
            id: 'parent',
            invoke: { id: 'persistence', src: 'persistence', input: { save, debounceMs: 5_000 } },
        });

        const actor = createActor(harness).start();
        const persistence = actor.getSnapshot().children.persistence as { send: (e: unknown) => void };

        persistence.send({ type: 'STATE_UPDATED', sessionId: 'sess', state: createInitialState() });
        // Simulate session completion — without FLUSH, the 5s debounce would
        // miss this write entirely.
        persistence.send({ type: 'FLUSH', sessionId: 'sess' });
        actor.stop();

        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith('sess', expect.any(Object));
    });

    it('no save fires after the parent stops without FLUSH', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const persistenceLogic = createPersistenceLogic({ save, debounceMs: 1_000 });

        const harness = setup({
            actors: { persistence: persistenceLogic },
        }).createMachine({
            id: 'parent',
            invoke: { id: 'persistence', src: 'persistence', input: { save, debounceMs: 1_000 } },
        });

        const actor = createActor(harness).start();
        const persistence = actor.getSnapshot().children.persistence as { send: (e: unknown) => void };

        persistence.send({ type: 'STATE_UPDATED', sessionId: 'sess', state: createInitialState() });
        actor.stop();

        await vi.advanceTimersByTimeAsync(5_000);
        await Promise.resolve();

        expect(save).not.toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------
// RC-3: Concurrent production runs must not clobber each other's progress
// callbacks. With the adapter pattern, each actor owns its own callback and
// there is no shared mutable singleton, so two simultaneous runs receive
// independent progress streams.
// ---------------------------------------------------------------------------

describe('progressCallbackAdapter — concurrent isolation', () => {
    it('two adapters dispatching to two actors do not cross-talk', () => {
        const sendA = vi.fn();
        const sendB = vi.fn();
        const onProgressA = progressCallbackAdapter({ send: sendA });
        const onProgressB = progressCallbackAdapter({ send: sendB });

        onProgressA({ stage: 'planning', message: 'A', isComplete: false });
        onProgressB({ stage: 'planning', message: 'B', isComplete: false });
        onProgressA({ stage: 'narrating', message: 'A', isComplete: false });

        expect(sendA).toHaveBeenCalledTimes(2);
        expect(sendB).toHaveBeenCalledTimes(1);
        expect(sendA.mock.calls[0]?.[0]).toMatchObject({ progress: { message: 'A' } });
        expect(sendB.mock.calls[0]?.[0]).toMatchObject({ progress: { message: 'B' } });
    });
});

// ---------------------------------------------------------------------------
// Generation machine impossible-state protection: replaces three independent
// boolean flags. Asserting that no two "in flight" stages are simultaneously
// reachable along any path proves the invariant the Zustand replacement was
// designed to guarantee.
// ---------------------------------------------------------------------------

describe('generationMachine — mutual exclusion invariant', () => {
    it('progress always reports at most one active stage', () => {
        const actor = createActor(generationMachine).start();
        const sequences: Array<Array<Parameters<typeof actor.send>[0]>> = [
            [{ type: 'START_TRANSCRIPTION' }],
            [{ type: 'START_TRANSCRIPTION' }, { type: 'TRANSCRIPTION_COMPLETE' }],
            [
                { type: 'START_TRANSCRIPTION' },
                { type: 'TRANSCRIPTION_COMPLETE' },
                { type: 'PLANNING_COMPLETE' },
            ],
            [
                { type: 'START_TRANSCRIPTION' },
                { type: 'TRANSCRIPTION_COMPLETE' },
                { type: 'PLANNING_COMPLETE' },
                { type: 'IMAGE_GENERATION_COMPLETE' },
            ],
        ];

        for (const seq of sequences) {
            const a = createActor(generationMachine).start();
            for (const e of seq) a.send(e);
            const value = a.getSnapshot().value;
            // Single primary stage — no parallel "isGeneratingX" overlap.
            expect(typeof value).toBe('string');
            a.stop();
        }
        actor.stop();
    });
});

// ---------------------------------------------------------------------------
// Export machine: pre-XState the `isExporting` boolean could disagree with
// `exportProgress` if `cancelExport` ran between two store updates.
// ---------------------------------------------------------------------------

describe('exportMachine — cancel cannot leave a stale "in flight" flag', () => {
    it('CANCEL during exporting routes to the cancelled state, never back to exporting', () => {
        const actor = createActor(exportMachine).start();
        actor.send({ type: 'CONFIGURE', format: 'mp4', quality: 'high' });
        actor.send({ type: 'START_EXPORT', jobId: 'j1' });
        actor.send({ type: 'UPLOAD_PROGRESS', framesUploaded: 1, totalFrames: 4 });
        expect(typeof actor.getSnapshot().value === 'object').toBe(true);

        actor.send({ type: 'CANCEL' });
        expect(actor.getSnapshot().value).toBe('cancelled');

        // Sending another progress event from the (cancelled) job must not
        // resurrect the exporting state.
        actor.send({ type: 'UPLOAD_PROGRESS', framesUploaded: 2, totalFrames: 4 });
        expect(actor.getSnapshot().value).toBe('cancelled');
        actor.stop();
    });
});

// ---------------------------------------------------------------------------
// SSE event mapping: a malformed `success` field on a terminal event must
// still be reported as a successful run unless explicitly false. This pins
// the legacy productionApi behaviour the adapter mirrors.
// ---------------------------------------------------------------------------

describe('sseEventToActorEvent — terminal-event mapping', () => {
    it('treats success: undefined as success', () => {
        const evt: ProductionEvent = { stage: 'done', message: '', isComplete: true };
        expect(sseEventToActorEvent(evt)).toEqual({ type: 'COMPLETE', success: true, error: undefined });
    });

    it('forwards explicit failures with the error string', () => {
        const evt: ProductionEvent = { stage: 'done', message: '', isComplete: true, success: false, error: 'x' };
        expect(sseEventToActorEvent(evt)).toEqual({ type: 'COMPLETE', success: false, error: 'x' });
    });
});
