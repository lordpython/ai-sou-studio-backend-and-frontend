/**
 * Content Tools for Production Agent
 *
 * Tools for content planning, narration, validation, and quality control.
 *
 * Refactored: Uses ProductionRepository (Step 1.3) and ToolExecutionContext
 * (Step 1.2) instead of direct store access and global callbacks.
 */

import { tool } from "@langchain/core/tools";
import { agentLogger } from "../../../infrastructure/logger";
import {
    PlanVideoSchema,
    NarrateScenesSchema,
    GenerateVisualsSchema,
    PlanSFXSchema,
    ValidatePlanSchema,
    AdjustTimingSchema,
} from "../types";
import { type ProductionProgress, type ProductionState } from "../types";
import { productionRepository } from "../repositories";
import { type ToolExecutionContext } from "../interfaces";
import {
    generateSessionId,
    isValidSessionId,
    validateContentPlanId
} from "../utils";
import { generateContentPlan, ContentPlannerConfig } from "../../../content/contentPlannerService";
import { narrateAllScenes, NarratorConfig } from "../../../media/narratorService";
import { generateImageFromPrompt, getCharacterSeed } from "../../../media/imageService";
import { generateVideoSFXPlanWithAudio, isSFXAudioAvailable } from "../../../music/sfxService";
import { validateContentPlan, syncDurationsToNarration } from "../../../content/editorService";
import {
    extractVisualStyle,
    injectStyleIntoPrompt,
    type VisualStyle
} from "../../../media/visualConsistencyService";
import {
    fromShotBreakdown,
    serializeStyleGuideAsText,
    type CharacterInput,
    type ExtractedStyleOverride,
} from "../../../prompt/imageStyleGuide";
import { type VideoPurpose } from "../../../../constants";
import { type GeneratedImage, type Scene } from "../../../../types";
import { cloudAutosave } from "../../../cloud/cloudStorageService";
import { getEffectiveLegacyTone } from "../../../content/tripletUtils";
import {
    buildPlanVideoConfig,
    buildPlanVideoResult,
    resolveNarrationLanguage,
    computeEffectiveVeoCount,
    areVisualsComplete,
    buildVisualsResult,
    computeBestScore,
    buildValidationResult,
    canAdjustTiming,
    buildAdjustTimingResult,
    buildErrorResult,
} from "./logic";

const log = agentLogger.child('Production');

/**
 * Global progress callback for scene-level progress reporting.
 * Set by the main agent before execution.
 * @deprecated Use ToolExecutionContext.onProgress instead. Kept for backward compatibility.
 */
let globalProgressCallback: ((progress: ProductionProgress) => void) | null = null;

export function setGlobalProgressCallback(callback: ((progress: ProductionProgress) => void) | null): void {
    globalProgressCallback = callback;
}

export function getGlobalProgressCallback(): ((progress: ProductionProgress) => void) | null {
    return globalProgressCallback;
}

function emitSceneProgress(toolName: string, currentScene: number, totalScenes: number, message: string): void {
    if (globalProgressCallback) {
        const progress = Math.round((currentScene / totalScenes) * 100);
        globalProgressCallback({
            stage: "scene_progress",
            tool: toolName,
            message,
            isComplete: false,
            currentScene,
            totalScenes,
            progress,
            percentage: progress,
        });
    }
}

// --- Plan Video Tool ---

export const planVideoTool = tool(
    async ({ topic, targetDuration, sessionId, style, audience, language, videoPurpose }) => {
        log.info(` Planning video: "${topic}" (${targetDuration}s)`);

        try {
            if (sessionId && !isValidSessionId(sessionId)) {
                return JSON.stringify({
                    success: false,
                    error: `Invalid sessionId: "${sessionId}". Use a valid production session ID.`,
                });
            }

            const config = buildPlanVideoConfig({ topic, targetDuration, sessionId, style, audience, language, videoPurpose });

            const contentPlan = await generateContentPlan(topic, {
                targetDuration,
                targetAudience: audience || "General audience",
                config: config as ContentPlannerConfig,
            });

            const effectiveSessionId = sessionId || generateSessionId();
            const planUpdates: Partial<ProductionState> = {
                contentPlan,
                validation: null,
                isComplete: false,
            };

            if (productionRepository.hasState(effectiveSessionId)) {
                productionRepository.updateState(effectiveSessionId, planUpdates, "plan_video");
            } else {
                await productionRepository.createSession(effectiveSessionId, planUpdates);
            }

            cloudAutosave.initSession(effectiveSessionId).catch(err => {
                log.warn('Cloud autosave init failed (non-fatal):', err);
            });

            return JSON.stringify(buildPlanVideoResult(effectiveSessionId, contentPlan));
        } catch (error) {
            return JSON.stringify(buildErrorResult(error));
        }
    },
    {
        name: "plan_video",
        description: "Generate a video content plan with scenes. The AI decides the optimal number of scenes based on topic, duration, and content requirements. Do NOT specify sceneCount - let the planner decide.",
        schema: PlanVideoSchema,
    }
);

