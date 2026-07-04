/**
 * Adapters — Bridge legacy callback/store APIs to XState actor events.
 *
 * Phase 3.1 of the XState migration blueprint. These are pure functions used
 * during the coexistence period when callers still pass progress callbacks or
 * read flat Zustand fields. Once all consumers move to actors, these helpers
 * can be deleted.
 */

import type { AnyActorRef, SnapshotFrom } from 'xstate';

import type { ProductionProgress } from '@studio/shared/src/services/ai/production/types';
import type { ProductionEvent } from '@studio/shared/src/services/ai/production/productionApi';
import type { GenerationStage, ExportFormat, ExportQuality } from '@studio/shared/src/types/generation';

import type { generationMachine } from './generationMachine';
import type { exportMachine } from './exportMachine';

// ---------------------------------------------------------------------------
// Callback-to-event adapters
// ---------------------------------------------------------------------------

/**
 * Build a `(progress: ProductionProgress) => void` callback that forwards each
 * progress update as a `PROGRESS_UPDATE` event to the given actor.
 *
 * Use this when wrapping a legacy API that takes an `onProgress` callback so
 * the surrounding machine can react to progress without importing the legacy
 * shape.
 */
export function progressCallbackAdapter(
    actor: Pick<AnyActorRef, 'send'>,
): (progress: ProductionProgress) => void {
    return (progress) => {
        actor.send({ type: 'PROGRESS_UPDATE', progress });
    };
}

/**
 * Translate an SSE `ProductionEvent` into the discriminated event shape the
 * production machine consumes. Returns `null` for events we want to ignore so
 * callers can do `const evt = sseEventToActorEvent(e); if (evt) actor.send(evt)`.
 */
export function sseEventToActorEvent(
    event: ProductionEvent,
): { type: 'EVENT_RECEIVED'; event: ProductionEvent } | { type: 'COMPLETE'; success: boolean; error?: string } | null {
    if (event.isComplete) {
        return {
            type: 'COMPLETE',
            success: event.success !== false,
            error: event.error,
        };
    }
    return { type: 'EVENT_RECEIVED', event };
}

// ---------------------------------------------------------------------------
// XState snapshot -> Zustand shape
// ---------------------------------------------------------------------------

export interface GenerationZustandShape {
    generationStage: GenerationStage;
    isGeneratingImages: boolean;
    isGeneratingMusic: boolean;
    isTranscribing: boolean;
    isPlanning: boolean;
    generationProgress: number;
    generationError: string | null;
}

/**
 * Map a generation machine snapshot to the flat boolean shape currently held
 * in `GenerationSlice`. Callers can spread this into a Zustand `set()` while
 * the migration is in progress so the UI keeps reading the old fields.
 */
export function generationStateToZustandShape(
    snapshot: SnapshotFrom<typeof generationMachine>,
): GenerationZustandShape {
    const stage = mapGenerationStateToStage(snapshot.value);
    return {
        generationStage: stage,
        isTranscribing: stage === 'transcribing',
        isPlanning: stage === 'planning',
        isGeneratingImages: stage === 'generating-images',
        isGeneratingMusic: stage === 'generating-music',
        generationProgress: snapshot.context.progress ?? 0,
        generationError: snapshot.context.error ?? null,
    };
}

function mapGenerationStateToStage(value: SnapshotFrom<typeof generationMachine>['value']): GenerationStage {
    if (typeof value !== 'string') {
        // Hierarchical state (e.g. { generatingImages: 'fetching' }) — collapse to parent key
        const parent = Object.keys(value)[0];
        return mapGenerationStateToStage(parent as SnapshotFrom<typeof generationMachine>['value']);
    }
    switch (value) {
        case 'idle':
        case 'complete':
        case 'error':
            return value;
        case 'transcribing':
            return 'transcribing';
        case 'planning':
            return 'planning';
        case 'generatingImages':
            return 'generating-images';
        case 'generatingMusic':
            return 'generating-music';
        default:
            return 'idle';
    }
}

export interface ExportZustandShape {
    isExporting: boolean;
    exportProgress: number;
    exportError: string | null;
    exportFormat: ExportFormat;
    exportQuality: ExportQuality;
}

/**
 * Map an export machine snapshot to the flat shape currently held in
 * `ExportSlice`.
 */
export function exportStateToZustandShape(
    snapshot: SnapshotFrom<typeof exportMachine>,
): ExportZustandShape {
    const value = snapshot.value;
    const topLevel = typeof value === 'string' ? value : Object.keys(value)[0];

    return {
        isExporting: topLevel === 'exporting',
        exportProgress: snapshot.context.progress ?? 0,
        exportError: snapshot.context.error ?? null,
        exportFormat: snapshot.context.format,
        exportQuality: snapshot.context.quality,
    };
}
