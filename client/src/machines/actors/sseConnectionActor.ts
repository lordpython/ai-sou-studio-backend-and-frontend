/**
 * SSE Connection Actor — Owns the EventSource lifecycle for a production run.
 *
 * Phase 3.2 of the migration blueprint. Replaces the closure-based reconnect
 * logic in `productionApi.subscribeToProductionRun` with a callback actor that
 * a parent machine can `invoke`. The parent (typically a composition of
 * `sseClientMachine`) decides when to connect, reconnect, or fall back to
 * polling; this actor just runs one EventSource attempt and reports outcomes.
 *
 * Output events sent to the parent:
 *   CONNECTED                          — onopen fired
 *   EVENT_RECEIVED { event }           — a parsed ProductionEvent arrived
 *   COMPLETE { success, error? }       — the stream signalled completion
 *   CONNECTION_ERROR { error }         — onerror or parse failure
 */

import { fromCallback } from 'xstate';

import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';

export type SSEConnectionInputEvent =
    | { type: 'DISCONNECT' };

export type SSEConnectionOutputEvent =
    | { type: 'CONNECTED' }
    | { type: 'EVENT_RECEIVED'; event: ProductionEvent }
    | { type: 'COMPLETE'; success: boolean; error?: string }
    | { type: 'CONNECTION_ERROR'; error: string };

/**
 * Minimal EventSource shape we depend on. Lets tests inject a fake without
 * pulling in the full DOM lib.
 */
export interface EventSourceLike {
    onopen?: ((this: EventSourceLike, ev: Event) => unknown) | null;
    onmessage?: ((this: EventSourceLike, ev: MessageEvent) => unknown) | null;
    onerror?: ((this: EventSourceLike, ev: Event) => unknown) | null;
    close(): void;
}

export type EventSourceFactory = (url: string) => EventSourceLike;

export interface SSEConnectionInput {
    url: string;
    /** Override the EventSource constructor — used by tests. */
    createEventSource?: EventSourceFactory;
}

const defaultFactory: EventSourceFactory = (url) => {
    if (typeof EventSource === 'undefined') {
        throw new Error('EventSource is not available in this environment');
    }
    return new EventSource(url) as unknown as EventSourceLike;
};

export function createSSEConnectionLogic() {
    return fromCallback<SSEConnectionInputEvent, SSEConnectionInput>(({ sendBack, receive, input }) => {
        const factory = input.createEventSource ?? defaultFactory;
        let source: EventSourceLike | null = null;
        let closed = false;

        try {
            source = factory(input.url);
        } catch (error) {
            sendBack({
                type: 'CONNECTION_ERROR',
                error: error instanceof Error ? error.message : String(error),
            });
            return () => {};
        }

        source.onopen = () => {
            if (!closed) sendBack({ type: 'CONNECTED' });
        };

        source.onmessage = (message: MessageEvent) => {
            if (closed) return;
            try {
                const event = JSON.parse(message.data) as ProductionEvent;
                sendBack({ type: 'EVENT_RECEIVED', event });
                if (event.isComplete) {
                    closed = true;
                    source?.close();
                    sendBack({
                        type: 'COMPLETE',
                        success: event.success !== false,
                        error: event.error,
                    });
                }
            } catch (error) {
                sendBack({
                    type: 'CONNECTION_ERROR',
                    error: error instanceof Error ? error.message : `Failed to parse SSE payload: ${String(error)}`,
                });
            }
        };

        source.onerror = () => {
            if (closed) return;
            sendBack({ type: 'CONNECTION_ERROR', error: 'EventSource error' });
        };

        receive((event) => {
            if (event.type === 'DISCONNECT') {
                closed = true;
                source?.close();
            }
        });

        return () => {
            closed = true;
            source?.close();
        };
    });
}