// --- Narrate Scenes Tool ---

export const narrateScenesTool = tool(
    async ({ contentPlanId, language, voiceStyle: _voiceStyle }) => {
        log.info(` Narrating scenes for ${contentPlanId}`);

        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state?.contentPlan) {
            return JSON.stringify({
                success: false,
                error: `Content plan not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        const detectedLanguage = resolveNarrationLanguage(
            language,
            state.contentPlan.scenes[0]?.narrationScript || ''
        );
        log.info(` Auto-detected language: ${detectedLanguage} from narration text`);

        try {
            const narratorConfig: NarratorConfig = {
                language: detectedLanguage || "en",
                videoPurpose: "documentary" as VideoPurpose,
            };

            const segments = await narrateAllScenes(
                state.contentPlan.scenes,
                narratorConfig,
                (sceneIndex: number, totalScenes: number) => {
                    emitSceneProgress(
                        "narrate_scenes",
                        sceneIndex + 1,
                        totalScenes,
                        `Narrating scene ${sceneIndex + 1}/${totalScenes}`
                    );
                },
                contentPlanId
            );

            const syncedPlan = syncDurationsToNarration(state.contentPlan, segments);

            productionRepository.updateState(contentPlanId, {
                contentPlan: syncedPlan,
                narrationSegments: segments,
            }, "narrate_scenes");

            return JSON.stringify({
                success: true,
                segmentCount: segments.length,
                totalDuration: syncedPlan.totalDuration,
                message: `Generated ${segments.length} narration segments (~${syncedPlan.totalDuration}s total)`,
            });
        } catch (error) {
            return JSON.stringify(buildErrorResult(error));
        }
    },
    {
        name: "narrate_scenes",
        description: "Generate voice narration for all scenes in a content plan. Returns audio segments synced to scene timings.",
        schema: NarrateScenesSchema,
    }
);

// --- Generate Visuals Tool ---

const generatingPromises = new Map<string, Promise<string>>();

export const generateVisualsTool = tool(
    async ({ contentPlanId, style, aspectRatio, veoVideoCount = 1 }) => {
        log.info(` Generating visuals for ${contentPlanId} (veoVideoCount: ${veoVideoCount})`);

        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        if (generatingPromises.has(contentPlanId)) {
            log.info(` Joining existing generation for ${contentPlanId}`);
            return generatingPromises.get(contentPlanId)!;
        }

        const task = (async () => {
            const state = productionRepository.getState(contentPlanId);
            if (!state?.contentPlan) {
                return JSON.stringify({
                    success: false,
                    error: `Content plan not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
                });
            }

            const charInputs: CharacterInput[] = (state.contentPlan.characters ?? []).map(c => ({
                name: c.name,
                visualDescription: [c.appearance, c.clothing, c.distinguishingFeatures]
                    .filter(Boolean).join('. '),
                facialTags: c.consistencyKey,
            }));

            function buildScenePrompt(scene: Scene, extractedStyle: VisualStyle | null): { prompt: string; seed?: number } {
                const sceneDescLower = scene.visualDescription.toLowerCase();
                const presentChars = charInputs.filter(c => sceneDescLower.includes(c.name.toLowerCase()));

                if (presentChars.length === 0) {
                    const prompt = extractedStyle
                        ? injectStyleIntoPrompt(scene.visualDescription, extractedStyle)
                        : scene.visualDescription;
                    return { prompt };
                }

                const styleOverride: ExtractedStyleOverride | undefined = extractedStyle
                    ? { colorPalette: extractedStyle.colorPalette, moodKeywords: extractedStyle.moodKeywords }
                    : undefined;

                const guide = fromShotBreakdown(
                    {
                        description: scene.visualDescription,
                        shotType: scene.shotType ?? 'medium',
                        cameraAngle: 'Eye-level',
                        movement: scene.cameraMovement ?? 'static',
                        lighting: scene.lighting ?? 'Natural',
                        emotion: getEffectiveLegacyTone(scene),
                    },
                    presentChars,
                    style ?? 'Cinematic',
                    styleOverride,
                );

                const seed = getCharacterSeed(presentChars[0]!.visualDescription);
                log.info(` Reusing seed ${seed} for character: ${presentChars[0]!.name}`);
                return { prompt: serializeStyleGuideAsText(guide), seed };
            }

            if (areVisualsComplete(state.visuals, state.contentPlan.scenes.length)) {
                log.info(` Visuals already generated for ${contentPlanId}, skipping`);
                return JSON.stringify({
                    success: true,
                    visualCount: state.visuals.length,
                    message: `Visuals already exist (${state.visuals.length})`,
                });
            }

            try {
                const visuals: GeneratedImage[] = state.visuals ? [...state.visuals] : [];
                const totalScenes = state.contentPlan.scenes.length;
                const BATCH_SIZE = 3;
                const effectiveVeoCount = computeEffectiveVeoCount(veoVideoCount, totalScenes);

                let extractedStyle: VisualStyle | null = null;

                if (effectiveVeoCount > 0) {
                    const { generateProfessionalVideo } = await import("../../../media/videoService");

                    for (let sceneIdx = 0; sceneIdx < effectiveVeoCount; sceneIdx++) {
                        const scene = state.contentPlan.scenes[sceneIdx];
                        if (!scene || visuals[sceneIdx]?.imageUrl) continue;

                        log.info(` Generating scene ${sceneIdx + 1}/${effectiveVeoCount} with Veo 3.1`);
                        emitSceneProgress("generate_visuals", sceneIdx + 1, totalScenes, `Generating Veo video: ${scene.name}`);

                        let imageUrl: string;
                        let isVideoScene = false;

                        try {
                            imageUrl = await generateProfessionalVideo(
                                scene.visualDescription,
                                style || "Cinematic",
                                getEffectiveLegacyTone(scene),
                                "", "documentary",
                                (aspectRatio === "9:16" ? "9:16" : "16:9"),
                                8, true,
                                undefined,
                                contentPlanId,
                                sceneIdx
                            );
                            isVideoScene = true;
                            log.info(` Veo 3.1 video generated for scene ${sceneIdx + 1}`);
                        } catch (veoError) {
                            log.warn(` Veo 3.1 failed for scene ${sceneIdx + 1}, falling back to Imagen:`, veoError);
                            const { prompt: fallbackPrompt, seed: fallbackSeed } = buildScenePrompt(scene, extractedStyle);
                            imageUrl = await generateImageFromPrompt(
                                fallbackPrompt,
                                style || "Cinematic",
                                "", aspectRatio || "16:9",
                                false,
                                fallbackSeed,
                                contentPlanId,
                                sceneIdx
                            );
                        }

                        visuals[sceneIdx] = {
                            promptId: scene.id,
                            imageUrl: imageUrl,
                            type: isVideoScene ? "video" : "image",
                        };

                        // Snapshot the accumulator so stored state never aliases the
                        // still-mutating local array
                        productionRepository.updateState(contentPlanId, { visuals: [...visuals] }, "generate_visuals");
                    }
                }

                if (visuals[0]?.imageUrl) {
                    try {
                        log.info(` Extracting visual style from first scene for consistency`);
                        extractedStyle = await extractVisualStyle(visuals[0].imageUrl, contentPlanId);
                        log.info(` Style extracted: ${extractedStyle.colorPalette.join(", ")}`);
                    } catch (styleError) {
                        log.warn(` Style extraction failed, using default prompts:`, styleError);
                    }
                }

                const remainingScenes = state.contentPlan.scenes.slice(effectiveVeoCount);

                for (let batchStart = 0; batchStart < remainingScenes.length; batchStart += BATCH_SIZE) {
                    const batchEnd = Math.min(batchStart + BATCH_SIZE, remainingScenes.length);
                    const batchScenes = remainingScenes.slice(batchStart, batchEnd);

                    log.info(` Processing batch ${Math.floor(batchStart / BATCH_SIZE) + 1}: scenes ${batchStart + effectiveVeoCount + 1}-${batchEnd + effectiveVeoCount}`);
                    emitSceneProgress(
                        "generate_visuals",
                        batchStart + effectiveVeoCount + 1,
                        totalScenes,
                        `Generating visuals batch ${Math.floor(batchStart / BATCH_SIZE) + 1} (scenes ${batchStart + effectiveVeoCount + 1}-${batchEnd + effectiveVeoCount})`
                    );

                    const batchPromises = batchScenes.map(async (scene, localIndex) => {
                        const globalIndex = batchStart + localIndex + effectiveVeoCount;

                        if (visuals[globalIndex]?.imageUrl) {
                            log.info(` Visual for scene ${globalIndex + 1} already exists, skipping.`);
                            return null;
                        }

                        const { prompt: anchoredPrompt, seed: anchoredSeed } = buildScenePrompt(scene, extractedStyle);

                        const imageUrl = await generateImageFromPrompt(
                            anchoredPrompt,
                            style || "Cinematic",
                            "", aspectRatio || "16:9",
                            false,
                            anchoredSeed,
                            contentPlanId,
                            globalIndex
                        );

                        return {
                            index: globalIndex,
                            visual: {
                                promptId: scene.id,
                                imageUrl: imageUrl,
                                type: "image" as const,
                            },
                        };
                    });

                    const batchResults = await Promise.allSettled(batchPromises);

                    for (const result of batchResults) {
                        if (result.status === 'fulfilled' && result.value) {
                            visuals[result.value.index] = result.value.visual;
                        } else if (result.status === 'rejected') {
                            log.error(` Batch visual generation failed:`, result.reason);
                        }
                    }

                    productionRepository.updateState(contentPlanId, { visuals: [...visuals] }, "generate_visuals");
                }

                const successCount = visuals.filter(v => v?.imageUrl).length;

                return JSON.stringify(buildVisualsResult(successCount, totalScenes));
            } catch (error) {
                return JSON.stringify(buildErrorResult(error));
            } finally {
                generatingPromises.delete(contentPlanId);
            }
        })();

        generatingPromises.set(contentPlanId, task);
        return task;
    },
    {
        name: "generate_visuals",
        description: "Generate images/visuals for all scenes in the content plan. This can take a few minutes.",
        schema: GenerateVisualsSchema,
    }
);

