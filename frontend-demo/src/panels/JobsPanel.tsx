import { useEffect, useState } from 'react';
import {
  startJobLifecycleActor,
  syncJobToMachine,
  jobStatusFromActor,
  type JobLifecycleActor,
} from '@studio/shared/src/machines/actors/jobLifecycleAdapter';

type LogEntry = { ts: string; kind: 'send' | 'event' | 'success' | 'fail'; text: string };
const nowStamp = () => new Date().toISOString().slice(11, 23);

interface JobView {
  id: number;
  sessionId: string;
  actor: JobLifecycleActor;
  state: string;
  context: ReturnType<JobLifecycleActor['getSnapshot']>['context'];
}

export function JobsPanel() {
  const [jobs, setJobs] = useState<JobView[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);

  const append = (e: LogEntry) => setLog((l) => [e, ...l].slice(0, 100));

  const refresh = (id: number) => {
    setJobs((curr) =>
      curr.map((j) =>
        j.id === id ? { ...j, state: jobStatusFromActor(j.actor), context: j.actor.getSnapshot().context } : j,
      ),
    );
  };

  const createJob = () => {
    const actor = startJobLifecycleActor(`sess_${Date.now()}`, { fps: 24 });
    const id = Math.floor(Math.random() * 1e6);
    const view: JobView = {
      id,
      sessionId: actor.getSnapshot().context.sessionId,
      actor,
      state: jobStatusFromActor(actor),
      context: actor.getSnapshot().context,
    };
    actor.subscribe(() => refresh(id));
    setJobs((curr) => [...curr, view]);
    append({ ts: nowStamp(), kind: 'send', text: `created job ${view.sessionId}` });
  };

  const driveJob = (job: JobView, action: string) => {
    switch (action) {
      case 'chunk':
        syncJobToMachine(job.actor, {
          kind: 'chunkReceived',
          checksum: { frameIndex: job.context.frameManifest.receivedFrames, checksum: 'cs', size: 100 },
        });
        break;
      case 'finalize':
        syncJobToMachine(job.actor, {
          kind: 'finalize',
          totalFrames: job.context.frameManifest.receivedFrames,
        });
        break;
      case 'worker':
        syncJobToMachine(job.actor, { kind: 'workerReady', workerId: 'w_1' });
        break;
      case 'progress50':
        syncJobToMachine(job.actor, { kind: 'progress', progress: 50, currentFrame: 1 });
        break;
      case 'complete':
        syncJobToMachine(job.actor, {
          kind: 'encodingComplete',
          outputPath: '/tmp/out.mp4',
          outputSize: 1024,
        });
        break;
      case 'fail':
        syncJobToMachine(job.actor, { kind: 'encodingFailed', error: 'simulated' });
        break;
      case 'retry':
        syncJobToMachine(job.actor, { kind: 'retry' });
        syncJobToMachine(job.actor, { kind: 'workerReady', workerId: 'w_retry' });
        break;
      case 'stall':
        syncJobToMachine(job.actor, { kind: 'stall' });
        break;
    }
    append({ ts: nowStamp(), kind: 'event', text: `${job.sessionId}: ${action}` });
  };

  useEffect(() => {
    return () => {
      jobs.forEach((j) => j.actor.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <h2>Job Queue Machine — Stage 4a (shadow)</h2>
      <p className="lede">
        Phase 5 step 4 — `jobLifecycleMachine` instances spawned per job via the adapter. Stage 4a
        runs the machine in shadow mode; the live `JobQueueManager` is unchanged. Each job below is
        an isolated actor — drive it through chunks → finalize → worker → progress → complete.
      </p>

      <div className="grid">
        <section className="card">
          <h3>Jobs</h3>
          <div className="row">
            <button className="primary" onClick={createJob}>+ create job</button>
            <button onClick={() => { jobs.forEach((j) => j.actor.stop()); setJobs([]); }}>clear</button>
          </div>
          <hr />
          {jobs.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>No jobs yet — click "create job" to spawn one.</p>}
          {jobs.map((j) => (
            <div key={j.id} style={{ marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontFamily: 'monospace', fontSize: 12 }}>{j.sessionId}</div>
                  <div className="state-pill" style={{ marginTop: 4 }}>{j.state}</div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  retries {j.context.retryCount}/{j.context.maxRetries} • frames {j.context.frameManifest.receivedFrames}/{j.context.frameManifest.totalFrames}
                </div>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button onClick={() => driveJob(j, 'chunk')} disabled={j.state !== 'uploading'}>+ chunk</button>
                <button onClick={() => driveJob(j, 'finalize')} disabled={j.state !== 'uploading'}>finalize</button>
                <button onClick={() => driveJob(j, 'worker')} disabled={j.state !== 'queued'}>worker ready</button>
                <button onClick={() => driveJob(j, 'progress50')} disabled={j.state !== 'encoding'}>progress 50%</button>
                <button onClick={() => driveJob(j, 'complete')} disabled={j.state !== 'encoding'}>complete</button>
                <button onClick={() => driveJob(j, 'fail')} disabled={j.state !== 'encoding'}>fail</button>
                <button onClick={() => driveJob(j, 'retry')} disabled={j.state !== 'failed'}>retry → worker</button>
                <button onClick={() => driveJob(j, 'stall')} disabled={j.state !== 'encoding'}>stall</button>
              </div>
            </div>
          ))}
        </section>

        <section className="card">
          <h3>Event log</h3>
          <div className="log">
            {log.length === 0 && <div className="log-entry"><span className="ts">—</span> Create a job to begin.</div>}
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
