/**
 * Story Pipeline — Narrator voice design
 *
 * One LLM call, after breakdown, that casts the narrator for THIS story:
 * picks a TTS voice from the Gemini prebuilt set and writes a concise
 * persona/emotion/pacing style prompt matched to the story's tone.
 *
 * Replaces the one-size-fits-all "legendary storyteller by firelight"
 * default. Per the Gemini TTS prompting guide: the voice and the written
 * direction must agree, and a few vivid directions outperform many strict
 * rules — so the output is deliberately compact.
 *
 * Failure is non-fatal: callers fall back to the existing static style maps.
 */

import { z } from "zod";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { GEMINI_API_KEY, MODELS } from "../../ai/apiClient";
import { agentLogger } from "../../infrastructure/logger";
import {
    TTS_VOICES,
    VOICE_PERSONALITIES,
    type TTSVoice,
    type StylePrompt,
} from "../../media/narratorService/voiceConfig";

const log = agentLogger.child('VoiceDesign');

export interface VoiceDesignStoryContext {
    /** The original story idea/concept as the user expressed it */
    concept?: string;
    /** Genre label (e.g. 'Drama', 'Artistic short') */
    genre?: string;
    /** Overall tonal register (e.g. 'quiet, poetic, contemplative') */
    tone?: string;
}

export interface NarratorVoiceDesign {
    voiceName: TTSVoice;
    stylePrompt: StylePrompt;
}

export const VoiceDesignSchema = z.object({
    voiceName: z.string().describe("Exactly one voice name from the AVAILABLE VOICES list"),
    persona: z.string().describe("One vivid sentence: who is speaking (identity + archetype)"),
    emotion: z.string().describe("3-5 adjectives capturing the delivery style"),
    pacing: z.string().describe("One sentence on tempo and rhythm"),
});

export function buildVoiceDesignPrompt(
    storyContext: VoiceDesignStoryContext,
    language?: 'ar' | 'en',
): string {
    const voiceList = Object.entries(VOICE_PERSONALITIES)
        .map(([name, character]) => `${name} — ${character}`)
        .join('\n');

    const contextLines = [
        storyContext.concept?.trim() && `Concept: ${storyContext.concept.trim()}`,
        storyContext.genre?.trim() && `Genre: ${storyContext.genre.trim()}`,
        storyContext.tone?.trim() && `Tone: ${storyContext.tone.trim()}`,
        `Narration language: ${language === 'ar' ? 'Arabic' : 'English'}`,
    ].filter(Boolean).join('\n');

    return `You are a voice casting director choosing the narrator for a short video.
The narrator speaks directly to the audience about the subject — like a
nature-documentary narrator or a master storyteller, never like someone
describing pictures.

STORY:
${contextLines}

AVAILABLE VOICES (name — vocal character):
${voiceList}

Design the narrator to MATCH THIS STORY's emotional register. A documentary
about a predator needs a gripping, authoritative documentary narrator; a quiet,
poetic, artistic story needs an intimate, hushed narrator; only a genuinely
epic tale gets a powerful one. Never default to "epic movie trailer" delivery.

Choose a voiceName whose vocal character reinforces the persona (e.g. a breathy
voice for intimacy, a warm voice for comfort, a gravelly voice for grit) — the
voice and the direction must agree.

Keep the direction concise: a few evocative sentences perform better than many
strict rules.`;
}

/**
 * Validate raw LLM output into a NarratorVoiceDesign.
 * Voice names are matched case-insensitively against the prebuilt set;
 * unknown voices reject the whole design (callers fall back to defaults).
 */
export function parseVoiceDesign(raw: z.infer<typeof VoiceDesignSchema>): NarratorVoiceDesign | null {
    const requested = raw.voiceName.trim().toLowerCase();
    const voiceName = Object.values(TTS_VOICES).find(v => v.toLowerCase() === requested);
    if (!voiceName) {
        log.warn(`Voice design returned unknown voice "${raw.voiceName}" — falling back to defaults`);
        return null;
    }

    const persona = raw.persona.trim();
    const emotion = raw.emotion.trim();
    const pacing = raw.pacing.trim();
    if (!persona || !emotion || !pacing) {
        log.warn('Voice design returned empty style fields — falling back to defaults');
        return null;
    }

    return {
        voiceName,
        stylePrompt: { persona, emotion, pacing },
    };
}

/**
 * Cast the narrator for a story. Returns null on any failure so callers
 * keep the existing static-map behavior.
 */
export async function designNarratorVoice(
    storyContext: VoiceDesignStoryContext,
    language?: 'ar' | 'en',
): Promise<NarratorVoiceDesign | null> {
    if (!storyContext.concept?.trim() && !storyContext.genre?.trim() && !storyContext.tone?.trim()) {
        log.debug('No story context available for voice design — using defaults');
        return null;
    }

    try {
        const model = new ChatGoogleGenerativeAI({
            model: MODELS.TEXT,
            apiKey: GEMINI_API_KEY,
            temperature: 0.7,
        }).withStructuredOutput(VoiceDesignSchema);

        const result = await model.invoke(buildVoiceDesignPrompt(storyContext, language));
        const design = parseVoiceDesign(result);
        if (design) {
            log.info(`Narrator cast: ${design.voiceName} — "${design.stylePrompt.persona}"`);
        }
        return design;
    } catch (error) {
        log.warn('Voice design failed (non-fatal, using default narrator style)', error);
        return null;
    }
}
