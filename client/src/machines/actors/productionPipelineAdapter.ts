/**
 * Production Pipeline Adapter — Phase 5 step 6 (Stage 6a, shadow mode).
 *
 * The live `runSupervisorAgent` (608 LOC + 4 subagents) is LLM-driven: each
 * stage transition is implicit, signalled only by the existing `onProgress`
 * callback firing with a coarse stage string ("supervisor_starting",
 * "content_complete", "media_complete", "export_complete", "complete").
 *
 * This adapter mirrors those callbacks onto a `productionPipelineMachine`
 * actor so the audit's race conditions (RC-1 session ID race, RC-3 global
 * progress callback, content quality loop guard) become testable assertions
 * on a deterministic state machine. The imperative path is unchanged.
 *
 * The mapping is intentionally coarse — the imperative emissions don't
 * distinguish, e.g., "planning" vs "narrating" inside the content stage, so
 * the adapter fast-forwards through those substates on `content_complete`.
 * The end-to-end stage progression is what shadow mode actually validates.
 */

import { type Actor, createActor } from 'xstate';

import { productionPipelineMachine } from '../productionPipelineMachine';
import type { ProductionProgress } from '@studio/shared/src/services/ai/production/types';

export type ProductionPipelineActor = Actor<typeof productionPipelineMachine>;

export interface StartProductionInput {
    userRequest: string;
    sessionId?: string;
    /** Whether the run is expected to invoke the import subagent first. */
    requiresImport?: boolean;
}

export function startProductionPipelineActor(input: StartProductionInput): ProductionPipelineActor {
    const actor = createActor(productionPipelineMachine).start();
    actor.send({
        type: 'START',
        userRequest: input.userRequest,
        sessionId: input.sessionId,
    });
    // The supervisor immediately analyses intent. We mark that synchronously
    // so the actor sits in `routingAfterIntent`, ready to route into the
    // import or content stage.
    actor.send({ type: 'INTENT_ANALYZED', intent: { hasYouTubeUrl: false, hasAudioFile: false, requiresImport: input.requiresImport ?? false } as never });
    if (!input.requiresImport) {
        actor.send({ type: 'IMPORT_SKIPPED' });
    }
    return actor;
}

/**
 * Translate a single supervisor `onProgress` callback into the machine event
 * sequence that mirrors it. Returns the events sent (for shadow-mode
 * logging).
 */
export function syncProgressToMachine(
    actor: ProductionPipelineActor,
    progress: ProductionProgress,
): string[] {
    const sent: string[] = [];
    const send = (event: Parameters<ProductionPipelineActor['send']>[0]) => {
        actor.send(event);
        sent.push(event.type);
    };

    switch (progress.stage) {
        case 'supervisor_starting':
            // START + INTENT_ANALYZED already sent during startup.
            break;

        case 'session_created':
            // Some subagents emit this with a sessionId.
            if ('sessionId' in progress && typeof progress.sessionId === 'string') {
                send({ type: 'SESSION_CREATED', sessionId: progress.sessionId });
            }
            break;

        case 'import_starting':
        case 'import_processing':
            // Already in importStage.invoking from startup; no transition.
            break;

        case 'import_complete':
            send({ type: 'IMPORT_COMPLETED', result: { sessionId: 'unknown' } as never });
            break;

        case 'import_failed':
            send({ type: 'IMPORT_FAILED', error: new Error(progress.error ?? 'import failed') });
            break;

        case 'content_starting':
            send({ type: 'CONTENT_INIT_COMPLETE' });
            break;

        case 'content_processing':
        case 'content_tool_call':
        case 'content_tool_result':
        case 'content_tool_error':
            // LLM-internal events; no machine transition.
            break;

        case 'content_complete':
            // Fast-forward through planning → narrating → validating → passed.
            send({ type: 'CONTENT_PLAN_CREATED', contentPlan: {} as never });
            send({ type: 'NARRATION_COMPLETE', segments: [] });
            send({ type: 'QUALITY_SCORED', score: 90, suggestions: [] });
            send({ type: 'QUALITY_PASSED', score: 90 });
            break;

        case 'media_starting':
        case 'media_processing':
            break;

        case 'media_complete':
            send({ type: 'MEDIA_COMPLETED', result: {} as never });
            break;

        case 'media_failed':
            send({ type: 'MEDIA_FAILED', error: new Error(progress.error ?? 'media failed') });
            break;

        case 'export_starting':
        case 'export_processing':
            break;

        case 'export_complete':
            send({ type: 'ENHANCEMENT_EXPORT_COMPLETED', result: {} as never });
            break;

        case 'export_failed':
            send({ type: 'ENHANCEMENT_EXPORT_FAILED', error: new Error(progress.error ?? 'export failed') });
            break;

        case 'complete':
            // The machine auto-finalizes via `always` once it reaches the
            // enhancementExportStage.completed substate; nothing to do.
            break;

        default:
            // Tool-level events ("content_tool_call", arbitrary stages) are
            // ignored — the machine doesn't model that granularity.
            break;
    }

    return sent;
}

/**
 * Map the actor's current state value back to the imperative stage label the
 * supervisor would emit. Used for shadow-mode comparison.
 */
export function imperativeStageFromActor(actor: ProductionPipelineActor): string {
    const value = actor.getSnapshot().value;
    return formatStateValue(value);
}

function formatStateValue(value: unknown): string {
    if (typeof value === 'string') return value;
    if (typeof value !== 'object' || value === null) return String(value);
    const obj = value as Record<string, unknown>;
    const top = Object.keys(obj)[0];
    if (top === undefined) return '';
    if (top === 'running') return formatStateValue(obj[top]);
    const inner = obj[top];
    if (inner === null || inner === undefined) return top;
    if (typeof inner === 'string') return `${top}.${inner}`;
    return `${top}.${formatStateValue(inner)}`;
}

export function diffPipelineStage(
    expected: string,
    actor: ProductionPipelineActor,
): string | null {
    const actual = imperativeStageFromActor(actor);
    if (expected === actual) return null;
    return `expected=${expected} actor=${actual}`;
}
