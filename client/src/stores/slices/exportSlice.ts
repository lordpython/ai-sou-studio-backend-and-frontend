/**
 * Export Slice — Video export settings and progress.
 *
 * Phase 5 step 3: backed by `exportMachine`. The slice owns a private XState
 * actor and mirrors its snapshot into Zustand fields via the
 * `exportStateToZustandShape` adapter (Phase 3.1) plus a few direct context
 * reads for fields the adapter doesn't surface (aspectRatio, includeAudio,
 * exportedUrl). Any future consumer that reads `state.isExporting` is now
 * guaranteed to see a value structurally consistent with `exportProgress`
 * and `exportedUrl` — the manual-sync hazard from `refactoring-plan.md
 * §1.3 Coupling Hotspots` is gone.
 */

import type { StateCreator } from 'zustand';
import { type Actor, createActor } from 'xstate';

import type { ExportFormat, ExportQuality, AppStore } from '../appStore';
import { exportMachine } from '../../machines/exportMachine';
import { exportStateToZustandShape } from '../../machines/adapters';

export type ExportAspectRatio = '16:9' | '9:16' | '1:1';

export interface ExportSlice {
    exportFormat: ExportFormat;
    exportQuality: ExportQuality;
    exportAspectRatio: ExportAspectRatio;
    includeAudio: boolean;
    isExporting: boolean;
    exportProgress: number;
    exportedUrl: string | null;

    setExportFormat: (format: ExportFormat) => void;
    setExportQuality: (quality: ExportQuality) => void;
    setExportAspectRatio: (ratio: ExportAspectRatio) => void;
    setIncludeAudio: (include: boolean) => void;
    startExport: (jobId?: string) => void;
    setExportProgress: (progress: number) => void;
    completeExport: (url: string) => void;
    cancelExport: () => void;

    /** Escape hatch for devtools and integration tests. */
    _getExportActor: () => Actor<typeof exportMachine>;
}

export const createExportSlice: StateCreator<AppStore, [], [], ExportSlice> = (set) => {
    const actor = createActor(exportMachine).start();

    const sync = () => {
        const snapshot = actor.getSnapshot();
        const shape = exportStateToZustandShape(snapshot);
        set({
            exportFormat: shape.exportFormat,
            exportQuality: shape.exportQuality,
            exportAspectRatio: snapshot.context.aspectRatio,
            includeAudio: snapshot.context.includeAudio,
            isExporting: shape.isExporting,
            exportProgress: shape.exportProgress,
            exportedUrl: snapshot.context.exportedUrl,
        } as Partial<ExportSlice>);
    };

    actor.subscribe(sync);

    const initialSnapshot = actor.getSnapshot();
    const initialShape = exportStateToZustandShape(initialSnapshot);

    return {
        exportFormat: initialShape.exportFormat,
        exportQuality: initialShape.exportQuality,
        exportAspectRatio: initialSnapshot.context.aspectRatio,
        includeAudio: initialSnapshot.context.includeAudio,
        isExporting: initialShape.isExporting,
        exportProgress: initialShape.exportProgress,
        exportedUrl: initialSnapshot.context.exportedUrl,

        setExportFormat: (format) => actor.send({ type: 'CONFIGURE', format }),
        setExportQuality: (quality) => actor.send({ type: 'CONFIGURE', quality }),
        setExportAspectRatio: (aspectRatio) => actor.send({ type: 'CONFIGURE', aspectRatio }),
        setIncludeAudio: (includeAudio) => actor.send({ type: 'CONFIGURE', includeAudio }),

        startExport: (jobId) => actor.send({ type: 'START_EXPORT', jobId: jobId ?? `export_${Date.now()}` }),

        // The machine requires `initializing → queued → encoding` before
        // ENCODING_PROGRESS is accepted. The legacy slice exposed a single
        // "set progress" call; preserve that ergonomics by fast-forwarding
        // through the upload phase if we're still there.
        setExportProgress: (progress) => {
            const value = actor.getSnapshot().value;
            if (typeof value === 'object' && 'exporting' in value) {
                const sub = value.exporting;
                if (sub === 'initializing' || sub === 'uploading') {
                    actor.send({ type: 'QUEUED' });
                }
            }
            actor.send({ type: 'ENCODING_PROGRESS', progress });
        },

        completeExport: (url) => {
            // Walk to `finalizing` if we aren't there yet — EXPORT_COMPLETE
            // is only accepted from `finalizing`. The machine's substate
            // transitions (queued → encoding → finalizing → complete) require
            // ENCODING_PROGRESS to enter `encoding` before ENCODING_COMPLETE
            // is accepted, so we synthesise the missing intermediate events.
            const valueOf = () => actor.getSnapshot().value;
            const subOf = () => {
                const v = valueOf();
                return typeof v === 'object' && 'exporting' in v ? v.exporting : null;
            };

            if (subOf() === 'initializing' || subOf() === 'uploading') {
                actor.send({ type: 'QUEUED' });
            }
            if (subOf() === 'queued') {
                actor.send({ type: 'ENCODING_PROGRESS', progress: 100 });
            }
            if (subOf() === 'encoding') {
                actor.send({ type: 'ENCODING_COMPLETE', outputPath: url });
            }
            actor.send({ type: 'EXPORT_COMPLETE', url });
        },

        cancelExport: () => actor.send({ type: 'CANCEL' }),

        _getExportActor: () => actor,
    };
};
