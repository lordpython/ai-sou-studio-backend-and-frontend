/**
 * Story Tools for Production Agent
 *
 * Tools for the step-by-step story mode workflow:
 * breakdown -> screenplay -> characters -> shotlist -> voiceover
 *
 * Refactored: Uses repository interfaces and pure logic functions.
 */

import { z } from "zod";
import { tool } from "@langchain/core/tools";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { agentLogger } from "../../../infrastructure/logger";
import { GEMINI_API_KEY, MODELS } from "../../../ai/apiClient";
import { withAILogging } from "../../../infrastructure/aiLogService";
import { StoryModeSchema, VerifyCharacterConsistencySchema, type StoryModeState } from "../types";
import { productionRepository, storyModeRepository } from "../repositories";
import { verifyCharacterConsistency } from "../../../media/visualConsistencyService";
import { type ScreenplayScene, type CharacterProfile } from "../../../../types";
import { toCharacterInputs } from "../../../prompt/imageStyleGuide";
import { detectLanguage } from "../../../content/languageDetector";
import { loadTemplate, substituteVariables } from "../../../prompt/templateLoader";
import { buildBreakdownPrompt, generateVoiceoverScripts, BreakdownSchema, ScreenplaySchema, SCREENPLAY_VISUAL_GUIDANCE } from "../../storyPipeline";
import {
    detectGenreFromTopic,
    scoreStoryQuality,
    mapScreenplayScenes,
    countActsFromBreakdown,
    extractEmotionalHooks,
    voiceoverMapToRecord,
} from "./logic";

const log = agentLogger.child('Production');

// ---------------------------------------------------------------------------
// Tool: generate_breakdown
// ---------------------------------------------------------------------------

export const generateBreakdownTool = tool(
    async ({ topic, sessionId, targetDuration }) => {
        const id = sessionId || `story_${Date.now()}`;
        log.info(` Generating story breakdown for: ${topic}${targetDuration ? ` (target: ${targetDuration}s)` : ''}`);

        if (!GEMINI_API_KEY) {
            return JSON.stringify({
                success: false,
                error: 'GEMINI_API_KEY is not configured.',
            });
        }

        const model = new ChatGoogleGenerativeAI({
            model: MODELS.TEXT_EXP,
            apiKey: GEMINI_API_KEY,
            temperature: 0.7,
            maxRetries: 2,
        });

        const genre = detectGenreFromTopic(topic);
        const detectedLang = detectLanguage(topic);

        const prompt = buildBreakdownPrompt(topic, {
            formatId: 'movie-animation',
            genre,
            language: detectedLang,
            targetDurationSeconds: targetDuration,
        });

        let breakdown: string;
        let actCount: number;
        try {
            const structuredModel = model.withStructuredOutput(BreakdownSchema);
            const result = await withAILogging(
                id,
                'breakdown',
                MODELS.TEXT_EXP,
                prompt,
                () => structuredModel.invoke(prompt),
                (r) => JSON.stringify(r),
            );
            breakdown = result.acts
                .map((act, i) => `${i + 1}. ${act.title}\n${act.emotionalHook} ${act.narrativeBeat}`)
                .join('\n\n');
            actCount = result.acts.length;
            log.info(' Story breakdown generated');
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            return JSON.stringify({ success: false, error: `Breakdown generation failed: ${msg}` });
        }

        const state: StoryModeState = storyModeRepository.getState(id) || {
            id,
            topic,
            breakdown,
            screenplay: [],
            characters: [],
            shotlist: [],
            currentStep: 'breakdown',
            updatedAt: Date.now(),
        };

        state.topic = topic;
        state.breakdown = breakdown;
        state.genre = genre;
        state.currentStep = 'breakdown';
        state.updatedAt = Date.now();
        storyModeRepository.setState(id, state);

        return JSON.stringify({
            success: true,
            sessionId: id,
            genre,
            actCount,
            message: `Story breakdown created (${genre}, ${actCount} acts). Use sessionId="${id}" for next steps.`,
        });
    },
    {
        name: "generate_breakdown",
        description: "Step 1: Generate a narrative breakdown/outline for the story topic. Returns sessionId and detected genre.",
        schema: StoryModeSchema,
    }
);

