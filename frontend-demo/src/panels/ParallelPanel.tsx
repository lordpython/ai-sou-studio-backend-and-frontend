import { useEffect, useRef, useState } from 'react';
import { createActor } from 'xstate';
import { parallelEngineMachine } from '@studio/client/src/machines/parallelEngineMachine';
import {
  startTaskActor,
  syncTaskToMachine,
  taskStateFromActor,
  type ParallelTaskActor,
} from '@studio/client/src/machines/actors/parallelExecutionAdapter';

type LogEntry = { ts: string; kind: 'send' | 'event' | 'success' | 'fail'; text: string };
const nowStamp = () => new Date().toISOString().slice(11, 23);

const TASK_TYPES = ['research', 'script', 'visual', 'audio', 'assembly'] as const;

interface TaskRow {
  id: string;
  taskType: (typeof TASK_TYPES)[number];
  actor: ParallelTaskActor;
  state: string;
  attempts: number;
  maxAttempts: number;
}

export function ParallelPanel() {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const engineRef = useRef<ReturnType<typeof createActor<typeof parallelEngineMachine>> | null>(null);
  const [engineState, setEngineState] = useState<string>('idle');
  const [counters, setCounters] = useState({ total: 0, queued: 0, inProgress: 0, completed: 0, failed: 0 });

  const append = (e: LogEntry) => setLog((l) => [e, ...l].slice(0, 100));

  if (engineRef.current === null) {
    const a = createActor(parallelEngineMachine).start();
    a.subscribe((snap) => {
      setEngineState(String(snap.value));
      setCounters({
        total: snap.context.totalTasks,
        queued: snap.context.queuedTasks,
        inProgress: snap.context.inProgressTasks,
        completed: snap.context.completedTasks,
        failed: snap.context.failedTasks,
      });
    });
    engineRef.current = a;
  }

  useEffect(() => {
    return () => {
      tasks.forEach((t) => t.actor.stop());
      engineRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = (id: string) =>
    setTasks((curr) =>
      curr.map((t) =>
        t.id === id
          ? {
              ...t,
              state: taskStateFromActor(t.actor),
              attempts: t.actor.getSnapshot().context.attempts,
            }
          : t,
      ),
    );

  const submitBatch = (n: number) => {
    const next: TaskRow[] = [];
    for (let i = 0; i < n; i++) {
      const taskType = TASK_TYPES[Math.floor(Math.random() * TASK_TYPES.length)];
      const id = `task_${Date.now()}_${i}`;
      const actor = startTaskActor(id, taskType, 3);
      actor.subscribe(() => refresh(id));
      next.push({ id, taskType, actor, state: 'queued', attempts: 0, maxAttempts: 3 });
    }
    setTasks((curr) => [...curr, ...next]);
    engineRef.current?.send({ type: 'SUBMIT_TASKS', count: n });
    append({ ts: nowStamp(), kind: 'send', text: `SUBMIT_TASKS count=${n}` });
  };

  const driveTask = (task: TaskRow, action: string) => {
    const engine = engineRef.current!;
    switch (action) {
      case 'execute':
        syncTaskToMachine(task.actor, { kind: 'execute' });
        engine.send({ type: 'TASK_STARTED', taskId: task.id });
        break;
      case 'success':
        syncTaskToMachine(task.actor, { kind: 'success', result: { ok: true } });
        engine.send({ type: 'TASK_COMPLETED', taskId: task.id, result: { ok: true } });
        break;
      case 'fail':
        syncTaskToMachine(task.actor, { kind: 'failure', error: new Error('simulated') });
        engine.send({ type: 'TASK_FAILED', taskId: task.id, error: new Error('simulated') });
        break;
      case 'retry':
        syncTaskToMachine(task.actor, { kind: 'retry' });
        engine.send({ type: 'TASK_RETRIED', taskId: task.id });
        break;
      case 'cancel':
        syncTaskToMachine(task.actor, { kind: 'cancel' });
        break;
    }
    append({ ts: nowStamp(), kind: 'event', text: `${task.id}: ${action}` });
  };

  const allComplete = () => {
    engineRef.current?.send({ type: 'ALL_COMPLETE' });
    append({ ts: nowStamp(), kind: 'success', text: 'ALL_COMPLETE → engine idle' });
  };

  const cancelEngine = () => {
    engineRef.current?.send({ type: 'CANCEL' });
    tasks.forEach((t) => syncTaskToMachine(t.actor, { kind: 'cancel' }));
    append({ ts: nowStamp(), kind: 'fail', text: 'CANCEL → engine cancelled' });
  };

  return (
    <>
      <h2>Parallel Execution — Stage 5a (shadow)</h2>
      <p className="lede">
        Phase 5 step 5 — `parallelTaskMachine` per task plus a single
        `parallelEngineMachine` for the rollup. The engine waits for an explicit
        ALL_COMPLETE signal because failed tasks may still retry.
      </p>

      <div className="grid">
        <section className="card">
          <h3>Engine</h3>
          <div className="row" style={{ gap: 8 }}>
            <div className="state-pill">{engineState}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              total {counters.total} · queued {counters.queued} · in-progress {counters.inProgress} · completed {counters.completed} · failed {counters.failed}
            </div>
          </div>
          <hr />
          <h3>Submit batch</h3>
          <div className="row">
            <button className="primary" onClick={() => submitBatch(1)}>+ 1 task</button>
            <button className="primary" onClick={() => submitBatch(3)}>+ 3 tasks</button>
            <button onClick={allComplete}>ALL_COMPLETE</button>
            <button onClick={cancelEngine}>CANCEL engine</button>
          </div>
          <hr />
          <h3>Tasks</h3>
          {tasks.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>Submit a batch to spawn task actors.</p>}
          {tasks.map((t) => (
            <div key={t.id} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontFamily: 'monospace', fontSize: 11 }}>{t.taskType} · {t.id}</div>
                  <div className="state-pill" style={{ marginTop: 4 }}>{t.state}</div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>attempts {t.attempts}/{t.maxAttempts}</div>
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <button onClick={() => driveTask(t, 'execute')} disabled={t.state !== 'queued'}>execute</button>
                <button onClick={() => driveTask(t, 'success')} disabled={t.state !== 'in-progress'}>success</button>
                <button onClick={() => driveTask(t, 'fail')} disabled={t.state !== 'in-progress'}>fail</button>
                <button onClick={() => driveTask(t, 'retry')} disabled={t.actor.getSnapshot().value !== 'retrying'}>retry</button>
                <button onClick={() => driveTask(t, 'cancel')} disabled={['completed', 'failed', 'cancelled'].includes(t.state)}>cancel</button>
              </div>
            </div>
          ))}
        </section>

        <section className="card">
          <h3>Event log</h3>
          <div className="log">
            {log.length === 0 && <div className="log-entry"><span className="ts">—</span> Submit a batch to begin.</div>}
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
