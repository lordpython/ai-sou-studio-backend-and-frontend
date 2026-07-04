import { useMachine } from '@xstate/react';
import { generationMachine } from '@studio/client/src/machines/generationMachine';
import { generationStateToZustandShape } from '@studio/client/src/machines/adapters';

export function GenerationPanel() {
  const [snapshot, send] = useMachine(generationMachine, {});
  const zustandShape = generationStateToZustandShape(snapshot);

  const events: Array<{ label: string; event: Parameters<typeof send>[0] }> = [
    { label: 'START_TRANSCRIPTION', event: { type: 'START_TRANSCRIPTION' } },
    { label: 'TRANSCRIPTION_COMPLETE', event: { type: 'TRANSCRIPTION_COMPLETE' } },
    { label: 'PLANNING_COMPLETE', event: { type: 'PLANNING_COMPLETE' } },
    { label: 'IMAGE_PROGRESS (scene 1)', event: { type: 'IMAGE_PROGRESS', currentScene: 1 } },
    { label: 'IMAGE_PROGRESS (scene 3)', event: { type: 'IMAGE_PROGRESS', currentScene: 3 } },
    { label: 'IMAGE_GENERATION_COMPLETE', event: { type: 'IMAGE_GENERATION_COMPLETE' } },
    { label: 'MUSIC_GENERATION_COMPLETE', event: { type: 'MUSIC_GENERATION_COMPLETE' } },
    { label: 'ERROR', event: { type: 'ERROR', error: 'Simulated failure' } },
    { label: 'RESET', event: { type: 'RESET' } },
  ];

  return (
    <>
      <h2>Generation Machine</h2>
      <p className="lede">
        Replaces the old `GenerationSlice` boolean flags. The shape on the right is what the
        `generationStateToZustandShape` adapter produces for legacy Zustand consumers.
      </p>

      <div className="grid">
        <section className="card">
          <h3>State</h3>
          <div className="state-pill">{String(snapshot.value)}</div>
          <hr />
          <h3>Send Event</h3>
          <div className="row">
            {events.map((e) => (
              <button key={e.label} onClick={() => send(e.event)}>{e.label}</button>
            ))}
          </div>
          <hr />
          <h3>Progress ({zustandShape.generationProgress}%)</h3>
          <div className="bar"><div style={{ width: `${zustandShape.generationProgress}%` }} /></div>
        </section>

        <section className="card">
          <h3>Context</h3>
          <pre>{JSON.stringify(snapshot.context, null, 2)}</pre>
          <hr />
          <h3>Zustand-shape Adapter Output</h3>
          <pre>{JSON.stringify(zustandShape, null, 2)}</pre>
        </section>
      </div>
    </>
  );
}
