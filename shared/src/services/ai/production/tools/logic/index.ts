/**
 * Logic layer barrel export
 */
export {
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
} from "./contentTools.logic";

export {
    buildVisualUpdateForVideo,
    buildGenerateVideoResult,
    isCloudflareBlock,
    buildAnimateFallbackResult,
    buildAnimateSuccessResult,
    resolveMusicDuration,
    buildMusicPrompt,
} from "./mediaTools.logic";

export {
    buildStatusResult,
    buildMarkCompleteResult,
} from "./statusTools.logic";

export {
    stripMarkdown,
    isSceneHeading,
    sanitizeDialogue,
    detectGenreFromTopic,
    scoreStoryQuality,
    mapScreenplayScenes,
    countActsFromBreakdown,
    extractEmotionalHooks,
    voiceoverMapToRecord,
} from "./storyTools.logic";
