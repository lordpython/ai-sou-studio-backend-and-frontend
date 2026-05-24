/**
 * useProductionRun — React hook that drives a single production run end-to-end
 * through the XState machines in `shared/src/machines`.
 *
 * Combines:
 *   - sseClientMachine        — connection lifecycle (connect → connected → reconnect → disconnected)
 *   - productionPipelineMachine — supervisor + subagent stage progression
 *   - createSSEConnectionLogic — owns the EventSource and forwards events
 *
 * Replaces ad-hoc calls to `startProductionRun` + `subscribeToProductionRun`
 * in components. Callers get a single snapshot and a `start()` function.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMachine } from '@xstate/react';
import { type Actor, createActor } from 'xstate';

import { sseClientMachine } from '@studio/shared/src/machines/sseClientMachine';
import { productionPipelineMachine } from '@studio/shared/src/machines/productionPipelineMachine';
import { createSSEConnectionLogic } from '@studio/shared/src/machines/actors/sseConnectionActor';
import { sseEventToActorEvent } from '@studio/shared/src/machines/adapters';
import {
    startProductionRun,
    type ProductionEvent,
    type ProductionStartRequest,
} from '@studio/shared/src/services/ai/production/productionApi';
import { buildServerUrl } from '@studio/shared/src/services/cloud/serverBaseUrl';

export interface UseProductionRunOptions {
    /** Override the EventSource constructor — used by tests. */
    createEventSource?: (url: string) => EventSource;
}

export interface UseProductionRunReturn {
    /** Snapshot of the sseClientMachine — `disconnected`/`connecting`/`connected`/... */
    connectionState: string;
    /** Snapshot of the productionPipelineMachine. */
    pipelineState: 'idle' | 'running' | 'complete' | 'error' | 'cancelled' | string;
    /** Coarse percentage 0-100 derived from machine progress. */
    progress: number;
    /** Most recent production event delivered over SSE. */
    lastEvent: ProductionEvent | null;
    /** Last error reported by either machine. */
    error: string | null;
    /** Kick off a new run — calls POST /api/production/start, then opens SSE. */
    start: (request: ProductionStartRequest) => Promise<{ runId: string; sessionId: string }>;
    /**
     * Attach the machines to an already-started run. Use this when another
     * hook (e.g. the legacy `useVideoProductionRefactored`) handles
     * `startProductionRun` itself but still wants the shared machine state
     * to reflect the run for the rest of the app.
     */
    attach: (runId: string, sessionId: string, userRequest?: string) => void;
    /** Forward a production event into the machines (for legacy SSE handlers). */
    ingestEvent: (event: ProductionEvent) => void;
    /** Stop the SSE stream and reset machines. */
    stop: () => void;
}