// ---------------------------------------------------------------------------
// Tool: create_screenplay
// ---------------------------------------------------------------------------

export const createScreenplayTool = tool(
    async ({ sessionId }) => {
        if (!sessionId) return JSON.stringify({ success: false, error: "sessionId required" });
        const state = storyModeRepository.getState(sessionId);
        if (!state) return JSON.stringify({ success: false, error: "Session not found. Call generate_breakdown first." });

        log.info(` Creating screenplay for: ${sessionId}`);

        const model = new ChatGoogleGenerativeAI({
            model: MODELS.TEXT_EXP,
            apiKey: GEMINI_API_KEY,
            temperature: 0.7,
            maxRetries: 2,
        });

        const isArabicContent = detectLanguage(state.breakdown) === 'ar';
        const genre = state.genre ?? detectGenreFromTopic(state.topic);
        const actCount = countActsFromBreakdown(state.breakdown);
        log.info(` Breakdown has ${actCount} acts -> requesting ${actCount} screenplay scenes`);

        const template = loadTemplate('movie-animation', 'screenplay');
        const prompt = substituteVariables(template, {
            idea: state.topic,
            genre,
            language_instruction: isArabicContent
                ? 'Write the screenplay in Arabic.'
                : 'Write the screenplay in English.',
            research: '',
            references: '',
            breakdown: state.breakdown,
            actCount: String(actCount),
            visual_guidance: SCREENPLAY_VISUAL_GUIDANCE,
        });

        let scenes: ScreenplayScene[];
        try {
            const structuredModel = model.withStructuredOutput(ScreenplaySchema);
            const result = await withAILogging(
                sessionId,
                'screenplay',
                MODELS.TEXT_EXP,
                prompt,
                () => structuredModel.invoke(prompt),
                (r) => JSON.stringify(r),
            );
            scenes = mapScreenplayScenes(result.scenes);
            log.info(` Screenplay generated with ${scenes.length} scenes`);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            return JSON.stringify({ success: false, error: `Screenplay generation failed: ${msg}` });
        }

        state.screenplay = scenes;
        state.currentStep = 'screenplay';
        state.updatedAt = Date.now();
        storyModeRepository.setState(sessionId, state);

        return JSON.stringify({
            success: true,
            sceneCount: scenes.length,
            sceneHeadings: scenes.map(s => s.heading),
            message: `Screenplay created with ${scenes.length} scenes.`,
        });
    },
    {
        name: "create_screenplay",
        description: "Step 2: Transform the breakdown into a formatted screenplay with dialogue.",
        schema: z.object({ sessionId: z.string() }),
    }
);

// ---------------------------------------------------------------------------
// Tool: generate_characters
// ---------------------------------------------------------------------------

export const generateCharactersTool = tool(
    async ({ sessionId }) => {
        if (!sessionId) return JSON.stringify({ success: false, error: "sessionId required" });
        const state = storyModeRepository.getState(sessionId);
        if (!state) return JSON.stringify({ success: false, error: "Session not found" });

        log.info(` Extracting characters for: ${sessionId}`);
        const { extractCharacters, generateAllCharacterReferences } = await import("../../../media/characterService");

        const scriptText = state.screenplay.map(s =>
            `${s.heading}\n${s.action}\n${s.dialogue.map(d => `${d.speaker}: ${d.text}`).join('\n')}`
        ).join('\n\n');

        const characters = await extractCharacters(scriptText, sessionId);
        const charactersWithRefs = await generateAllCharacterReferences(characters, sessionId);

        state.characters = charactersWithRefs;
        state.currentStep = 'characters';
        state.updatedAt = Date.now();
        storyModeRepository.setState(sessionId, state);

        return JSON.stringify({
            success: true,
            characterCount: charactersWithRefs.length,
            characterNames: charactersWithRefs.map(c => c.name),
            hasReferences: charactersWithRefs.filter(c => c.referenceImageUrl).length,
            message: `Extracted ${charactersWithRefs.length} characters with visual references.`,
        });
    },
    {
        name: "generate_characters",
        description: "Step 3: Extract characters from the screenplay and generate consistent visual reference sheets.",
        schema: z.object({ sessionId: z.string() }),
    }
);

