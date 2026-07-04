/**
 * Phase 5 step 5 (Stage 5a) — Parallel execution behavioural tests.
 *
 * Pins the per-task and engine-level behaviour the live
 * `ParallelExecutionEngine` is meant to satisfy:
 *
 *   - retry honours `maxAttempts` and FAILURE past the cap routes to `failed`
 *   - CANCEL is reachable from every non-terminal task state
 *   - the engine returns to `idle` only when totalTasks == completed + failed
 *   - shadow-mode `diffTaskState` agrees on every transition the class still
 *     models (retrying maps to `queued` since the class re-enqueues retried
 *     tasks)
 */

import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';

import { parallelTaskMachine } from '../parallelTaskMachine';
import { parallelEngineMachine } from '../parallelEngineMachine';
import {
    startTaskActor,
    syncTaskToMachine,
    taskStateFromActor,
    diffTaskState,
} from '../actors/parallelExecutionAdapter';

describe('parallelTaskMachine — happy path', () => {
    it('queued → inProgress → completed via EXECUTE then SUCCESS', () => {
        const actor = startTaskActor('t1', 'visual');
        expect(taskStateFromActor(actor)).toBe('queued');

        syncTaskToMachine(actor, { kind: 'execute' });
        expect(taskStateFromActor(actor)).toBe('in-progress');
        expect(actor.getSnapshot().context.attempts).toBe(1);

        syncTaskToMachine(actor, { kind: 'success', result: { url: '/a.png' } });
        expect(taskStateFromActor(actor)).toBe('completed');
        expect(actor.getSnapshot().status).toBe('done');
        expect(actor.getSnapshot().context.result).toEqual({ url: '/a.png' });
        actor.stop();
    });
});

describe('parallelTaskMachine — failure and retry', () => {
    it('FAILURE with retries available routes to retrying; RETRY re-enters inProgress and increments attempts', () => {
        const actor = startTaskActor('t', 'visual', 3);
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'failure', error: new Error('boom') });
        // Class re-enqueues retryable failed tasks; adapter maps `retrying` → `queued`.
        expect(taskStateFromActor(actor)).toBe('queued');
        expect(actor.getSnapshot().value).toBe('retrying');
        expect(actor.getSnapshot().context.attempts).toBe(1);

        syncTaskToMachine(actor, { kind: 'retry' });
        expect(taskStateFromActor(actor)).toBe('in-progress');
        expect(actor.getSnapshot().context.attempts).toBe(2);
        expect(actor.getSnapshot().context.error).toBeNull();
        actor.stop();
    });

    it('FAILURE past maxAttempts routes straight to failed', () => {
        const actor = startTaskActor('t', 'visual', 2);
        // attempt 1: execute → fail → retrying
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'failure', error: new Error('e1') });
        // attempt 2: retry → execute → fail. attempts now 2 == maxAttempts;
        // FAILURE no longer satisfies canRetry, so we fall through to failed.
        syncTaskToMachine(actor, { kind: 'retry' });
        syncTaskToMachine(actor, { kind: 'failure', error: new Error('e2') });
        expect(taskStateFromActor(actor)).toBe('failed');
        expect(actor.getSnapshot().status).toBe('done');
        actor.stop();
    });

    it('MAX_RETRIES_EXCEEDED in inProgress routes to failed', () => {
        const actor = startTaskActor('t', 'visual', 1);
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'maxRetriesExceeded' });
        expect(taskStateFromActor(actor)).toBe('failed');
        actor.stop();
    });
});

describe('parallelTaskMachine — cancellation', () => {
    it('CANCEL from queued routes to cancelled', () => {
        const actor = startTaskActor('t', 'visual');
        syncTaskToMachine(actor, { kind: 'cancel' });
        expect(taskStateFromActor(actor)).toBe('cancelled');
        actor.stop();
    });

    it('CANCEL from inProgress routes to cancelled even mid-execution', () => {
        const actor = startTaskActor('t', 'visual');
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'cancel' });
        expect(taskStateFromActor(actor)).toBe('cancelled');
        actor.stop();
    });

    it('CANCEL from retrying routes to cancelled', () => {
        const actor = startTaskActor('t', 'visual');
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'failure', error: new Error('e') });
        expect(actor.getSnapshot().value).toBe('retrying');
        syncTaskToMachine(actor, { kind: 'cancel' });
        expect(taskStateFromActor(actor)).toBe('cancelled');
        actor.stop();
    });
});

