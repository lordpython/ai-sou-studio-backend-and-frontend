/**
 * Phase 4.1 — Model-based testing.
 *
 * Uses @xstate/graph to enumerate paths through each machine and walks an
 * actor through every path. The assertion is the structural one: for every
 * generated path, replaying its events from the initial state lands the actor
 * exactly on the expected target state. This catches transition regressions
 * (a missing event handler, a wrong target) without us having to hand-write
 * each scenario.
 */

import { describe, expect, it } from 'vitest';
import { createActor, type AnyStateMachine, type AnyMachineSnapshot } from 'xstate';
import { getShortestPaths } from '@xstate/graph';

import { generationMachine } from '../generationMachine';
import { exportMachine } from '../exportMachine';
import { storyPipelineMachine } from '../storyPipelineMachine';
import { sseClientMachine } from '../sseClientMachine';
import { parallelTaskMachine } from '../parallelTaskMachine';
import { parallelEngineMachine } from '../parallelEngineMachine';

interface PathLike {
    state: AnyMachineSnapshot;
    steps: ReadonlyArray<{ event: { type: string;[k: string]: unknown } }>;
}

function walkPath(machine: AnyStateMachine, path: PathLike): AnyMachineSnapshot {
    const actor = createActor(machine).start();
    for (const step of path.steps) {
        actor.send(step.event);
    }
    const finalSnapshot = actor.getSnapshot();
    actor.stop();
    return finalSnapshot;
}

// Serialize on state value only; context is not part of identity for path
// enumeration. Without this, every numeric context tweak (progress %, current
// scene, error string) explodes the state space and trips the traversal limit.
const serializeStateValueOnly = (state: AnyMachineSnapshot): string =>
    JSON.stringify(state.value);

const serializeEventTypeOnly = (event: { type: string }): string => event.type;

function describePaths(name: string, machine: AnyStateMachine, options?: Parameters<typeof getShortestPaths>[1]) {
    describe(`${name} — shortest paths`, () => {
        const paths = getShortestPaths(machine, {
            serializeState: serializeStateValueOnly as never,
            serializeEvent: serializeEventTypeOnly as never,
            ...options,
        }) as unknown as PathLike[];

        it('discovers at least one path', () => {
            expect(paths.length).toBeGreaterThan(0);
        });

        for (const path of paths) {
            const events = path.steps.map((s) => s.event.type).join(' → ');
            const target = JSON.stringify(path.state.value);
            it(`reaches ${target} via [${events || 'initial'}]`, () => {
                const finalSnapshot = walkPath(machine, path);
                expect(finalSnapshot.value).toEqual(path.state.value);
            });
        }
    });
}

// ---------------------------------------------------------------------------
// Generation — finite state space, but we cap event variety so the search
// terminates quickly. IMAGE_PROGRESS is excluded since it's a self-loop with
// unbounded scene numbers.
// ---------------------------------------------------------------------------

describePaths('generationMachine', generationMachine, {
    events: [
        { type: 'START_TRANSCRIPTION' },
        { type: 'TRANSCRIPTION_COMPLETE' },
        { type: 'START_PLANNING' },
        { type: 'PLANNING_COMPLETE' },
        { type: 'START_IMAGE_GENERATION', totalScenes: 3 },
        { type: 'IMAGE_GENERATION_COMPLETE' },
        { type: 'START_MUSIC_GENERATION' },
        { type: 'MUSIC_GENERATION_COMPLETE' },
        { type: 'ERROR', error: 'simulated' },
        { type: 'RESET' },
    ],
    limit: 1000,
});

// ---------------------------------------------------------------------------
// Story pipeline — linear, deterministic.
// ---------------------------------------------------------------------------

describePaths('storyPipelineMachine', storyPipelineMachine, {
    events: [
        { type: 'START', topic: 'demo', sessionId: 'demo' },
        { type: 'BREAKDOWN_COMPLETE', breakdown: 'b', sessionId: 'demo' },
        { type: 'SCREENPLAY_COMPLETE', scenes: [] },
        { type: 'CHARACTERS_COMPLETE', characters: [] },
        { type: 'SHOTLIST_COMPLETE', shotlist: [] },
        { type: 'STEP_FAILED', step: 'shotlist', error: 'boom' },
        { type: 'CANCEL' },
    ],
    limit: 1000,
});

// ---------------------------------------------------------------------------
// SSE client — supports reconnect/fallback; constrain the search space.
// ---------------------------------------------------------------------------

describePaths('sseClientMachine', sseClientMachine, {
    events: [
        { type: 'CONNECT', url: '/x' },
        { type: 'CONNECTED' },
        { type: 'CONNECTION_ERROR', error: 'boom' },
        { type: 'EVENT_RECEIVED', eventId: '1' },
        { type: 'COMPLETE' },
        { type: 'DISCONNECTED' },
        { type: 'FALLBACK_TO_POLLING' },
        { type: 'POLL_SUCCESS' },
        { type: 'POLL_FAILURE' },
        { type: 'DISCONNECT' },
    ],
    limit: 1000,
});

// ---------------------------------------------------------------------------
// Export — hierarchical state. The graph search will exercise the parent
// `exporting` state and its substates.
// ---------------------------------------------------------------------------

describePaths('exportMachine', exportMachine, {
    events: [
        { type: 'CONFIGURE', format: 'mp4', quality: 'standard' },
        { type: 'START_EXPORT', jobId: 'j1' },
        { type: 'UPLOAD_PROGRESS', framesUploaded: 1, totalFrames: 4 },
        { type: 'UPLOAD_COMPLETE' },
        { type: 'QUEUED' },
        { type: 'ENCODING_PROGRESS', progress: 50 },
        { type: 'ENCODING_COMPLETE', outputPath: '/out' },
        { type: 'EXPORT_COMPLETE', url: '/u' },
        { type: 'CANCEL' },
        { type: 'ERROR', error: 'boom' },
        { type: 'RESET' },
    ],
    limit: 1000,
});

describePaths('parallelTaskMachine', parallelTaskMachine, {
    events: [
        { type: 'EXECUTE' },
        { type: 'START' },
        { type: 'SUCCESS', result: null },
        { type: 'FAILURE', error: new Error('e') },
        { type: 'RETRY' },
        { type: 'MAX_RETRIES_EXCEEDED' },
        { type: 'CANCEL' },
    ],
    limit: 1000,
});

describePaths('parallelEngineMachine', parallelEngineMachine, {
    events: [
        { type: 'SUBMIT_TASKS', count: 2 },
        { type: 'TASK_STARTED', taskId: 't' },
        { type: 'TASK_COMPLETED', taskId: 't', result: null },
        { type: 'TASK_FAILED', taskId: 't', error: new Error('e') },
        { type: 'TASK_RETRIED', taskId: 't' },
        { type: 'ALL_COMPLETE' },
        { type: 'CANCEL' },
    ],
    limit: 1000,
});
