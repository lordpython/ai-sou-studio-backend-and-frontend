/**
 * Production Pipeline Machine — Type Correctness & Skeleton Tests
 *
 * Tests verify the most complex machine's type definitions.
 * The actual machine implementation comes last in the migration.
 */

import { describe, it, expect } from 'vitest';
import type {
    ProductionMachineContext,
    ProductionEvent,
    ProductionError,
    SubagentName,
    SubagentResult,
    IntentResult,
    ContentQualityContext,
    ContentQualityEvent,
    SSEClientContext,
    SSEClientEvent,
    SSEClientState,
} from '@studio/shared/src/machines/types';
import { createMockProductionContext, createMockContentQualityContext, createMockSSEClientContext } from '@studio/shared/src/machines/__tests__/testUtils';

describe('Production Pipeline Machine Types', () => {
    describe('Context', () => {
        it('creates a valid default context', () => {
            const ctx = createMockProductionContext();
            expect(ctx.sessionId).toBeNull();
            expect(ctx.completedStages).toEqual([]);
            expect(ctx.iteration).toBe(0);
            expect(ctx.maxIterations).toBe(20);
            expect(ctx.errors).toEqual([]);
            expect(ctx.qualityScore).toBe(0);
        });

        it('tracks completed subagent stages', () => {
            const stages: SubagentName[] = ['import', 'content', 'media', 'enhancement_export'];
            expect(stages).toHaveLength(4);
        });

        it('accumulates production errors', () => {
            const error: ProductionError = {
                stage: 'content',
                message: 'LLM timeout',
                recoverable: true,
                timestamp: Date.now(),
            };
            const ctx = createMockProductionContext({ errors: [error] });
            expect(ctx.errors).toHaveLength(1);
            expect(ctx.errors[0]!.recoverable).toBe(true);
        });
    });

    describe('Events', () => {
        it('covers the full production lifecycle', () => {
            const events: ProductionEvent[] = [
                { type: 'START', userRequest: 'Make a video about AI' },
                { type: 'INTENT_ANALYZED', intent: { requiresImport: false, topic: 'AI' } },
                { type: 'SESSION_CREATED', sessionId: 'sess_1' },
                { type: 'IMPORT_SKIPPED' },
                { type: 'CONTENT_PLAN_CREATED', contentPlan: { title: 'AI', totalDuration: 60, targetAudience: 'general', scenes: [], overallTone: 'professional' } },
                { type: 'NARRATION_COMPLETE', segments: [] },
                { type: 'QUALITY_SCORED', score: 85, suggestions: [] },
                { type: 'QUALITY_PASSED', score: 85 },
                { type: 'CONTENT_COMPLETED', result: { completedStage: 'content' } },
                { type: 'MEDIA_COMPLETED', result: { completedStage: 'media' } },
                { type: 'ENHANCEMENT_EXPORT_COMPLETED', result: { completedStage: 'enhancement_export' } },
                { type: 'CANCEL' },
                { type: 'ITERATION_LIMIT_REACHED' },
            ];
            expect(events).toHaveLength(13);
        });

        it('supports error recovery events', () => {
            const events: ProductionEvent[] = [
                { type: 'STAGE_FAILED', stage: 'media', error: new Error('API timeout') },
                { type: 'TOOL_FAILED', toolName: 'generate_visuals', error: new Error('Rate limited') },
                { type: 'RETRY' },
            ];
            for (const event of events) {
                expect(event.type).toBeDefined();
            }
        });
    });
});

describe('Content Quality Loop Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockContentQualityContext();
        expect(ctx.maxQualityIterations).toBe(2);
        expect(ctx.consecutivePlanVideoCalls).toBe(0);
        expect(ctx.planVideoResult).toBeNull();
    });

    it('tracks quality loop guards', () => {
        const ctx = createMockContentQualityContext({
            qualityScore: 75,
            qualityIterations: 1,
            consecutivePlanVideoCalls: 2,
        });

        const belowThreshold = ctx.qualityScore < 80;
        const iterationsRemaining = ctx.qualityIterations < ctx.maxQualityIterations;
        const stuckDetected = ctx.consecutivePlanVideoCalls >= 3;

        expect(belowThreshold).toBe(true);
        expect(iterationsRemaining).toBe(true);
        expect(stuckDetected).toBe(false);
    });

    it('covers quality loop events', () => {
        const events: ContentQualityEvent[] = [
            { type: 'PLAN_CREATED', contentPlan: { title: 'Test', totalDuration: 60, targetAudience: 'general', scenes: [], overallTone: 'professional' } },
            { type: 'NARRATION_COMPLETE', segments: [] },
            { type: 'VALIDATION_RESULT', result: { approved: false, score: 65, issues: [], suggestions: ['Add more detail'] } },
            { type: 'ADJUST_TIMING' },
            { type: 'TIMING_ADJUSTED', adjustedPlan: { title: 'Test', totalDuration: 55, targetAudience: 'general', scenes: [], overallTone: 'professional' } },
            { type: 'QUALITY_PASSED' },
            { type: 'QUALITY_FAILED', score: 65, suggestions: ['Add more detail'] },
            { type: 'DEDUP_TRIGGERED' },
            { type: 'STUCK_DETECTED' },
            { type: 'MAX_ITERATIONS_REACHED' },
        ];
        expect(events).toHaveLength(10);
    });
});

describe('SSE Client Types', () => {
    it('creates a valid default context', () => {
        const ctx = createMockSSEClientContext();
        expect(ctx.reconnectAttempts).toBe(0);
        expect(ctx.maxReconnectAttempts).toBe(5);
        expect(ctx.pollingAttempts).toBe(0);
        expect(ctx.maxPollingAttempts).toBe(30);
    });

    it('covers SSE lifecycle events', () => {
        const events: SSEClientEvent[] = [
            { type: 'CONNECT', url: 'https://api.example.com/sse' },
            { type: 'CONNECTED' },
            { type: 'EVENT_RECEIVED', data: { progress: 50 } },
            { type: 'COMPLETE' },
            { type: 'DISCONNECTED' },
            { type: 'CONNECTION_ERROR', error: new Error('Connection refused') },
            { type: 'FALLBACK_TO_POLLING' },
            { type: 'POLL_SUCCESS', data: { status: 'encoding' } },
            { type: 'POLL_FAILURE', error: new Error('404') },
            { type: 'MAX_RETRIES_EXCEEDED' },
            { type: 'DISCONNECT' },
        ];
        expect(events).toHaveLength(11);
    });
});
