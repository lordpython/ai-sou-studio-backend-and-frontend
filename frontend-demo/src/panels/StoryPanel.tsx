import { useState } from 'react';
import { useMachine } from '@xstate/react';
import { storyPipelineMachine } from '@studio/client/src/machines/storyPipelineMachine';
import {
  runStoryPipeline,
  type StoryServices,
  type StoryRepositoryReader,
} from '@studio/client/src/services/ai/production/storyOrchestrator';
import type { StoryToolResult } from '@studio/shared/src/services/ai/production/storyService';
import type { StoryModeState } from '@studio/shared/src/services/ai/production/types';

type LogEntry = { ts: string; kind: 'send' | 'event' | 'success' | 'fail'; text: string };

const nowStamp = () => new Date().toISOString().slice(11, 23);

// In-browser fakes: the real services pull in LangChain / the LLM SDK and
// can't run inside a dev panel. Each fake resolves after a short delay so the
// machine can be seen stepping through breakdown → screenplay → … → complete.
function buildFakeServices(): StoryServices {
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return {
    invokeGenerateBreakdown: async (topic, sessionId): Promise<StoryToolResult> => {
      await wait(400);
      return {
        success: true,
        sessionId: sessionId ?? `story_${Date.now()}`,
        breakdown: `Three-act outline for "${topic}"`,
        genre: 'Drama',
      };
    },
    invokeCreateScreenplay: async (sessionId): Promise<StoryToolResult> => {
      await wait(400);
      return { success: true, sessionId, sceneCount: 3 };
    },
    invokeGenerateCharacters: async (sessionId): Promise<StoryToolResult> => {
      await wait(400);
      return { success: true, sessionId, characterCount: 2 };
    },
    invokeGenerateShotlist: async (sessionId): Promise<StoryToolResult> => {
      await wait(400);
      return { success: true, sessionId, shotCount: 6 };
    },
  };
}

function buildFakeRepository(): StoryRepositoryReader {
  const fake = {
    id: 'demo',
    topic: '',
    breakdown: 'Three-act outline.',
    screenplay: [
      { id: 'scene_0', sceneNumber: 1, heading: 'INT. CAFE — DAY', action: 'A figure waits at the window.', dialogue: [], charactersPresent: [] },
      { id: 'scene_1', sceneNumber: 2, heading: 'EXT. STREET — NIGHT', action: 'Footsteps echo.', dialogue: [], charactersPresent: [] },
      { id: 'scene_2', sceneNumber: 3, heading: 'INT. APARTMENT — DAWN', action: 'A confrontation.', dialogue: [], charactersPresent: [] },
    ],
    characters: [
      { name: 'Hero', role: 'protagonist', visualDescription: 'Worn coat' },
      { name: 'Antagonist', role: 'antagonist', visualDescription: 'Sharp suit' },
    ],
    shotlist: [{ shotId: 'sh_1' }, { shotId: 'sh_2' }, { shotId: 'sh_3' }],
    currentStep: 'shotlist',
    updatedAt: Date.now(),
  } as unknown as StoryModeState;
  return { getState: () => fake };
}

export function StoryPanel() {
  const [snapshot, send] = useMachine(storyPipelineMachine, {});
  const [topic, setTopic] = useState('A spy hides a secret in Paris');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [breakdownFails, setBreakdownFails] = useState(false);
  const [shotlistFails, setShotlistFails] = useState(false);

  const append = (e: LogEntry) => setLog((l) => [e, ...l].slice(0, 100));

  const runOrchestrator = async () => {
    if (running) return;
    setRunning(true);
    send({ type: 'CANCEL' });
    setLog([]);

    const baseServices = buildFakeServices();
    const services: StoryServices = {
      ...baseServices,
      invokeGenerateBreakdown: breakdownFails
        ? async (): Promise<StoryToolResult> => ({ success: false, error: 'Simulated breakdown failure' })
        : baseServices.invokeGenerateBreakdown,
      invokeGenerateShotlist: shotlistFails
        ? async (): Promise<StoryToolResult> => ({ success: false, error: 'Simulated shotlist failure' })
        : baseServices.invokeGenerateShotlist,
    };

    append({ ts: nowStamp(), kind: 'send', text: `runStoryPipeline({ topic: "${topic}" })` });

    try {
      const result = await runStoryPipeline(
        { topic },
        {
          services,
          repository: buildFakeRepository(),
          onActorEvent: (event) => {
            // Mirror the orchestrator's events onto this panel's visible
            // actor so the user sees the state pill advance in real time.
            send(event as never);
            append({ ts: nowStamp(), kind: 'event', text: `actor.send ${event.type}` });
          },
        },
      );
      append({
        ts: nowStamp(),
        kind: result.snapshot.value === 'complete' ? 'success' : 'fail',
        text: `final state = ${String(result.snapshot.value)}`,
      });
    } catch (e) {
      append({ ts: nowStamp(), kind: 'fail', text: `threw: ${String(e)}` });
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <h2>Story Pipeline Machine</h2>
      <p className="lede">
        Phase 5 step 1 — `runStoryPipeline` orchestrator. The fake services simulate the four
        `storyService` tools so this panel runs without a server. Toggle a step to fail and watch
        the machine route to `error`.
      </p>

      <div className="grid">
        <section className="card">
          <h3>Run</h3>
          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <label>
              topic
              <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} />
            </label>
            <label className="row" style={{ gap: 4 }}>
              <input type="checkbox" checked={breakdownFails} onChange={(e) => setBreakdownFails(e.target.checked)} />
              breakdown fails
            </label>
            <label className="row" style={{ gap: 4 }}>
              <input type="checkbox" checked={shotlistFails} onChange={(e) => setShotlistFails(e.target.checked)} />
              shotlist fails
            </label>
            <button className="primary" onClick={runOrchestrator} disabled={running}>
              {running ? 'running…' : 'run pipeline'}
            </button>
          </div>
          <hr />
          <h3>State</h3>
          <div className="state-pill">{String(snapshot.value)}</div>
          <hr />
          <h3>Manual events</h3>
          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
            <button onClick={() => send({ type: 'START', topic, sessionId: 'manual_demo' })}>START</button>
            <button onClick={() => send({ type: 'BREAKDOWN_COMPLETE', breakdown: 'manual breakdown', sessionId: 'manual_demo' })}>BREAKDOWN_COMPLETE</button>
            <button onClick={() => send({ type: 'SCREENPLAY_COMPLETE', scenes: [] })}>SCREENPLAY_COMPLETE</button>
            <button onClick={() => send({ type: 'CHARACTERS_COMPLETE', characters: [] })}>CHARACTERS_COMPLETE</button>
            <button onClick={() => send({ type: 'SHOTLIST_COMPLETE', shotlist: [] })}>SHOTLIST_COMPLETE</button>
            <button onClick={() => send({ type: 'STEP_FAILED', step: 'shotlist', error: 'manual' })}>STEP_FAILED</button>
            <button onClick={() => send({ type: 'CANCEL' })}>CANCEL</button>
          </div>
        </section>

        <section className="card">
          <h3>Context</h3>
          <pre>{JSON.stringify(snapshot.context, null, 2)}</pre>
          <hr />
          <h3>Orchestrator log</h3>
          <div className="log">
            {log.length === 0 && (
              <div className="log-entry">
                <span className="ts">—</span> Click "run pipeline" to drive the orchestrator.
              </div>
            )}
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
