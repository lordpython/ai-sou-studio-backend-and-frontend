import { useMachine } from '@xstate/react';
import { exportMachine } from '@studio/shared/src/machines/exportMachine';
import { exportStateToZustandShape } from '@studio/shared/src/machines/adapters';

export function ExportPanel() {
  const [snapshot, send] = useMachine(exportMachine, {});
  const zustandShape = exportStateToZustandShape(snapshot);

  const events: Array<{ label: string; event: Parameters<typeof send>[0] }> = [
    { label: 'CONFIGURE mp4/high', event: { type: 'CONFIGURE', format: 'mp4', quality: 'high' } },
    { label: 'CONFIGURE webm/draft', event: { type: 'CONFIGURE', format: 'webm', quality: 'draft' } },
    { label: 'START_EXPORT', event: { type: 'START_EXPORT', jobId: 'demo_job' } },
    { label: 'UPLOAD_PROGRESS 1/4', event: { type: 'UPLOAD_PROGRESS', framesUploaded: 1, totalFrames: 4 } },
    { label: 'UPLOAD_PROGRESS 4/4', event: { type: 'UPLOAD_PROGRESS', framesUploaded: 4, totalFrames: 4 } },
    { label: 'UPLOAD_COMPLETE', event: { type: 'UPLOAD_COMPLETE' } },
    { label: 'ENCODING_PROGRESS 50%', event: { type: 'ENCODING_PROGRESS', progress: 50 } },
    { label: 'ENCODING_COMPLETE', event: { type: 'ENCODING_COMPLETE', outputPath: '/tmp/demo.mp4' } },
    { label: 'EXPORT_COMPLETE', event: { type: 'EXPORT_COMPLETE', url: 'https://example.com/demo.mp4' } },
    { label: 'CANCEL', event: { type: 'CANCEL' } },
    { label: 'RESET', event: { type: 'RESET' } },
  ];

  return (
    <>
      <h2>Export Machine</h2>
      <p className="lede">
        Hierarchical state — `exporting` is a parent containing
        `initializing → uploading → queued → encoding → finalizing`.
      </p>

      <div className="grid">
        <section className="card">
          <h3>State</h3>
          <div className="state-pill">
            {typeof snapshot.value === 'string'
              ? snapshot.value
              : `${Object.keys(snapshot.value)[0]}.${Object.values(snapshot.value)[0]}`}
          </div>
          <hr />
          <h3>Send Event</h3>
          <div className="row">
            {events.map((e) => (
              <button key={e.label} onClick={() => send(e.event)}>{e.label}</button>
            ))}
          </div>
          <hr />
          <h3>Progress ({zustandShape.exportProgress}%)</h3>
          <div className="bar"><div style={{ width: `${zustandShape.exportProgress}%` }} /></div>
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
