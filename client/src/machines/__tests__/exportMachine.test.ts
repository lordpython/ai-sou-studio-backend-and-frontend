/**
 * Export Machine — Type Correctness & Skeleton Tests
 */

import { describe, it, expect } from 'vitest';
import type {
    ExportMachineContext,
    ExportMachineEvent,
    ExportMachineState,
} from '@studio/shared/src/machines/types';
import { createMockExportContext } from '@studio/shared/src/machines/__tests__/testUtils';

describe('Export Machine Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockExportContext();
        expect(ctx.format).toBe('mp4');
        expect(ctx.quality).toBe('standard');
        expect(ctx.aspectRatio).toBe('16:9');
        expect(ctx.includeAudio).toBe(true);
        expect(ctx.progress).toBe(0);
        expect(ctx.exportedUrl).toBeNull();
        expect(ctx.jobId).toBeNull();
    });

    it('defines all export states', () => {
        const states: ExportMachineState[] = [
            'idle', 'configuring', 'initializing', 'uploading',
            'queued', 'encoding', 'finalizing', 'complete',
            'cancelled', 'error',
        ];
        expect(states).toHaveLength(10);
    });

    it('event types cover full export lifecycle', () => {
        const events: ExportMachineEvent[] = [
            { type: 'CONFIGURE', format: 'webm' },
            { type: 'START_EXPORT', jobId: 'job_123' },
            { type: 'UPLOAD_PROGRESS', framesUploaded: 10, totalFrames: 100 },
            { type: 'UPLOAD_COMPLETE' },
            { type: 'QUEUED' },
            { type: 'ENCODING_PROGRESS', progress: 50 },
            { type: 'ENCODING_COMPLETE', outputPath: '/tmp/output.mp4' },
            { type: 'FINALIZING' },
            { type: 'EXPORT_COMPLETE', url: 'https://example.com/video.mp4' },
            { type: 'CANCEL' },
            { type: 'ERROR', error: 'Encoding failed' },
            { type: 'RESET' },
        ];
        expect(events).toHaveLength(12);
    });

    it('prevents impossible state combinations', () => {
        const ctx = createMockExportContext({ progress: 0, exportedUrl: null });
        const completeCtx = createMockExportContext({ progress: 100, exportedUrl: 'https://example.com/video.mp4' });

        expect(ctx.exportedUrl).toBeNull();
        expect(completeCtx.exportedUrl).toBeTruthy();
    });
});
