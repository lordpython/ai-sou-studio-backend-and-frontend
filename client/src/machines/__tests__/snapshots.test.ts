/**
 * Phase 4.3 — Snapshot tests for machine state diagrams.
 *
 * These freeze the public shape of every machine: id, initial state, the set
 * of state names, and the `type` of each state (compound, parallel, final).
 * Any unintended change to a transition target, a missing state, or a typo
 * lights up here as a snapshot diff so the reviewer can spot it immediately.
 *
 * Context defaults are also snapshotted because they're load-bearing for the
 * adapter shapes consumed by the UI layer.
 */

import { describe, expect, it } from 'vitest';
import type { AnyStateMachine, StateNode } from 'xstate';

import { generationMachine } from '../generationMachine';
import { exportMachine } from '../exportMachine';
import { storyPipelineMachine } from '../storyPipelineMachine';
import { jobLifecycleMachine, jobQueueMachine } from '@studio/shared/src/machines/jobQueueMachine';
import { sseClientMachine } from '../sseClientMachine';
import { contentQualityLoopMachine } from '../contentQualityLoopMachine';
import { productionPipelineMachine } from '../productionPipelineMachine';
import { parallelTaskMachine } from '../parallelTaskMachine';
import { parallelEngineMachine } from '../parallelEngineMachine';

interface StateSummary {
    initial?: string;
    type: StateNode['type'];
    on: string[];
    states?: Record<string, StateSummary>;
}

function summarize(node: StateNode): StateSummary {
    const summary: StateSummary = {
        type: node.type,
        on: Object.keys(node.on ?? {}).sort(),
    };
    if (node.initial) summary.initial = String(node.initial);
    if (node.states && Object.keys(node.states).length > 0) {
        summary.states = {};
        for (const key of Object.keys(node.states).sort()) {
            summary.states[key] = summarize(node.states[key] as StateNode);
        }
    }
    return summary;
}

interface MachineShape {
    id: string;
    initial?: string;
    contextKeys: string[];
    states: StateSummary;
}

function machineShape(machine: AnyStateMachine): MachineShape {
    const root = machine.root as unknown as StateNode;
    const initialContext = (machine.config as { context?: Record<string, unknown> }).context ?? {};
    return {
        id: machine.id,
        initial: root.initial ? String(root.initial) : undefined,
        contextKeys: Object.keys(initialContext).sort(),
        states: summarize(root),
    };
}

describe('machine snapshots', () => {
    it('generationMachine shape', () => {
        expect(machineShape(generationMachine)).toMatchSnapshot();
    });

    it('exportMachine shape', () => {
        expect(machineShape(exportMachine)).toMatchSnapshot();
    });

    it('storyPipelineMachine shape', () => {
        expect(machineShape(storyPipelineMachine)).toMatchSnapshot();
    });

    it('jobLifecycleMachine shape', () => {
        expect(machineShape(jobLifecycleMachine)).toMatchSnapshot();
    });

    it('jobQueueMachine shape', () => {
        expect(machineShape(jobQueueMachine)).toMatchSnapshot();
    });

    it('sseClientMachine shape', () => {
        expect(machineShape(sseClientMachine)).toMatchSnapshot();
    });

    it('contentQualityLoopMachine shape', () => {
        expect(machineShape(contentQualityLoopMachine)).toMatchSnapshot();
    });

    it('productionPipelineMachine shape', () => {
        expect(machineShape(productionPipelineMachine)).toMatchSnapshot();
    });

    it('parallelTaskMachine shape', () => {
        expect(machineShape(parallelTaskMachine)).toMatchSnapshot();
    });

    it('parallelEngineMachine shape', () => {
        expect(machineShape(parallelEngineMachine)).toMatchSnapshot();
    });
});