// --- Plan SFX Tool ---

export const planSFXTool = tool(
    async ({ contentPlanId, mood: _mood }) => {
        log.info(` Planning SFX for ${contentPlanId}`);

        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state?.contentPlan) {
            return JSON.stringify({
                success: false,
                error: `Content plan not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        try {
            if (!isSFXAudioAvailable()) {
                return JSON.stringify({
                    success: false,
                    error: "SFX service not available (Freesound API key missing)",
                });
            }

            const sfxPlan = await generateVideoSFXPlanWithAudio(state.contentPlan.scenes, "documentary" as VideoPurpose);

            productionRepository.updateState(contentPlanId, { sfxPlan }, "plan_sfx");

            return JSON.stringify({
                success: true,
                sceneCount: sfxPlan.scenes.length,
                message: `Created SFX plan with ${sfxPlan.scenes.length} scene sound effects`,
            });
        } catch (error) {
            return JSON.stringify(buildErrorResult(error));
        }
    },
    {
        name: "plan_sfx",
        description: "Generate ambient sound effects plan for the video based on scene content and mood.",
        schema: PlanSFXSchema,
    }
);

// --- Validate Plan Tool ---

export const validatePlanTool = tool(
    async ({ contentPlanId }) => {
        log.info(` Validating plan ${contentPlanId}`);

        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state?.contentPlan) {
            return JSON.stringify({
                success: false,
                error: `Content plan not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        try {
            const validation = await validateContentPlan(state.contentPlan);

            const bestQualityScore = computeBestScore(validation.score, state.bestQualityScore);

            productionRepository.updateState(contentPlanId, {
                validation,
                qualityScore: validation.score,
                bestQualityScore,
            }, "validate_plan");

            const nextState = productionRepository.getState(contentPlanId) || state;

            return JSON.stringify(buildValidationResult(validation, bestQualityScore, nextState.qualityIterations));
        } catch (error) {
            return JSON.stringify(buildErrorResult(error));
        }
    },
    {
        name: "validate_plan",
        description: "Validate the content plan quality. Returns approval status, score, and suggestions. If score < 80 and iterations < 2, you should call adjust_timing next.",
        schema: ValidatePlanSchema,
    }
);

// --- Adjust Timing Tool ---

export const adjustTimingTool = tool(
    async ({ contentPlanId }) => {
        log.info(` Adjusting timing for ${contentPlanId}`);

        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state?.contentPlan) {
            return JSON.stringify({
                success: false,
                error: `Content plan not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        if (!state.narrationSegments || state.narrationSegments.length === 0) {
            return JSON.stringify({
                success: false,
                error: "No narration segments found. Generate narration first."
            });
        }

        if (!canAdjustTiming(state.qualityIterations)) {
            return JSON.stringify({
                success: false,
                error: `Maximum quality iterations (2) reached. Best score: ${state.bestQualityScore}/100`,
                bestScore: state.bestQualityScore,
            });
        }

        try {
            const syncedPlan = syncDurationsToNarration(state.contentPlan, state.narrationSegments);

            const qualityIterations = state.qualityIterations + 1;
            productionRepository.updateState(contentPlanId, {
                contentPlan: syncedPlan,
                qualityIterations,
            }, "adjust_timing");

            return JSON.stringify(buildAdjustTimingResult(qualityIterations, syncedPlan.totalDuration, syncedPlan.scenes.length));
        } catch (error) {
            return JSON.stringify(buildErrorResult(error));
        }
    },
    {
        name: "adjust_timing",
        description: "Adjust scene timings to match narration audio lengths. Use this when validate_plan returns score < 80 to fix timing mismatches. After calling this, always call validate_plan again. Limited to 2 iterations.",
        schema: AdjustTimingSchema,
    }
);
