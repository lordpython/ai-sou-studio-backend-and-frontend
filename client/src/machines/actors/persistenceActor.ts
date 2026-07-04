/**
 * Persistence Actor — Debounced IndexedDB writes as an XState callback actor.
 *
 * Phase 3.3 of the migration blueprint. Replaces the imperative
 * `schedulePersistence` / `flushPendingPersistence` pair in
 * `services/ai/production/store.ts` with an actor that machines can `invoke`.
 *
 * Behaviour:
 *   - Receives `STATE_UPDATED` events with a sessionId and state payload
 *   - Debounces writes per-sessionId (default 1s)
 *   - `FLUSH` event forces an immediate write of the latest pending state
 *   - Sends `PERSISTENCE_SUCCESS` / `PERSISTENCE_FAILED` back to the parent
 *   - Cleans up timers on stop so no late writes fire after the parent ends
 */

import { fromCallback } from 'xstate';

import type { ProductionState } from '@studio/shared/src/services/ai/production/types';

export const DEFAULT_PERSISTENCE_DEBOUNCE_MS = 1000;

export type PersistenceInputEvent =
    | { type: 'STATE_UPDATED'; sessionId: string; state: ProductionState }
    | { type: 'FLUSH'; sessionId?: string };

export type PersistenceOutputEvent =
    | { type: 'PERSISTENCE_SUCCESS'; sessionId: string }
    | { type: 'PERSISTENCE_FAILED'; sessionId: string; error: string };

export interface PersistenceActorInput {
    /**
     * The function used to actually write a session. Injected so tests can
     * pass a fake and so callers can choose between IndexedDB, in-memory,
     * cloud, etc.
     */
    save: (sessionId: string, state: ProductionState) => Promise<void>;
    /** Debounce window per session. Defaults to 1s. */
    debounceMs?: number;
}

interface PendingWrite {
    state: ProductionState;
    timer: ReturnType<typeof setTimeout>;
}

/**
 * Build a callback actor that batches writes per-session and reports outcomes
 * back to the parent. Invoke it from a parent machine like:
 *
 * ```ts
 * invoke: {
 *   id: 'persistence',
 *   src: createPersistenceLogic({ save: saveProductionSession }),
 * }
 * ```
 */
export function createPersistenceLogic(input: PersistenceActorInput) {
    const debounceMs = input.debounceMs ?? DEFAULT_PERSISTENCE_DEBOUNCE_MS;

    return fromCallback<PersistenceInputEvent, PersistenceActorInput>(({ sendBack, receive }) => {
        const pending = new Map<string, PendingWrite>();

        function performWrite(sessionId: string, state: ProductionState): void {
            input.save(sessionId, state)
                .then(() => sendBack({ type: 'PERSISTENCE_SUCCESS', sessionId }))
                .catch((error: unknown) =>
                    sendBack({
                        type: 'PERSISTENCE_FAILED',
                        sessionId,
                        error: error instanceof Error ? error.message : String(error),
                    }),
                );
        }

        function flush(sessionId: string): void {
            const entry = pending.get(sessionId);
            if (!entry) return;
            clearTimeout(entry.timer);
            pending.delete(sessionId);
            performWrite(sessionId, entry.state);
        }

        receive((event) => {
            if (event.type === 'STATE_UPDATED') {
                const existing = pending.get(event.sessionId);
                if (existing) clearTimeout(existing.timer);
                const timer = setTimeout(() => {
                    pending.delete(event.sessionId);
                    performWrite(event.sessionId, event.state);
                }, debounceMs);
                pending.set(event.sessionId, { state: event.state, timer });
                return;
            }
            if (event.type === 'FLUSH') {
                if (event.sessionId) {
                    flush(event.sessionId);
                } else {
                    for (const sessionId of Array.from(pending.keys())) {
                        flush(sessionId);
                    }
                }
            }
        });

        return () => {
            for (const { timer } of pending.values()) clearTimeout(timer);
            pending.clear();
        };
    });
}
