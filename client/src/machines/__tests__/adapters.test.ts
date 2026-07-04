import { describe, expect, it, vi } from 'vitest';
import { createActor, setup } from 'xstate';

import {
    progressCallbackAdapter,
    sseEventToActorEvent,
    generationStateToZustandShape,
    exportStateToZustandShape,
} from '../adapters';
import { generationMachine } from '../generationMachine';
import { exportMachine } from '../exportMachine';
import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';
import type { ProductionProgress } from '@studio/shared/src/services/ai/production/types';

describe('progressCallbackAdapter', () => {
    it('forwards each progress update as a PROGRESS_UPDATE event', () => {
        const send = vi.fn();
        const onProgress = progressCallbackAdapter({ send });

        const progress: ProductionProgress = { stage: 'planning', message: 'hi', isComplete: false };
        onProgress(progress);

        expect(send).toHaveBeenCalledWith({ type: 'PROGRESS_UPDATE', progress });
    });
});

describe('sseEventToActorEvent', () => {
    const base: ProductionEvent = { stage: 'planning', message: 'hi', isComplete: false };

    it('returns EVENT_RECEIVED for a non-terminal event', () => {
        expect(sseEventToActorEvent(base)).toEqual({ type: 'EVENT_RECEIVED', event: base });
    });

    it('returns COMPLETE { success: true } when success is omitted', () => {
        expect(sseEventToActorEvent({ ...base, isComplete: true })).toEqual({
            type: 'COMPLETE',
            success: true,
            error: undefined,
        });
    });

    it('returns COMPLETE { success: false } with error when the run failed', () => {
        expect(sseEventToActorEvent({ ...base, isComplete: true, success: false, error: 'oops' })).toEqual({
            type: 'COMPLETE',
            success: false,
            error: 'oops',
        });
    });
});

describe('generationStateToZustandShape', () => {
    it('starts at idle with no booleans set', () => {
        const actor = createActor(generationMachine).start();
        const shape = generationStateToZustandShape(actor.getSnapshot());

        expect(shape).toEqual({
            generationStage: 'idle',
            isGeneratingImages: false,
            isGeneratingMusic: false,
            isTranscribing: false,
            isPlanning: false,
            generationProgress: 0,
            generationError: null,
        });
        actor.stop();
    });

    it('flips isGeneratingImages on while in the generatingImages state', () => {
        const actor = createActor(generationMachine).start();
        // Drive the machine: idle -> transcribing -> planning -> generatingImages.
        actor.send({ type: 'START_TRANSCRIPTION' });
        actor.send({ type: 'TRANSCRIPTION_COMPLETE' });
        actor.send({ type: 'PLANNING_COMPLETE' });

        const shape = generationStateToZustandShape(actor.getSnapshot());
        expect(shape.generationStage).toBe('generating-images');
        expect(shape.isGeneratingImages).toBe(true);
        expect(shape.isGeneratingMusic).toBe(false);
        actor.stop();
    });
});

describe('exportStateToZustandShape', () => {
    it('reports isExporting=false at idle and uses default format/quality', () => {
        const actor = createActor(exportMachine).start();
        const shape = exportStateToZustandShape(actor.getSnapshot());
        expect(shape.isExporting).toBe(false);
        expect(shape.exportFormat).toBe('mp4');
        expect(shape.exportQuality).toBe('standard');
        actor.stop();
    });

    it('isExporting=true once the exporting parent state is entered', () => {
        const harness = setup({}).createMachine({
            id: 'wrap',
            initial: 'wait',
            states: { wait: {} },
        });
        // Just exercise the helper directly with a mocked snapshot.
        const fakeSnapshot = {
            value: { exporting: 'uploading' },
            context: {
                progress: 42,
                error: null,
                format: 'mp4',
                quality: 'high',
            },
        } as unknown as Parameters<typeof exportStateToZustandShape>[0];

        const shape = exportStateToZustandShape(fakeSnapshot);
        expect(shape).toEqual({
            isExporting: true,
            exportProgress: 42,
            exportError: null,
            exportFormat: 'mp4',
            exportQuality: 'high',
        });
        // Suppress unused-machine warning.
        void harness;
    });
});
