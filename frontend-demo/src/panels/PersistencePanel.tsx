import { useEffect, useMemo, useState } from 'react';
import { createActor, setup } from 'xstate';
import {
  createPersistenceLogic,
  DEFAULT_PERSISTENCE_DEBOUNCE_MS,
} from '@studio/shared/src/machines/actors/persistenceActor';
import type { ProductionState } from '@studio/shared/src/services/ai/production/types';

interface LogEntry { ts: string; kind: 'send' | 'success' | 'fail' | 'event'; text: string }
const nowStamp = () => new Date().toISOString().slice(11, 23);

export function PersistencePanel() {
  const [debounceMs, setDebounceMs] = useState(DEFAULT_PERSISTENCE_DEBOUNCE_MS);
  const [shouldFail, setShouldFail] = useState(false);
  const [sessionId, setSessionId] = useState('demo_session');
  const [counter, setCounter] = useState(0);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [pendingSince, setPendingSince] = useState<number | null>(null);

  const append = (entry: LogEntry) => setLog((l) => [entry, ...l].slice(0, 100));

  const { actor, harnessRef } = useMemo(() => {
    const save = async (sid: string, state: ProductionState) => {
      await new Promise((r) => setTimeout(r, 50));
      if (shouldFail) throw new Error(`Save failed for ${sid}`);
      const cnt = (state as unknown as { counter: number }).counter;
      append({ ts: nowStamp(), kind: 'success', text: `save(${sid}) committed counter=${cnt}` });
    };

    const persistenceLogic = createPersistenceLogic({ save, debounceMs });

    const harness = setup({
      types: {
        events: {} as
          | { type: 'PERSISTENCE_SUCCESS'; sessionId: string }
          | { type: 'PERSISTENCE_FAILED'; sessionId: string; error: string },
      },
      actors: { persistence: persistenceLogic },
    }).createMachine({
      id: 'persistenceHarness',
      invoke: { id: 'persistence', src: 'persistence', input: { save, debounceMs } },
      on: {
        PERSISTENCE_SUCCESS: {
          actions: ({ event }) => append({ ts: nowStamp(), kind: 'event', text: `PERSISTENCE_SUCCESS ${event.sessionId}` }),
        },
        PERSISTENCE_FAILED: {
          actions: ({ event }) =>
            append({ ts: nowStamp(), kind: 'fail', text: `PERSISTENCE_FAILED ${event.sessionId} — ${event.error}` }),
        },
      },
    });

    const a = createActor(harness).start();
    const ref = a.getSnapshot().children.persistence as { send: (e: unknown) => void } | undefined;
    return { actor: a, harnessRef: ref };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounceMs, shouldFail]);

  useEffect(() => {
    return () => {
      actor.stop();
    };
  }, [actor]);

  const sendUpdate = () => {
    const next = counter + 1;
    setCounter(next);
    setPendingSince(Date.now());
    append({ ts: nowStamp(), kind: 'send', text: `STATE_UPDATED ${sessionId} counter=${next}` });
    harnessRef?.send({ type: 'STATE_UPDATED', sessionId, state: { counter: next } as unknown as ProductionState });
  };

  const sendFlush = () => {
    append({ ts: nowStamp(), kind: 'send', text: `FLUSH ${sessionId}` });
    harnessRef?.send({ type: 'FLUSH', sessionId });
  };

  const sendFlushAll = () => {
    append({ ts: nowStamp(), kind: 'send', text: `FLUSH (all)` });
    harnessRef?.send({ type: 'FLUSH' });
  };

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 50);
    return () => clearInterval(id);
  }, []);
  const elapsed = pendingSince ? Math.min(debounceMs, Date.now() - pendingSince) : 0;
  const pct = pendingSince ? (elapsed / debounceMs) * 100 : 0;
  if (pendingSince && elapsed >= debounceMs) {
    queueMicrotask(() => setPendingSince(null));
  }
  void tick;

  return (
    <>
      <h2>Persistence Actor</h2>
      <p className="lede">
        Phase 3.3 — debounced writes via `createPersistenceLogic`. Click <strong>STATE_UPDATED</strong> rapidly:
        the actor coalesces them into a single save after the debounce window.
      </p>

      <div className="grid">
        <section className="card">
          <h3>Configure</h3>
          <div className="row">
            <label>
              debounce (ms)
              <input type="number" value={debounceMs} min={50} step={50}
                onChange={(e) => setDebounceMs(Math.max(50, Number(e.target.value) || 100))} />
            </label>
            <label>
              session id
              <input type="text" value={sessionId} onChange={(e) => setSessionId(e.target.value)} />
            </label>
            <label>
              save behavior
              <button onClick={() => setShouldFail((s) => !s)}>{shouldFail ? 'rejecting' : 'resolving'}</button>
            </label>
          </div>
          <hr />
          <h3>Actions</h3>
          <div className="row">
            <button className="primary" onClick={sendUpdate}>STATE_UPDATED (counter++)</button>
            <button onClick={sendFlush}>FLUSH session</button>
            <button onClick={sendFlushAll}>FLUSH all</button>
            <button onClick={() => setLog([])}>Clear log</button>
          </div>
          <hr />
          <h3>Debounce window</h3>
          <div className="bar"><div style={{ width: `${pct}%` }} /></div>
          <p style={{ fontSize: 12, color: 'var(--muted)', margin: '6px 0 0' }}>
            {pendingSince ? `${elapsed}ms / ${debounceMs}ms — write fires when full` : 'idle — no pending write'}
          </p>
          <hr />
          <dl className="kv">
            <dt>counter</dt><dd>{counter}</dd>
            <dt>pending since</dt><dd>{pendingSince ?? '—'}</dd>
          </dl>
        </section>

        <section className="card">
          <h3>Event log</h3>
          <div className="log">
            {log.length === 0 && <div className="log-entry"><span className="ts">—</span> Send STATE_UPDATED to start.</div>}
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
