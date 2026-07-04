import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActor, setup } from 'xstate';

import { createPersistenceLogic } from '../actors/persistenceActor';
import type { ProductionState } from '@studio/shared/src/services/ai/production/types';
import { createInitialState } from '@studio/shared/src/services/ai/production/types';

// Build a tiny harness machine that invokes the persistence actor and forwards
// its output events into a flat array for assertion.
function buildHarness(saveImpl: (sessionId: string, state: ProductionState) => Promise<void>, debounceMs = 1000) {
    const captured: Array<{ type: string; sessionId?: string; error?: string }> = [];

    type HarnessEvent =
        | { type: 'PERSISTENCE_SUCCESS'; sessionId: string }
        | { type: 'PERSISTENCE_FAILED'; sessionId: string; error: string };

    const persistenceLogic = createPersistenceLogic({ save: saveImpl, debounceMs });

    const harness = setup({
        types: {
            events: {} as HarnessEvent,
        },
        actors: {
            persistence: persistenceLogic,
        },
    }).createMachine({
        id: 'harness',
        invoke: {
            id: 'persistence',
            src: 'persistence',
            input: { save: saveImpl, debounceMs },
        },
        on: {
            PERSISTENCE_SUCCESS: { actions: ({ event }) => captured.push({ type: event.type, sessionId: event.sessionId }) },
            PERSISTENCE_FAILED: { actions: ({ event }) => captured.push({ type: event.type, sessionId: event.sessionId, error: event.error }) },
        },
    });

    const actor = createActor(harness).start();
    return { actor, captured };
}

function persistenceRef(actor: { getSnapshot(): { children: Record<string, unknown> } }) {
    return actor.getSnapshot().children.persistence as { send: (e: unknown) => void };
}

describe('persistenceActor', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('debounces consecutive STATE_UPDATED events into a single save', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const { actor, captured } = buildHarness(save, 1000);
        const state = createInitialState();

        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state });
        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state });
        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state });

        expect(save).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1000);
        await Promise.resolve();

        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith('s1', state);
        expect(captured.map((e) => e.type)).toEqual(['PERSISTENCE_SUCCESS']);
        actor.stop();
    });

    it('FLUSH for a specific session writes immediately', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const { actor } = buildHarness(save, 1000);
        const state = createInitialState();

        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state });
        persistenceRef(actor).send({ type: 'FLUSH', sessionId: 's1' });

        // Microtask boundary — promise from save still pending until next tick.
        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(1);
        actor.stop();
    });

    it('FLUSH without sessionId flushes every pending session', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const { actor } = buildHarness(save, 1000);
        const state = createInitialState();

        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 'a', state });
        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 'b', state });
        persistenceRef(actor).send({ type: 'FLUSH' });

        await Promise.resolve();
        expect(save).toHaveBeenCalledTimes(2);
        expect(save.mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'b']);
        actor.stop();
    });

    it('reports PERSISTENCE_FAILED when the save promise rejects', async () => {
        const save = vi.fn().mockRejectedValue(new Error('disk full'));
        const { actor, captured } = buildHarness(save, 100);
        const state = createInitialState();

        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state });
        await vi.advanceTimersByTimeAsync(100);
        // Let the rejected promise settle.
        await Promise.resolve();
        await Promise.resolve();

        expect(captured).toEqual([
            { type: 'PERSISTENCE_FAILED', sessionId: 's1', error: 'disk full' },
        ]);
        actor.stop();
    });

    it('cancels pending writes on stop so no late save fires', async () => {
        const save = vi.fn().mockResolvedValue(undefined);
        const { actor } = buildHarness(save, 1000);

        persistenceRef(actor).send({ type: 'STATE_UPDATED', sessionId: 's1', state: createInitialState() });
        actor.stop();

        await vi.advanceTimersByTimeAsync(5000);
        await Promise.resolve();

        expect(save).not.toHaveBeenCalled();
    });
});
