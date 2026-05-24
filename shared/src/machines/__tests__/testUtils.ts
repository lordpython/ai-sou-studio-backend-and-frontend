/**
 * Test Utilities for XState Machine Testing
 *
 * Provides helpers for:
 * - Creating mock machine contexts
 * - Asserting state transitions
 * - Model-based testing utilities
 * - Mock service factories for side effects
 */

import { createActor, type EventObject, type StateValue } from 'xstate';
import { expect, describe, it, vi } from 'vitest';
import type {
    ProductionMachineContext,
    ProductionEvent,
    ContentQualityContext,
    ContentQualityEvent,
    JobLifecycleContext,
    JobLifecycleEvent,
    StoryPipelineContext,
    StoryPipelineEvent,
    GenerationMachineContext,
    GenerationMachineEvent,
    ExportMachineContext,
    ExportMachineEvent,
    ParallelTaskContext,
    ParallelTaskEvent,
    ParallelEngineContext,
    ParallelEngineEvent,
    SSEClientContext,
    SSEClientEvent,
} from '../types';
import { createInitialState } from '../../services/ai/production/types';

// ============================================================================
// Mock Context Factories
// ============================================================================

export function createMockProductionContext(overrides?: Partial<ProductionMachineContext>): ProductionMachineContext {
    return {
        sessionId: null,
        userRequest: '',
        completedStages: [],
        productionState: createInitialState(),
        iteration: 0,
        maxIterations: 20,
        errors: [],
        qualityScore: 0,
        qualityIterations: 0,
        progress: { stage: 'idle', message: '', percentage: 0 },
        ...overrides,
    };
}

export function createMockContentQualityContext(overrides?: Partial<ContentQualityContext>): ContentQualityContext {
    return {
        contentPlan: null,
        narrationSegments: [],
        qualityScore: 0,
        qualityIterations: 0,
        maxQualityIterations: 2,
        consecutivePlanVideoCalls: 0,
        planVideoResult: null,
        ...overrides,
    };
}

export function createMockJobLifecycleContext(overrides?: Partial<JobLifecycleContext>): JobLifecycleContext {
    return {
        jobId: `job_test_${Date.now()}`,
        sessionId: 'test_session',
        status: 'pending',
        config: { fps: 24, encoder: 'libx264', quality: 21 },
        frameManifest: {
            totalFrames: 0,
            receivedFrames: 0,
            checksums: {},
            validated: false,
            missingFrames: [],
        },
        progress: 0,
        currentFrame: 0,
        retryCount: 0,
        maxRetries: 3,
        workerId: null,
        lastHeartbeat: null,
        lastError: null,
        createdAt: Date.now(),
        startedAt: null,
        completedAt: null,
        outputPath: null,
        ...overrides,
    };
}

export function createMockStoryPipelineContext(overrides?: Partial<StoryPipelineContext>): StoryPipelineContext {
    return {
        sessionId: `story_test_${Date.now()}`,
        topic: 'Test Topic',
        breakdown: null,
        screenplay: [],
        characters: [],
        shotlist: [],
        currentStep: 'idle',
        error: null,
        ...overrides,
    };
}

export function createMockGenerationContext(overrides?: Partial<GenerationMachineContext>): GenerationMachineContext {
    return {
        progress: 0,
        message: '',
        error: null,
        currentScene: 0,
        totalScenes: 0,
        ...overrides,
    };
}

export function createMockExportContext(overrides?: Partial<ExportMachineContext>): ExportMachineContext {
    return {
        format: 'mp4',
        quality: 'standard',
        aspectRatio: '16:9',
        includeAudio: true,
        progress: 0,
        exportedUrl: null,
        jobId: null,
        error: null,
        ...overrides,
    };
}

export function createMockSSEClientContext(overrides?: Partial<SSEClientContext>): SSEClientContext {
    return {
        url: '',
        reconnectAttempts: 0,
        maxReconnectAttempts: 5,
        pollingAttempts: 0,
        maxPollingAttempts: 30,
        lastEventId: null,
        ...overrides,
    };
}

// ============================================================================
// Transition Assertion Helpers
// ============================================================================

export interface TransitionTestCase<
    TContext extends Record<string, unknown>,
    TEvent extends EventObject,
> {
    description: string;
    fromState: StateValue;
    event: TEvent;
    expectedState: StateValue;
    contextUpdates?: Partial<TContext>;
}

export function assertTransition<
    TContext extends Record<string, unknown>,
    TEvent extends EventObject,
>(
    machine: Parameters<typeof createActor>[0],
    testCase: TransitionTestCase<TContext, TEvent>,
): void {
    it(testCase.description, () => {
        const actor = createActor(machine, {
            input: undefined as never,
        });
        actor.start();

        if (testCase.fromState !== undefined) {
            const snapshot = actor.getSnapshot();
            expect(snapshot.value).toBeDefined();
        }

        actor.send(testCase.event as EventObject);

        const snapshot = actor.getSnapshot();
        expect(snapshot.value).toEqual(testCase.expectedState);

        actor.stop();
    });
}

/**
 * Assert that a state is unreachable from the given initial state.
 * Useful for impossible-state verification.
 */
export function assertUnreachable(
    machine: Parameters<typeof createActor>[0],
    fromState: StateValue,
    unreachableState: StateValue,
): void {
    it(`state "${String(unreachableState)}" is unreachable from "${String(fromState)}"`, () => {
        const reachableStates = getAllReachableStates(machine);
        expect(reachableStates).not.toContainEqual(unreachableState);
    });
}

function getAllReachableStates(machine: Parameters<typeof createActor>[0]): StateValue[] {
    const states: StateValue[] = [];
    function walk(node: Record<string, unknown>, path: string[] = []): void {
        const nodeStates = node.states as Record<string, Record<string, unknown>> | undefined;
        if (!nodeStates) return;
        for (const [key, child] of Object.entries(nodeStates)) {
            const childPath = [...path, key];
            states.push(childPath.join('.'));
            walk(child, childPath);
        }
    }
    walk(machine as unknown as Record<string, unknown>);
    return states;
}

// ============================================================================
// Mock Service Factories
// ============================================================================

export function createMockLLMService(responses: unknown[] = []) {
    let callIndex = 0;
    return {
        invoke: vi.fn(async () => {
            const response = responses[callIndex] ?? { content: 'mock response' };
            callIndex++;
            return response;
        }),
        get callCount() { return callIndex; },
    };
}

export function createMockPersistenceService() {
    return {
        save: vi.fn(async () => {}),
        load: vi.fn(async () => null),
        delete: vi.fn(async () => {}),
        flush: vi.fn(async () => {}),
    };
}

export function createMockProgressCallback() {
    return vi.fn();
}