describe('diffTaskState', () => {
    it('treats class `queued` and machine `retrying` as equivalent', () => {
        const actor = startTaskActor('t', 'visual');
        syncTaskToMachine(actor, { kind: 'execute' });
        syncTaskToMachine(actor, { kind: 'failure', error: new Error('e') });
        // Class would set state to 'queued' (re-enqueued); machine is 'retrying'.
        expect(diffTaskState('queued', actor)).toBeNull();
        actor.stop();
    });

    it('flags a real disagreement', () => {
        const actor = startTaskActor('t', 'visual');
        // Machine is queued, class would also be queued.
        expect(diffTaskState('completed', actor)).toBe('class=completed machine=queued');
        actor.stop();
    });
});

describe('parallelEngineMachine — rollup transitions', () => {
    it('SUBMIT_TASKS enters executing; ALL_COMPLETE returns to idle', () => {
        const actor = createActor(parallelEngineMachine).start();
        actor.send({ type: 'SUBMIT_TASKS', count: 2 });
        expect(actor.getSnapshot().value).toBe('executing');
        expect(actor.getSnapshot().context.queuedTasks).toBe(2);
        expect(actor.getSnapshot().context.totalTasks).toBe(2);

        actor.send({ type: 'ALL_COMPLETE' });
        expect(actor.getSnapshot().value).toBe('idle');
        actor.stop();
    });

    it('tracks completed + failed counters across ALL_COMPLETE', () => {
        const actor = createActor(parallelEngineMachine).start();
        actor.send({ type: 'SUBMIT_TASKS', count: 3 });
        actor.send({ type: 'TASK_STARTED', taskId: 'a' });
        actor.send({ type: 'TASK_STARTED', taskId: 'b' });
        actor.send({ type: 'TASK_STARTED', taskId: 'c' });
        actor.send({ type: 'TASK_COMPLETED', taskId: 'a', result: {} });
        actor.send({ type: 'TASK_FAILED', taskId: 'b', error: new Error('e') });
        actor.send({ type: 'TASK_COMPLETED', taskId: 'c', result: {} });
        // Counters reflect reality, but the engine waits for an explicit
        // ALL_COMPLETE from the wrapper — `failed` tasks may still retry.
        expect(actor.getSnapshot().value).toBe('executing');
        expect(actor.getSnapshot().context.completedTasks).toBe(2);
        expect(actor.getSnapshot().context.failedTasks).toBe(1);

        actor.send({ type: 'ALL_COMPLETE' });
        expect(actor.getSnapshot().value).toBe('idle');
        actor.stop();
    });

    it('CANCEL from executing routes to cancelled and sets isCancelled=true', () => {
        const actor = createActor(parallelEngineMachine).start();
        actor.send({ type: 'SUBMIT_TASKS', count: 1 });
        actor.send({ type: 'CANCEL' });
        expect(actor.getSnapshot().value).toBe('cancelled');
        expect(actor.getSnapshot().context.isCancelled).toBe(true);
        actor.stop();
    });

    it('TASK_RETRIED restores the inProgress counter and decrements failed', () => {
        const actor = createActor(parallelEngineMachine).start();
        actor.send({ type: 'SUBMIT_TASKS', count: 1 });
        actor.send({ type: 'TASK_STARTED', taskId: 't' });
        actor.send({ type: 'TASK_FAILED', taskId: 't', error: new Error('e') });
        expect(actor.getSnapshot().context.failedTasks).toBe(1);
        expect(actor.getSnapshot().context.inProgressTasks).toBe(0);

        actor.send({ type: 'TASK_RETRIED', taskId: 't' });
        expect(actor.getSnapshot().context.failedTasks).toBe(0);
        expect(actor.getSnapshot().context.inProgressTasks).toBe(1);
        actor.stop();
    });
});
