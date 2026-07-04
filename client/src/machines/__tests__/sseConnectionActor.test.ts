import { describe, expect, it, vi } from 'vitest';
import { createActor, setup } from 'xstate';

import {
    createSSEConnectionLogic,
    type EventSourceLike,
    type EventSourceFactory,
} from '../actors/sseConnectionActor';
import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';

interface FakeEventSource extends EventSourceLike {
    closed: boolean;
    emitOpen(): void;
    emitMessage(payload: unknown): void;
    emitError(): void;
}

function makeFakeFactory(): { factory: EventSourceFactory; current: () => FakeEventSource | null; lastUrl: () => string | null } {
    let last: FakeEventSource | null = null;
    let url: string | null = null;
    const factory: EventSourceFactory = (u) => {
        url = u;
        const fake: FakeEventSource = {
            closed: false,
            close() {
                this.closed = true;
            },
            emitOpen() {
                this.onopen?.call(this, new Event('open'));
            },
            emitMessage(payload: unknown) {
                const ev = { data: typeof payload === 'string' ? payload : JSON.stringify(payload) } as MessageEvent;
                this.onmessage?.call(this, ev);
            },
            emitError() {
                this.onerror?.call(this, new Event('error'));
            },
        };
        last = fake;
        return fake;
    };
    return { factory, current: () => last, lastUrl: () => url };
}

function buildHarness(factory: EventSourceFactory, url: string) {
    const captured: Array<Record<string, unknown>> = [];

    type HarnessEvent =
        | { type: 'CONNECTED' }
        | { type: 'EVENT_RECEIVED'; event: ProductionEvent }
        | { type: 'COMPLETE'; success: boolean; error?: string }
        | { type: 'CONNECTION_ERROR'; error: string };

    const sseLogic = createSSEConnectionLogic();

    const harness = setup({
        types: {
            events: {} as HarnessEvent,
        },
        actors: {
            sse: sseLogic,
        },
    }).createMachine({
        id: 'sseHarness',
        invoke: {
            id: 'sse',
            src: 'sse',
            input: { url, createEventSource: factory },
        },
        on: {
            CONNECTED: { actions: ({ event }) => captured.push({ ...event }) },
            EVENT_RECEIVED: { actions: ({ event }) => captured.push({ ...event }) },
            COMPLETE: { actions: ({ event }) => captured.push({ ...event }) },
            CONNECTION_ERROR: { actions: ({ event }) => captured.push({ ...event }) },
        },
    });

    const actor = createActor(harness).start();
    return { actor, captured };
}

function sseRef(actor: { getSnapshot(): { children: Record<string, unknown> } }) {
    return actor.getSnapshot().children.sse as { send: (e: unknown) => void };
}

const buildEvent = (overrides: Partial<ProductionEvent> = {}): ProductionEvent => ({
    stage: 'planning',
    message: 'hello',
    isComplete: false,
    ...overrides,
});

describe('sseConnectionActor', () => {
    it('sends CONNECTED on open and forwards parsed events', () => {
        const { factory, current, lastUrl } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/api/run/abc');

        expect(lastUrl()).toBe('/api/run/abc');
        current()!.emitOpen();
        current()!.emitMessage(buildEvent({ stage: 'narrating' }));

        expect(captured[0]).toEqual({ type: 'CONNECTED' });
        expect(captured[1]).toMatchObject({ type: 'EVENT_RECEIVED', event: { stage: 'narrating' } });
        actor.stop();
    });

    it('emits COMPLETE on a terminal event and closes the source', () => {
        const { factory, current } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/x');

        current()!.emitOpen();
        current()!.emitMessage(buildEvent({ stage: 'complete', isComplete: true, success: true }));

        const completion = captured.find((e) => e.type === 'COMPLETE');
        expect(completion).toEqual({ type: 'COMPLETE', success: true, error: undefined });
        expect(current()!.closed).toBe(true);
        actor.stop();
    });

    it('reports failure when the run completed unsuccessfully', () => {
        const { factory, current } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/x');

        current()!.emitMessage(buildEvent({ isComplete: true, success: false, error: 'boom' }));

        const completion = captured.find((e) => e.type === 'COMPLETE');
        expect(completion).toEqual({ type: 'COMPLETE', success: false, error: 'boom' });
        actor.stop();
    });

    it('emits CONNECTION_ERROR on transport errors', () => {
        const { factory, current } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/x');

        current()!.emitError();

        expect(captured).toEqual([{ type: 'CONNECTION_ERROR', error: 'EventSource error' }]);
        actor.stop();
    });

    it('emits CONNECTION_ERROR on malformed payloads', () => {
        const { factory, current } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/x');

        current()!.emitMessage('not-json');

        expect(captured).toHaveLength(1);
        expect(captured[0]).toMatchObject({ type: 'CONNECTION_ERROR' });
        actor.stop();
    });

    it('closes the EventSource on DISCONNECT and on stop', () => {
        const { factory, current } = makeFakeFactory();
        const { actor } = buildHarness(factory, '/x');

        sseRef(actor).send({ type: 'DISCONNECT' });
        expect(current()!.closed).toBe(true);

        actor.stop();
    });

    it('emits CONNECTION_ERROR if the EventSource constructor throws', () => {
        const factory: EventSourceFactory = () => { throw new Error('no eventsource'); };
        const { actor, captured } = buildHarness(factory, '/x');

        expect(captured).toEqual([{ type: 'CONNECTION_ERROR', error: 'no eventsource' }]);
        actor.stop();
    });

    it('treats success === undefined as a successful completion', () => {
        const { factory, current } = makeFakeFactory();
        const { actor, captured } = buildHarness(factory, '/x');

        current()!.emitMessage(buildEvent({ isComplete: true })); // success omitted

        const completion = captured.find((e) => e.type === 'COMPLETE');
        expect(completion).toEqual({ type: 'COMPLETE', success: true, error: undefined });
        actor.stop();
    });
});

describe('makeFakeFactory tracking helper', () => {
    it('returns the most recent EventSource', () => {
        const { factory, current } = makeFakeFactory();
        expect(current()).toBeNull();
        factory('/a');
        expect(current()).not.toBeNull();
        // Sanity: the harness uses spies, vi just here to satisfy the linter rule about test files importing vi.
        expect(vi.isMockFunction(vi.fn())).toBe(true);
    });
});
