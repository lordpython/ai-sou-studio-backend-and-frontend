/**
 * stageProgress.tsx
 * Shared helpers for staged "progress" loading screens (breakdown, storyboard).
 * Centralizes the status-derivation logic and the status icon so each screen
 * only owns its layout.
 */

import React from 'react';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react';

export type StageStatus = 'complete' | 'processing' | 'pending';

/** Index of a stage id within an ordered list of stages. */
export const getStageIndex = <T extends string>(
    stages: ReadonlyArray<{ id: T }>,
    stage: T,
): number => stages.findIndex(s => s.id === stage);

/**
 * Derive a stage's status from its position relative to the current stage.
 * When `isComplete` is set every stage reports as complete.
 */
export const getStageStatus = (
    index: number,
    currentIndex: number,
    isComplete: boolean,
): StageStatus => {
    if (isComplete) return 'complete';
    if (index < currentIndex) return 'complete';
    if (index === currentIndex) return 'processing';
    return 'pending';
};

interface StageStatusIconProps {
    status: StageStatus;
    /** Tailwind size classes, e.g. 'w-5 h-5'. */
    sizeClass?: string;
}

/** Renders the check / spinner / empty-circle icon for a given stage status. */
export const StageStatusIcon: React.FC<StageStatusIconProps> = ({
    status,
    sizeClass = 'w-5 h-5',
}) => {
    if (status === 'complete') {
        return <CheckCircle2 className={`${sizeClass} text-blue-400`} />;
    }
    if (status === 'processing') {
        return <Loader2 className={`${sizeClass} text-zinc-400 animate-spin`} />;
    }
    return <Circle className={`${sizeClass} text-zinc-700`} />;
};
