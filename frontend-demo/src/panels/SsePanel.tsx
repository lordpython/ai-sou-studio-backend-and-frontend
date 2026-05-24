import { useEffect, useMemo, useRef, useState } from 'react';
import { createActor, setup } from 'xstate';
import {
  createSSEConnectionLogic,
  type EventSourceLike,
  type EventSourceFactory,
} from '@studio/shared/src/machines/actors/sseConnectionActor';
import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';

interface LogEntry { ts: string; kind: 'send' | 'event' | 'success' | 'fail'; text: string }
const nowStamp = () => new Date().toISOString().slice(11, 23);

interface ControllableSource extends EventSourceLike {
  emitOpen(): void;
  emitMessage(payload: unknown): void;
  emitError(): void;
  closed: boolean;
}

export function SsePanel() {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [autoEvents, setAutoEvents] = useState(true);
  const sourceRef = useRef<ControllableSource | null>(null);
  const actorRef = useRef<ReturnType<typeof createActor> | null>(null);

  const append = (entry: LogEntry) => setLog((l) => [entry, ...l].slice(0, 100));

  const buildHarness = useMemo(() => {
    return () => {
      const factory: EventSourceFactory = () => {
        const fake: ControllableSource = {
          closed: false,
          close() { this.closed = true; append({ ts: nowStamp(), kind: 'send', text: 'EventSource.close()' }); },
          emitOpen() { this.onopen?.call(this, new Event('open')); },
          emitMessage(payload: unknown) {
            const ev = { data: typeof payload === 'string' ? payload : JSON.stringify(payload) } as MessageEvent;
            this.onmessage?.call(this, ev);
          },
          emitError() { this.onerror?.call(this, new Event('error')); },
        };
        sourceRef.current = fake;
        return fake;
      };

      const sseLogic = createSSEConnectionLogic();

      const harness = setup({
        types: {
          events: {} as
            | { type: 'CONNECTED' }
            | { type: 'EVENT_RECEIVED'; event: ProductionEvent }
            | { type: 'COMPLETE'; success: boolean; error?: string }
            | { type: 'CONNECTION_ERROR'; error: string },
        },
        actors: { sse: sseLogic },
      }).createMachine({
        id: 'sseHarness',
        invoke: { id: 'sse', src: 'sse', input: { url: '/api/production/events/demo', createEventSource: factory } },
        on: {
          CONNECTED: { actions: () => append({ ts: nowStamp(), kind: 'success', text: 'CONNECTED' }) },
          EVENT_RECEIVED: {
            actions: ({ event }) =>
              append({ ts: nowStamp(), kind: 'event', text: `EVENT_RECEIVED ${event.event.stage} — ${event.event.message}` }),
          },
          COMPLETE: {
            actions: ({ event }) =>
              append({ ts: nowStamp(), kind: event.success ? 'success' : 'fail', text: `COMPLETE success=${event.success}${event.error ? ` error=${event.error}` : ''}` }),
          },
          CONNECTION_ERROR: {
            actions: ({ event }) => append({ ts: nowStamp(), kind: 'fail', text: `CONNECTION_ERROR ${event.error}` }),
          },
        },
      });

      return createActor(harness);
    };
  }, []);

  const start = () => {
    if (running) return;
    const a = buildHarness().start();
    actorRef.current = a;
    setRunning(true);
    append({ ts: nowStamp(), kind: 'send', text: 'invoke sseConnectionActor' });
    setTimeout(() => sourceRef.current?.emitOpen(), 0);
  };

  const stop = () => {
    actorRef.current?.stop();
    actorRef.current = null;
    sourceRef.current = null;
    setRunning(false);
    append({ ts: nowStamp(), kind: 'send', text: 'actor stopped' });
  };

  const emitProgress = (stage: string) =>
    sourceRef.current?.emitMessage({ stage, message: `Working on ${stage}`, isComplete: false } satisfies ProductionEvent);
  const emitComplete = (success: boolean) =>
    sourceRef.current?.emitMessage({
      stage: 'complete', message: success ? 'Done' : 'Failed', isComplete: true, success,
      error: success ? undefined : 'Pipeline error',
    } satisfies ProductionEvent);
  const emitError = () => sourceRef.current?.emitError();
  const emitMalformed = () => sourceRef.current?.emitMessage('not-json{{');

  useEffect(() => {
    if (!running || !autoEvents) return;
    const stages = ['planning', 'narrating', 'validating', 'generating-images'];
    let i = 0;
    const id = setInterval(() => {
      if (!sourceRef.current || sourceRef.current.closed) { clearInterval(id); return; }
      emitProgress(stages[i % stages.length]); i++;
    }, 1500);
    return () => clearInterval(id);
  }, [running, autoEvents]);

  useEffect(() => {
    return () => {
      actorRef.current?.stop();
    };
  }, []);

  return (
    <>
      <h2>SSE Connection Actor</h2>
      <p className="lede">
        Phase 3.2 — `createSSEConnectionLogic` owns one EventSource. The factory is injected, so the
        UI uses an in-memory fake — click the buttons to drive what the "server" emits.
      </p>

      <div className="grid">
        <section className="card">
          <h3>Connection</h3>
          <div className="row">
            <button className="primary" onClick={start} disabled={running}>Connect</button>
            <button onClick={stop} disabled={!running}>Disconnect</button>
            <label className="row" style={{ gap: 4 }}>
              <input type="checkbox" checked={autoEvents} onChange={(e) => setAutoEvents(e.target.checked)} />
              auto-emit progress every 1.5s
            </label>
          </div>
          <hr />
          <h3>Manual emissions</h3>
          <div className="row">
            <button onClick={() => emitProgress('planning')} disabled={!running}>emit planning</button>
            <button onClick={() => emitProgress('encoding')} disabled={!running}>emit encoding</button>
            <button onClick={() => emitComplete(true)} disabled={!running}>emit COMPLETE success</button>
            <button onClick={() => emitComplete(false)} disabled={!running}>emit COMPLETE failure</button>
            <button onClick={emitMalformed} disabled={!running}>emit malformed</button>
            <button onClick={emitError} disabled={!running}>trigger transport error</button>
          </div>
          <hr />
          <dl className="kv">
            <dt>actor running</dt><dd>{running ? 'yes' : 'no'}</dd>
            <dt>EventSource closed</dt><dd>{sourceRef.current?.closed ? 'yes' : sourceRef.current ? 'no' : '—'}</dd>
          </dl>
        </section>

        <section className="card">
          <h3>Event log</h3>
          <div className="log">
            {log.length === 0 && <div className="log-entry"><span className="ts">—</span> Click Connect to start.</div>}
            {log.map((e, i) => (
              <div key={i} className={`log-entry ${e.kind}`}>
                <span className="ts">{e.ts}</span>
                <span>{e.text}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