// ---------------------------------------------------------------------------
// Tool: generate_shotlist
// ---------------------------------------------------------------------------

export const generateShotlistTool = tool(
    async ({ sessionId }) => {
        if (!sessionId) return JSON.stringify({ success: false, error: "sessionId required" });
        const state = storyModeRepository.getState(sessionId);
        if (!state) return JSON.stringify({ success: false, error: "Session not found" });
        if (!state.screenplay || state.screenplay.length === 0) {
            return JSON.stringify({ success: false, error: "Screenplay is empty. Create screenplay first." });
        }

        log.info(` Generating shotlist for: ${sessionId}`);

        try {
            const { breakAllScenesIntoShots, mapShotsToShotlistEntries } = await import("../../shotBreakdownAgent");

            const genre = state.genre ?? detectGenreFromTopic(state.topic);
            const characterInputs = toCharacterInputs(state.characters);

            const shotBreakdownResult = await breakAllScenesIntoShots(
                state.screenplay,
                genre,
                (sceneIndex, totalScenes) => {
                    log.info(` Shotlist progress: scene ${sceneIndex + 1}/${totalScenes}`);
                },
                sessionId,
                undefined,
                characterInputs,
            );

            const shots = mapShotsToShotlistEntries(shotBreakdownResult.shots);

            const generatedSceneIds = new Set(shots.map(shot => shot.sceneId));
            const failedSceneSet = new Set(shotBreakdownResult.failedSceneIds);
            const failedSceneCount = state.screenplay.filter(
                scene => failedSceneSet.has(scene.id) || !generatedSceneIds.has(scene.id)
            ).length;

            state.shotlist = shots;
            state.currentStep = 'shotlist';
            state.updatedAt = Date.now();
            storyModeRepository.setState(sessionId, state);

            const warning = failedSceneCount > 0
                ? ` ${failedSceneCount} scene(s) failed and should be retried.`
                : '';

            return JSON.stringify({
                success: true,
                shotCount: shots.length,
                genre,
                message: `Generated ${shots.length} shots across ${state.screenplay.length} scenes (genre: ${genre}).${warning}`,
            });
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            return JSON.stringify({ success: false, error: `Shotlist generation failed: ${msg}` });
        }
    },
    {
        name: "generate_shotlist",
        description: "Step 4: Create a detailed shotlist/storyboard from the screenplay and characters.",
        schema: z.object({ sessionId: z.string() }),
    }
);

// ---------------------------------------------------------------------------
// Tool: generate_voiceover
// ---------------------------------------------------------------------------

export const generateVoiceoverTool = tool(
    async ({ sessionId }) => {
        if (!sessionId) return JSON.stringify({ success: false, error: "sessionId required" });
        const state = storyModeRepository.getState(sessionId);
        if (!state) return JSON.stringify({ success: false, error: "Session not found" });
        if (!state.screenplay || state.screenplay.length === 0) {
            return JSON.stringify({ success: false, error: "Screenplay required. Call create_screenplay first." });
        }

        log.info(` Generating voiceover scripts for: ${sessionId} (${state.screenplay.length} scenes)`);

        const language = detectLanguage(state.breakdown) === 'ar' ? 'ar' : 'en';
        const emotionalHooks = extractEmotionalHooks(state.breakdown);

        const voiceoverMap = await generateVoiceoverScripts(
            state.screenplay,
            emotionalHooks.length > 0 ? emotionalHooks : undefined,
            language,
            { concept: state.topic, genre: state.genre },
        );

        state.voiceovers = voiceoverMapToRecord(voiceoverMap);
        state.updatedAt = Date.now();
        storyModeRepository.setState(sessionId, state);

        log.info(` Voiceover scripts generated: ${voiceoverMap.size}/${state.screenplay.length}`);

        return JSON.stringify({
            success: true,
            voiceoverCount: voiceoverMap.size,
            sceneCount: state.screenplay.length,
            language,
            message: `Generated ${voiceoverMap.size} voiceover scripts with delivery markers. Ready for TTS narration.`,
        });
    },
    {
        name: "generate_voiceover",
        description: "Step 4.5: Generate optimized voiceover narration scripts from screenplay scenes, with delivery markers ([pause], [emphasis], [whisper], etc.) for natural TTS speech. Call after generate_shotlist.",
        schema: z.object({ sessionId: z.string() }),
    }
);

