import { useEffect, useRef, useState } from 'react';
import {
  startProductionPipelineActor,
  syncProgressToMachine,
  imperativeStageFromActor,
  type ProductionPipelineActor,
} from '@studio/client/src/machines/actors/productionPipelineAdapter';
import type { ProductionProgress } from '@studio/shared/src/services/ai/production/types';

type LogEntry = { ts: string; kind: 'send' | 'event' | 'success' | 'fail'; text: string };
const nowStamp = () => new Date().toISOString().slice(11, 23);

const SCRIPT_HAPPY = [
  { stage: 'content_starting', delay: 300 },
  { stage: 'content_processing', delay: 600 },
  { stage: 'content_complete', delay: 600 },
  { stage: 'media_starting', delay: 300 },
  { stage: 'media_processing', delay: 600 },
  { stage: 'media_complete', delay: 600 },
  { stage: 'export_starting', delay: 300 },
  { stage: 'export_complete', delay: 500 },
];

const SCRIPT_QUALITY_LOOP = [
  { stage: 'content_starting', delay: 300 },
  { stage: 'content_processing', delay: 400 },
  // After content_starting we drive the quality loop manually below.
];

export function ProductionPanel() {
  const [stage, setStage] = useState<string>('idle');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const actorRef = useRef<ProductionPipelineActor | null>(null);

  const append = (e: LogEntry) => setLog((l) => [e, ...l].slice(0, 100));

  const stop = () => {
    actorRef.current?.stop();
    actorRef.current = null;
    setRunning(false);
    setStage('idle');
  };

  useEffect(() => {
    return () => {
      actorRef.current?.stop();
    };
  }, []);

  const startActor = (requiresImport = false) => {
    stop();
    const a = startProductionPipelineActor({ userRequest: 'A short demo video', requiresImport });
    a.subscribe(() => setStage(imperativeStageFromActor(a)));
    actorRef.current = a;
    setRunning(true);
    append({ ts: nowStamp(), kind: 'send', text: `START${requiresImport ? ' (with import)' : ''}` });
    return a;
  };

  const runHappy = async () => {
    const a = startActor(false);
    for (const step of SCRIPT_HAPPY) {
      await new Promise((r) => setTimeout(r, step.delay));
      const events = syncProgressToMachine(a, { stage: step.stage, message: '', isComplete: false });
      append({ ts: nowStamp(), kind: 'event', text: `${step.stage} → [${events.join(', ') || 'no-op'}]` });
    }
    append({ ts: nowStamp(), kind: 'success', text: `final = ${imperativeStageFromActor(a)}` });
  };

  const runQualityLoop = async () => {
    const a = startActor(false);
    for (const step of SCRIPT_QUALITY_LOOP) {
      await new Promise((r) => setTimeout(r, step.delay));
      syncProgressToMachine(a, { stage: step.stage, message: '', isComplete: false });
      append({ ts: nowStamp(), kind: 'event', text: step.stage });
    }
    // Drive the quality loop directly so we can show the iteration cycle.
    await new Promise((r) => setTimeout(r, 400));
    a.send({ type: 'CONTENT_PLAN_CREATED', contentPlan: {} as never });
    a.send({ type: 'NARRATION_COMPLETE', segments: [] });
    a.send({ type: 'QUALITY_SCORED', score: 50, suggestions: [] });
    append({ ts: nowStamp(), kind: 'event', text: 'QUALITY_SCORED 50 → failed' });
    await new Promise((r) => setTimeout(r, 400));
    a.send({ type: 'QUALITY_FAILED', score: 50, suggestions: ['shorten'] });
    append({ ts: nowStamp(), kind: 'event', text: 'QUALITY_FAILED → adjusting' });
    await new Promise((r) => setTimeout(r, 400));
    a.send({ type: 'TIMING_ADJUSTED', adjustedPlan: {} as never });
    append({ ts: nowStamp(), kind: 'event', text: 'TIMING_ADJUSTED → narrating' });
    await new Promise((r) => setTimeout(r, 400));
    a.send({ type: 'QUALITY_SCORED', score: 92, suggestions: [] });
    a.send({ type: 'QUALITY_PASSED', score: 92 });
    append({ ts: nowStamp(), kind: 'success', text: 'QUALITY_PASSED → contentStage.completed' });
    // Continue with media and export.
    await new Promise((r) => setTimeout(r, 400));
    syncProgressToMachine(a, { stage: 'media_complete', message: '', isComplete: false });
    await new Promise((r) => setTimeout(r, 400));
    syncProgressToMachine(a, { stage: 'export_complete', message: '', isComplete: false });
    append({ ts: nowStamp(), kind: 'success', text: `final = ${imperativeStageFromActor(a)}` });
  };

  const cancel = () => {
    actorRef.current?.send({ type: 'CANCEL' });
    append({ ts: nowStamp(), kind: 'fail', text: 'CANCEL' });
  };

  const sendFakeProgress = (p: Partial<ProductionProgress>) => {
    if (!actorRef.current) return;
    const events = syncProgressToMachine(actorRef.current, { stage: 'content_processing', message: '', isComplete: false, ...p } as ProductionProgress);
    append({ ts: nowStamp(), kind: 'event', text: `${p.stage} → [${events.join(', ') || 'no-op'}]` });
  };

  return (
    <>
      <h2>Production Pipeline — Stage 6a (shadow)</h2>
      <p className="lede">
        Phase 5 step 6 — `productionPipelineMachine` mirrors the supervisor agent's stage
        progression. The live LLM-driven supervisor is unchanged; this panel drives the actor with
        scripted `onProgress` callbacks via the adapter.
      </p>

      <div className="grid">
        <section className="card">
          <h3>State</h3>
          <div className="state-pill">{stage}</div>
          <hr />
          <h3>Scripted runs</h3>
          <div className="row">
            <button className="primary" onClick={runHappy} disabled={running}>happy path</button>
            <button className="primary" onClick={runQualityLoop} disabled={running}>quality loop</button>
            <button onClick={cancel} disabled={!running}>CANCEL</button>
            <button onClick={stop}>reset</button>
          </div>
          <hr />
          <h3>Manual progress</h3>
          <div className="row">
            <button onClick={() => sendFakeProgress({ stage: 'content_starting' })}>content_starting</button>
            <button onClick={() => sendFakeProgress({ stage: 'content_complete' })}>content_complete</button>
            <button onClick={() => sendFakeProgress({ stage: 'media_complete' })}>media_complete</button>
            <button onClick={() => sendFakeProgress({ stage: 'media_failed', error: 'visuals API down' })}>media_failed</button>
            <button onClick={() => sendFakeProgress({ stage: 'export_complete' })}>export_complete</button>
          </div>
        </section>

        <section className="card">
          <h3>Event log</h3>
          <div className="log">
            {log.length === 0 && <div className="log-entry"><span className="ts">—</span> Click a scripted run to begin.</div>}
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