export function useProductionRun(
    options: UseProductionRunOptions = {},
): UseProductionRunReturn {
    const [sseSnapshot, sendSse] = useMachine(sseClientMachine);
    const pipelineRef = useRef<Actor<typeof productionPipelineMachine> | null>(null);
    if (pipelineRef.current === null) {
        pipelineRef.current = createActor(productionPipelineMachine).start();
    }

    const [pipelineValue, setPipelineValue] = useState<string>('idle');
    const [progress, setProgress] = useState(0);
    const [lastEvent, setLastEvent] = useState<ProductionEvent | null>(null);
    const [error, setError] = useState<string | null>(null);
    const connectionRef = useRef<{ stop: () => void } | null>(null);

    useEffect(() => {
        const pipeline = pipelineRef.current;
        if (!pipeline) return;
        const sub = pipeline.subscribe((snap) => {
            setPipelineValue(formatStateValue(snap.value));
            const ctxProgress = (snap.context as { progress?: { percentage?: number } }).progress;
            if (ctxProgress?.percentage !== undefined) setProgress(ctxProgress.percentage);
            const ctxErrors = (snap.context as { errors?: Array<{ message?: string }> }).errors;
            if (ctxErrors && ctxErrors.length > 0) {
                const last = ctxErrors[ctxErrors.length - 1];
                setError(last?.message ?? 'Production error');
            }
        });
        return () => {
            sub.unsubscribe();
            pipeline.stop();
            pipelineRef.current = null;
        };
    }, []);

    const stop = useCallback(() => {
        connectionRef.current?.stop();
        connectionRef.current = null;
        sendSse({ type: 'DISCONNECT' });
    }, [sendSse]);

    const start = useCallback(
        async (request: ProductionStartRequest) => {
            stop();
            setError(null);
            setProgress(0);
            setLastEvent(null);

            const pipeline = pipelineRef.current;
            if (pipeline) {
                pipeline.send({
                    type: 'START',
                    userRequest: request.topic,
                    sessionId: request.sessionId ?? undefined,
                });
            }

            const response = await startProductionRun(request);
            const url = buildServerUrl(`/api/production/events/${response.runId}`);

            sendSse({ type: 'CONNECT', url });

            const logic = createSSEConnectionLogic();
            const actor = createActor(logic, {
                input: {
                    url,
                    createEventSource: options.createEventSource as never,
                },
            });

            actor.on('*' as never, ((event: { type: string } & Record<string, unknown>) => {
                switch (event.type) {
                    case 'CONNECTED':
                        sendSse({ type: 'CONNECTED' });
                        break;
                    case 'EVENT_RECEIVED': {
                        const ev = event.event as ProductionEvent;
                        setLastEvent(ev);
                        sendSse({ type: 'EVENT_RECEIVED', data: ev });
                        const translated = sseEventToActorEvent(ev);
                        if (translated && pipelineRef.current) {
                            pipelineRef.current.send(translated as never);
                        }
                        break;
                    }
                    case 'COMPLETE':
                        sendSse({ type: 'COMPLETE' });
                        break;
                    case 'CONNECTION_ERROR': {
                        const msg = String(event.error ?? 'connection error');
                        setError(msg);
                        sendSse({ type: 'CONNECTION_ERROR', error: new Error(msg) });
                        break;
                    }
                }
            }) as never);

            actor.start();
            connectionRef.current = { stop: () => actor.stop() };
            return response;
        },
        [options.createEventSource, sendSse, stop],
    );

    const ingestEvent = useCallback(
        (event: ProductionEvent) => {
            setLastEvent(event);
            sendSse({ type: 'EVENT_RECEIVED', data: event });
            const translated = sseEventToActorEvent(event);
            if (translated && pipelineRef.current) {
                pipelineRef.current.send(translated as never);
            }
        },
        [sendSse],
    );

    const attach = useCallback(
        (runId: string, sessionId: string, userRequest?: string) => {
            const pipeline = pipelineRef.current;
            if (pipeline) {
                pipeline.send({
                    type: 'START',
                    userRequest: userRequest ?? '',
                    sessionId,
                });
            }
            sendSse({ type: 'CONNECT', url: buildServerUrl(`/api/production/events/${runId}`) });
            // The caller already owns the EventSource; mark connected so the
            // machine surfaces a sensible state to subscribers.
            sendSse({ type: 'CONNECTED' });
        },
        [sendSse],
    );

    useEffect(() => () => stop(), [stop]);

    return useMemo(
        () => ({
            connectionState: String(sseSnapshot.value),
            pipelineState: pipelineValue,
            progress,
            lastEvent,
            error,
            start,
            attach,
            ingestEvent,
            stop,
        }),
        [sseSnapshot.value, pipelineValue, progress, lastEvent, error, start, attach, ingestEvent, stop],
    );
}

function formatStateValue(value: unknown): string {
    if (typeof value === 'string') return value;
    if (typeof value !== 'object' || value === null) return String(value);
    const obj = value as Record<string, unknown>;
    const top = Object.keys(obj)[0];
    if (top === undefined) return '';
    const inner = obj[top];
    if (typeof inner === 'string') return `${top}.${inner}`;
    if (inner === null || inner === undefined) return top;
    return `${top}.${formatStateValue(inner)}`;
}