// ---------------------------------------------------------------------------
// Tool: validate_story
// ---------------------------------------------------------------------------

export const validateStoryTool = tool(
    async ({ sessionId }) => {
        if (!sessionId) return JSON.stringify({ success: false, error: "sessionId required" });
        const state = storyModeRepository.getState(sessionId);
        if (!state) return JSON.stringify({ success: false, error: "Session not found" });

        const { score, suggestions } = scoreStoryQuality(state);
        const needsImprovement = score < 70;

        return JSON.stringify({
            success: true,
            score,
            needsImprovement,
            canRetry: needsImprovement,
            currentStep: state.currentStep,
            genre: state.genre,
            actCount: (state.breakdown.match(/(?:Act|Chapter|مشهد|الفصل)\s*[0-9\u0660-\u0669]+/gi) || []).length,
            sceneCount: state.screenplay?.length ?? 0,
            suggestions,
            message: needsImprovement
                ? `Quality score: ${score}/100. Issues found — see suggestions.`
                : `Quality score: ${score}/100. Story looks good!`,
        });
    },
    {
        name: "validate_story",
        description: "Check story quality (0–100 score). If score < 70 and canRetry is true, regenerate the step indicated in suggestions. Call after generate_breakdown or create_screenplay.",
        schema: z.object({ sessionId: z.string() }),
    }
);

// ---------------------------------------------------------------------------
// Tool: verify_character_consistency
// ---------------------------------------------------------------------------

export const verifyCharacterConsistencyTool = tool(
    async ({ sessionId, characterName }) => {
        log.info(` Verifying consistency for ${characterName} in session ${sessionId}`);

        const storyState = storyModeRepository.getState(sessionId);
        let profileFound: any = storyState?.characters?.find((c: any) => c.name === characterName);
        let imageUrls: string[] = [];

        if (storyState) {
            imageUrls = storyState.shotlist
                .filter((s: any) => s.imageUrl)
                .map((s: any) => s.imageUrl);
        } else {
            const pState = productionRepository.getState(sessionId);
            if (pState) {
                profileFound = pState.contentPlan?.characters?.find(c => c.name === characterName);
                if (!profileFound) {
                    profileFound = (pState as any).characters?.find((c: any) => c.name === characterName);
                }
                imageUrls = pState.visuals
                    .filter(v => !v.isPlaceholder)
                    .map(v => v.imageUrl);
            }
        }

        if (!profileFound) {
            const availableChars = storyState?.characters?.map((c: any) => c.name).join(", ") ||
                productionRepository.getState(sessionId)?.contentPlan?.characters?.map(c => c.name).join(", ") || "None";
            return JSON.stringify({
                success: false,
                error: `Character "${characterName}" not found. Available: ${availableChars}`
            });
        }

        if (imageUrls.length === 0) {
            return JSON.stringify({
                success: false,
                error: "No generated images found. Generate visuals first."
            });
        }

        const characterToVerify: CharacterProfile = {
            id: profileFound.id || "unknown",
            name: profileFound.name,
            role: profileFound.role || "Character",
            visualDescription: profileFound.visualDescription ||
                `${profileFound.appearance || ""} ${profileFound.clothing || ""}`
        };

        const language = detectLanguage(
            (characterToVerify.visualDescription ?? '') + ' ' + characterToVerify.name
        );

        const report = await verifyCharacterConsistency(imageUrls, characterToVerify, language);

        return JSON.stringify({ success: true, report });
    },
    {
        name: "verify_character_consistency",
        description: "Verifies visual consistency of a character across all generated shots.",
        schema: VerifyCharacterConsistencySchema,
    }
);
