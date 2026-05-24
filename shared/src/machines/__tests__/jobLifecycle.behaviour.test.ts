/**
 * Phase 5 step 4 (Stage 4a) — jobLifecycleMachine behavioural tests.
 *
 * The existing scaffolded test file only validated types. This suite drives
 * the actor through realistic JobQueueManager sequences and pins the
 * invariants documented in `refactoring-plan.md §1.3 RC-4..RC-6`:
 *
 *   - frame manifest accumulates across CHUNK_RECEIVED events
 *   - FINALIZE marks the manifest validated only when all frames received
 *   - retry exhausts after maxRetries, then RETRY becomes a no-op
 *   - recovery two-pass survives crash between passes (RC-6)
 *   - PROGRESS_UPDATE inside `encoding` updates context but stays in `encoding`
 */

import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';

import { jobLifecycleMachine } from '../jobQueueMachine';
import {
    startJobLifecycleActor,
    syncJobToMachine,
    jobStatusFromActor,
    diffJobStatus,
} from '../actors/jobLifecycleAdapter';

const checksum = (i: number) => ({ frameIndex: i, checksum: `cs_${i}`, size: 100 });

describe('jobLifecycleMachine — happy path', () => {
    it('walks pending → uploading → queued → encoding → complete', () => {
        const actor = startJobLifecycleActor('sess_1', { fps: 30 });
        expect(jobStatusFromActor(actor)).toBe('uploading');

        // Receive 3 frames.
        for (let i = 0; i < 3; i++) {
            syncJobToMachine(actor, { kind: 'chunkReceived', checksum: checksum(i) });
        }
        expect(actor.getSnapshot().context.frameManifest.receivedFrames).toBe(3);

        syncJobToMachine(actor, { kind: 'finalize', totalFrames: 3 });
        expect(jobStatusFromActor(actor)).toBe('queued');
        expect(actor.getSnapshot().context.frameManifest.validated).toBe(true);

        syncJobToMachine(actor, { kind: 'workerReady', workerId: 'worker_a' });
        expect(jobStatusFromActor(actor)).toBe('encoding');
        expect(actor.getSnapshot().context.workerId).toBe('worker_a');

        syncJobToMachine(actor, { kind: 'progress', progress: 50, currentFrame: 1 });
        expect(jobStatusFromActor(actor)).toBe('encoding');
        expect(actor.getSnapshot().context.progress).toBe(50);

        syncJobToMachine(actor, {
            kind: 'encodingComplete',
            outputPath: '/tmp/out.mp4',
            outputSize: 1024,
        });
        expect(jobStatusFromActor(actor)).toBe('complete');
        expect(actor.getSnapshot().status).toBe('done');
        expect(actor.getSnapshot().context.outputPath).toBe('/tmp/out.mp4');
        expect(actor.getSnapshot().context.progress).toBe(100);
        actor.stop();
    });
});

describe('jobLifecycleMachine — frame manifest', () => {
    it('FINALIZE with missing frames marks validated=false and lists missingFrames', () => {
        const actor = startJobLifecycleActor('s', {});
        syncJobToMachine(actor, { kind: 'chunkReceived', checksum: checksum(0) });
        syncJobToMachine(actor, { kind: 'chunkReceived', checksum: checksum(2) });

        syncJobToMachine(actor, { kind: 'finalize', totalFrames: 4 });

        const manifest = actor.getSnapshot().context.frameManifest;
        expect(manifest.totalFrames).toBe(4);
        expect(manifest.validated).toBe(false);
        expect(manifest.missingFrames.sort()).toEqual([1, 3]);
        actor.stop();
    });

    it('CHUNK_RECEIVED in `pending` is ignored (no transition before CREATE)', () => {
        const actor = createActor(jobLifecycleMachine).start();
        // No CREATE — still in pending.
        actor.send({ type: 'CHUNK_RECEIVED', frameIndex: 0, checksum: checksum(0) });
        expect(actor.getSnapshot().value).toBe('pending');
        expect(actor.getSnapshot().context.frameManifest.receivedFrames).toBe(0);
        actor.stop();
    });
});

describe('jobLifecycleMachine — failure and retry', () => {
    function driveToEncoding(retries = 3) {
        const actor = createActor(jobLifecycleMachine).start();
        actor.send({ type: 'CREATE', sessionId: 's', config: {} });
        actor.send({ type: 'FINALIZE', totalFrames: 0 });
        actor.send({ type: 'WORKER_READY', workerId: 'w' });
        // Record default maxRetries for assertion clarity.
        void retries;
        return actor;
    }

    it('ENCODING_FAILED routes to failed; RETRY returns to queued and increments retryCount', () => {
        const actor = driveToEncoding();
        actor.send({ type: 'ENCODING_FAILED', error: 'ffmpeg crashed' });
        expect(jobStatusFromActor(actor)).toBe('failed');
        expect(actor.getSnapshot().context.lastError).toBe('ffmpeg crashed');

        actor.send({ type: 'RETRY' });
        expect(jobStatusFromActor(actor)).toBe('queued');
        expect(actor.getSnapshot().context.retryCount).toBe(1);
        expect(actor.getSnapshot().context.workerId).toBeNull();
        actor.stop();
    });

    it('RETRY past maxRetries leaves the job in failed', () => {
        const actor = driveToEncoding();
        for (let i = 0; i < 4; i++) {
            actor.send({ type: 'ENCODING_FAILED', error: 'fail' });
            actor.send({ type: 'RETRY' });
            // After 3 successful retries, the 4th RETRY can't escape failed.
            if (i < 3) {
                actor.send({ type: 'WORKER_READY', workerId: 'w' });
            }
        }
        expect(jobStatusFromActor(actor)).toBe('failed');
        expect(actor.getSnapshot().context.retryCount).toBe(3);
        actor.stop();
    });

    it('STALL and TIMEOUT both route to failed with appropriate error', () => {
        const a1 = driveToEncoding();
        a1.send({ type: 'STALL' });
        expect(jobStatusFromActor(a1)).toBe('failed');
        expect(a1.getSnapshot().context.lastError).toContain('stall');
        a1.stop();

        const a2 = driveToEncoding();
        a2.send({ type: 'TIMEOUT' });
        expect(jobStatusFromActor(a2)).toBe('failed');
        expect(a2.getSnapshot().context.lastError).toContain('timed out');
        a2.stop();
    });
});

describe('jobLifecycleMachine — recovery two-pass (RC-6)', () => {
    it('a queued job that hits RECOVERY_PASS_1 returns to queued via the always transition', () => {
        const actor = createActor(jobLifecycleMachine).start();
        actor.send({ type: 'CREATE', sessionId: 's', config: {} });
        actor.send({ type: 'FINALIZE', totalFrames: 0 });
        // Now in queued, simulating a job that survived a crash mid-encoding
        // and was rolled back to queued during recovery.

        actor.send({ type: 'RECOVERY_PASS_1', jobId: 'job_1' });
        // The `recovering` state has only an `always` transition back to
        // queued, so by the time we look it's already returned.
        expect(jobStatusFromActor(actor)).toBe('queued');
        actor.stop();
    });
});

describe('diffJobStatus', () => {
    it('returns null when class and machine agree', () => {
        const actor = startJobLifecycleActor('s');
        expect(diffJobStatus('uploading', actor)).toBeNull();
        actor.stop();
    });

    it('returns a diff string when class and machine disagree', () => {
        const actor = startJobLifecycleActor('s');
        const diff = diffJobStatus('encoding', actor);
        expect(diff).toBe('class=encoding machine=uploading');
        actor.stop();
    });
});
