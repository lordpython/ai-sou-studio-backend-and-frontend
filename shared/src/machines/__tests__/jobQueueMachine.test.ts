/**
 * Job Lifecycle Machine — Type Correctness & Skeleton Tests
 *
 * Tests verify the server-side job queue type definitions.
 * The actual machine will be defined in server/ code but
 * types are shared here for consistency.
 */

import { describe, it, expect } from 'vitest';
import type {
    JobLifecycleContext,
    JobLifecycleEvent,
    JobStatus,
    EncodingConfig,
    FrameChecksum,
} from '../types';
import { createMockJobLifecycleContext } from './testUtils';

describe('Job Lifecycle Machine Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockJobLifecycleContext();
        expect(ctx.status).toBe('pending');
        expect(ctx.frameManifest.totalFrames).toBe(0);
        expect(ctx.frameManifest.receivedFrames).toBe(0);
        expect(ctx.retryCount).toBe(0);
        expect(ctx.maxRetries).toBe(3);
        expect(ctx.workerId).toBeNull();
    });

    it('defines valid job status transitions', () => {
        const validStatuses: JobStatus[] = [
            'pending', 'uploading', 'queued', 'recovering',
            'encoding', 'complete', 'failed',
        ];
        expect(validStatuses).toHaveLength(7);
    });

    it('tracks frame manifest accumulation', () => {
        const checksum: FrameChecksum = { frameIndex: 0, checksum: 'abc123', size: 1024 };
        const ctx = createMockJobLifecycleContext({
            frameManifest: {
                totalFrames: 100,
                receivedFrames: 1,
                checksums: { 0: checksum },
                validated: false,
                missingFrames: [],
            },
        });
        expect(ctx.frameManifest.receivedFrames).toBe(1);
        expect(ctx.frameManifest.checksums[0]).toEqual(checksum);
    });

    it('event types cover full job lifecycle', () => {
        const events: JobLifecycleEvent[] = [
            { type: 'CREATE', sessionId: 'sess_1', config: { fps: 30 } },
            { type: 'CHUNK_RECEIVED', frameIndex: 0, checksum: { frameIndex: 0, checksum: 'abc', size: 1024 } },
            { type: 'FINALIZE', totalFrames: 100 },
            { type: 'RECOVERY_PASS_1', jobId: 'job_1' },
            { type: 'RECOVERY_PASS_2', jobId: 'job_1' },
            { type: 'WORKER_READY', workerId: 'worker_1' },
            { type: 'HEARTBEAT', workerId: 'worker_1' },
            { type: 'PROGRESS_UPDATE', progress: 50, currentFrame: 50 },
            { type: 'ENCODING_COMPLETE', outputPath: '/tmp/out.mp4', outputSize: 1024 },
            { type: 'ENCODING_FAILED', error: 'ffmpeg crashed' },
            { type: 'TIMEOUT' },
            { type: 'STALL' },
            { type: 'RETRY' },
            { type: 'CLEANUP' },
        ];
        expect(events).toHaveLength(14);
    });

    it('supports retry context tracking', () => {
        const ctx = createMockJobLifecycleContext({
            status: 'failed',
            retryCount: 1,
            lastError: 'Heartbeat timeout',
        });
        expect(ctx.retryCount).toBeLessThan(ctx.maxRetries);
    });
});
