/**
 * useStoryPipelineMachine — React hook for the linear story-mode pipeline.
 *
 * The story workflow today is driven imperatively by `useStoryGeneration`,
 * which calls four tools in sequence (breakdown → screenplay → characters →
 * shotlist). This hook gives that workflow a formal state machine so
 * components can render based on `currentStep` rather than four boolean flags
 * and so impossible transitions become test failures.
 *
 * The hook does NOT call the tools itself — it accepts the tool results from
 * the existing orchestrator and forwards them as machine events. That keeps
 * the migration incremental: legacy callers keep their tool wiring and only
 * notify the machine of progress.
 */

import { useCallback } from 'react';
import { useMachine } from '@xstate/react';

import { storyPipelineMachine } from '@studio/client/src/machines/storyPipelineMachine';
import type {
    StoryPipelineStep,
} from '@studio/shared/src/machines/types';

export interface StartStoryInput {
    topic: string;
    sessionId?: string;
    formatId?: string;
    genre?: string;
    language?: string;
    targetDurationSeconds?: number;
}

export interface UseStoryPipelineMachineReturn {
    /** Current step — drives panel rendering. */
    step: StoryPipelineStep;
    /** Convenience flags for quick render checks. */
    isError: boolean;
    isComplete: boolean;
    /** Last error message, if any. */
    error: string | null;
    /** Begin a new run. Tools are called by the legacy hook; this just tracks state. */
    start: (input: StartStoryInput) => void;
    /** Notify the machine that the matching stage completed. */
    breakdownComplete: (breakdown: string, sessionId: string) => void;
    screenplayComplete: (scenes: unknown[]) => void;
    charactersComplete: (characters: unknown[]) => void;
    shotlistComplete: (shotlist: unknown[]) => void;
    fail: (step: StoryPipelineStep, message: string) => void;
    cancel: () => void;
}

export function useStoryPipelineMachine(): UseStoryPipelineMachineReturn {
    const [snapshot, send] = useMachine(storyPipelineMachine);

    const step = (snapshot.context.currentStep ?? 'idle') as StoryPipelineStep;
    const isError = snapshot.matches('error');
    const isComplete = snapshot.matches('complete');
    const error = snapshot.context.error ?? null;

    const start = useCallback(
        (input: StartStoryInput) => {
            send({ type: 'START', ...input } as never);
        },
        [send],
    );

    const breakdownComplete = useCallback(
        (breakdown: string, sessionId: string) => {
            send({ type: 'BREAKDOWN_COMPLETE', breakdown, sessionId } as never);
        },
        [send],
    );

    const screenplayComplete = useCallback(
        (scenes: unknown[]) => {
            send({ type: 'SCREENPLAY_COMPLETE', scenes } as never);
        },
        [send],
    );

    const charactersComplete = useCallback(
        (characters: unknown[]) => {
            send({ type: 'CHARACTERS_COMPLETE', characters } as never);
        },
        [send],
    );

    const shotlistComplete = useCallback(
        (shotlist: unknown[]) => {
            send({ type: 'SHOTLIST_COMPLETE', shotlist } as never);
        },
        [send],
    );

    const fail = useCallback(
        (step: StoryPipelineStep, message: string) => {
            send({ type: 'STEP_FAILED', step, error: message } as never);
        },
        [send],
    );

    const cancel = useCallback(() => {
        send({ type: 'CANCEL' } as never);
    }, [send]);

    return {
        step,
        isError,
        isComplete,
        error,
        start,
        breakdownComplete,
        screenplayComplete,
        charactersComplete,
        shotlistComplete,
        fail,
        cancel,
    };
}
