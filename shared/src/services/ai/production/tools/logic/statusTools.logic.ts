/**
 * Status Tools — Pure Business Logic (Layer A)
 *
 * Extracted from statusTools.ts. Contains no side effects.
 */

import { type ProductionState } from "../../types";

export function buildStatusResult(state: ProductionState): Record<string, unknown> {
    return {
        success: true,
        hasContentPlan: !!state.contentPlan,
        sceneCount: state.contentPlan?.scenes.length || 0,
        totalDuration: state.contentPlan?.totalDuration || 0,
        hasNarration: state.narrationSegments.length > 0,
        narrationCount: state.narrationSegments.length,
        hasVisuals: state.visuals.length > 0,
        visualCount: state.visuals.length,
        hasSFX: !!state.sfxPlan,
        sfxSceneCount: state.sfxPlan?.scenes.length || 0,
        isComplete: state.isComplete,
        errors: state.errors,
    };
}

export function buildMarkCompleteResult(state: ProductionState): Record<string, unknown> {
    return {
        success: true,
        message: "Production marked as complete",
        summary: {
            scenes: state.contentPlan?.scenes.length || 0,
            duration: state.contentPlan?.totalDuration || 0,
            narrations: state.narrationSegments.length,
            visuals: state.visuals.length,
            sfxScenes: state.sfxPlan?.scenes.length || 0,
        },
    };
}
