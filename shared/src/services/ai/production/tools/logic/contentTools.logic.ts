/**
 * Content Tools — Pure Business Logic (Layer A)
 *
 * Extracted from contentTools.ts. Contains no side effects:
 * no store access, no API calls, no global state.
 */

import { type ContentPlan } from "../../../../../types";
import { type ValidationResult } from "../../../../../types";
import { detectLanguageFromText } from "../../utils";

// ---------------------------------------------------------------------------
// Plan Video — pure logic
// ---------------------------------------------------------------------------

export interface PlanVideoInput {
    topic: string;
    targetDuration: number;
    sessionId?: string;
    style?: string;
    audience?: string;
    language?: string;
    videoPurpose?: string;
}

export interface PlanVideoConfig {
    videoPurpose: string;
    visualStyle: string;
    language: string;
}

export function buildPlanVideoConfig(input: PlanVideoInput): PlanVideoConfig {
    return {
        videoPurpose: input.videoPurpose || "documentary",
        visualStyle: input.style || "Cinematic",
        language: input.language || "en",
    };
}

export function buildPlanVideoResult(
    sessionId: string,
    contentPlan: ContentPlan
): Record<string, unknown> {
    return {
        success: true,
        sessionId,
        sceneCount: contentPlan.scenes.length,
        totalDuration: contentPlan.totalDuration,
        scenes: contentPlan.scenes.map((s: { name: string; duration: number }) => ({
            name: s.name,
            duration: s.duration,
        })),
        message: `Created content plan with ${contentPlan.scenes.length} scenes (~${contentPlan.totalDuration}s total). IMPORTANT: Use sessionId="${sessionId}" as contentPlanId for all subsequent tool calls (narrate_scenes, generate_visuals, validate_plan, etc.)`,
    };
}

// ---------------------------------------------------------------------------
// Narrate Scenes — pure logic
// ---------------------------------------------------------------------------

export interface NarrateScenesInput {
    contentPlanId: string;
    language?: string;
    voiceStyle?: string;
}

export function resolveNarrationLanguage(
    language: string | undefined,
    fallbackText: string
): string {
    if (!language || language === 'auto') {
        return detectLanguageFromText(fallbackText);
    }
    return language;
}

// ---------------------------------------------------------------------------
// Generate Visuals — pure logic
// ---------------------------------------------------------------------------

export interface GenerateVisualsInput {
    contentPlanId: string;
    style?: string;
    aspectRatio?: string;
    veoVideoCount?: number;
}

export function computeEffectiveVeoCount(veoVideoCount: number, totalScenes: number): number {
    return Math.min(Math.max(0, veoVideoCount), 5, totalScenes);
}

export function areVisualsComplete(
    visuals: { imageUrl: string }[],
    totalScenes: number
): boolean {
    return visuals.length >= totalScenes && visuals.every(v => v.imageUrl);
}

export function buildVisualsResult(successCount: number, totalScenes: number): Record<string, unknown> {
    return {
        success: true,
        visualCount: successCount,
        message: `Generated ${successCount}/${totalScenes} visuals using parallel batching`,
    };
}

// ---------------------------------------------------------------------------
// Validate Plan — pure logic
// ---------------------------------------------------------------------------

export function computeBestScore(currentScore: number, previousBest: number): number {
    return currentScore > previousBest ? currentScore : previousBest;
}

export function buildValidationResult(
    validation: ValidationResult,
    bestQualityScore: number,
    qualityIterations: number
): Record<string, unknown> {
    const needsImprovement = validation.score < 80;
    const canRetry = qualityIterations < 2;

    return {
        success: true,
        approved: validation.approved,
        score: validation.score,
        bestScore: bestQualityScore,
        iterations: qualityIterations,
        needsImprovement,
        canRetry,
        issues: validation.issues,
        suggestions: validation.suggestions,
        message: validation.approved
            ? `Plan approved with score ${validation.score}/100 (best: ${bestQualityScore}/100)`
            : `Plan needs improvement. Score: ${validation.score}/100 (best: ${bestQualityScore}/100). ${canRetry ? 'Can retry quality improvement.' : 'Max retries reached.'}`,
    };
}

// ---------------------------------------------------------------------------
// Adjust Timing — pure logic
// ---------------------------------------------------------------------------

export function canAdjustTiming(qualityIterations: number): boolean {
    return qualityIterations < 2;
}

export function buildAdjustTimingResult(
    iteration: number,
    totalDuration: number,
    sceneCount: number
): Record<string, unknown> {
    return {
        success: true,
        iteration,
        totalDuration,
        sceneCount,
        message: `Adjusted timing to match narration (iteration ${iteration}/2). Total duration: ${totalDuration}s. Call validate_plan again to check improvement.`,
    };
}

// ---------------------------------------------------------------------------
// Shared — build error response
// ---------------------------------------------------------------------------

export function buildErrorResult(error: unknown): Record<string, unknown> {
    return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
    };
}
