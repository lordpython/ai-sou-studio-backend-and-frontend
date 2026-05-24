/**
 * Media Tools — Pure Business Logic (Layer A)
 *
 * Extracted from mediaTools.ts. Contains no side effects.
 */

import { type GeneratedImage } from "../../../../../types";
import { buildErrorResult } from "./contentTools.logic";

// ---------------------------------------------------------------------------
// Generate Video — pure logic
// ---------------------------------------------------------------------------

export function buildVisualUpdateForVideo(
    sceneId: string,
    videoUrl: string,
    cachedBlobUrl?: string
): Partial<GeneratedImage> {
    const effectiveUrl = cachedBlobUrl || videoUrl;
    return {
        promptId: sceneId,
        imageUrl: effectiveUrl,
        videoUrl: effectiveUrl,
        type: "video",
        isAnimated: true,
        generatedWithVeo: true,
        cachedBlobUrl,
    };
}

export function buildGenerateVideoResult(
    sceneIndex: number,
    durationSeconds: number,
    useFastModel: boolean
): Record<string, unknown> {
    return {
        success: true,
        sceneIndex,
        duration: durationSeconds || 8,
        model: useFastModel !== false ? "veo-3.1-fast" : "veo-3.1-standard",
        message: `Generated professional cinematic video for scene ${sceneIndex} (${durationSeconds || 8}s) with AI-enhanced prompt`,
    };
}

// ---------------------------------------------------------------------------
// Animate Image — pure logic
// ---------------------------------------------------------------------------

export function isCloudflareBlock(error: unknown): boolean {
    const msg = error instanceof Error ? error.message : String(error);
    return msg.includes('Cloudflare') || msg.includes('blocked') || msg.includes('503');
}

export function buildAnimateFallbackResult(sceneIndex: number, reason: string): Record<string, unknown> {
    return {
        success: true,
        sceneIndex,
        message: `Generated professional cinematic video for scene ${sceneIndex} with AI-enhanced prompt (${reason})`,
        usedVeo: true,
    };
}

export function buildAnimateSuccessResult(sceneIndex: number): Record<string, unknown> {
    return {
        success: true,
        sceneIndex,
        message: `Animated scene ${sceneIndex} successfully`,
    };
}

// ---------------------------------------------------------------------------
// Generate Music — pure logic
// ---------------------------------------------------------------------------

export function resolveMusicDuration(
    requestedDuration: number | undefined,
    stateTotalDuration: number | undefined
): number {
    return requestedDuration || stateTotalDuration || 60;
}

export function buildMusicPrompt(mood: string, style: string, duration: number): string {
    return `Create ${mood} background music in ${style} style for a ${duration} second video.`;
}
