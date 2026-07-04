/**
 * Narrator voiceover prompt builder tests.
 *
 * Locks in the narration contract: the narrator speaks TO the audience ABOUT
 * the subject (hook → beats → punchline) and never describes the footage.
 * Camera vocabulary and frame-describing language are banned, story context
 * reaches the LLM, the language rule matches the request, and the strict
 * retry note only appears on retry.
 */

import { describe, it, expect } from 'vitest';
import { buildVoiceoverPrompt, VOICEOVER_CAMERA_BAN } from './voiceoverPrompt';

const SCENES = 'Scene 1 [id: s1]:\nLocation: INT. WEB\nAction: A spider waits.';

describe('buildVoiceoverPrompt', () => {
    it('always includes the narration contract and self-check', () => {
        const prompt = buildVoiceoverPrompt(SCENES);
        expect(prompt).toContain(VOICEOVER_CAMERA_BAN);
        expect(prompt).toContain('SELF-CHECK');
        expect(prompt).toContain('لقطة'); // Arabic camera vocab explicitly banned
        expect(prompt).toContain('"we see"'); // frame-describing framings banned
    });

    it('demands a hook opening and a punchline ending', () => {
        const prompt = buildVoiceoverPrompt(SCENES);
        expect(prompt).toContain('OPEN WITH A HOOK');
        expect(prompt).toContain('LAND A PUNCHLINE');
    });

    it('frames the narrator as speaking about the subject, not the footage', () => {
        const prompt = buildVoiceoverPrompt(SCENES);
        expect(prompt).toContain('speak\ndirectly to the audience about the subject');
        expect(prompt).toContain('do NOT describe it');
    });

    it('threads story context (concept/genre/tone) into the prompt', () => {
        const prompt = buildVoiceoverPrompt(SCENES, 'en', {
            concept: 'A video about the spider',
            genre: 'Documentary',
            tone: 'dramatic, factual',
        });
        expect(prompt).toContain('STORY CONTEXT:');
        expect(prompt).toContain('A video about the spider');
        expect(prompt).toContain('Genre: Documentary');
        expect(prompt).toContain('Tone: dramatic, factual');
    });

    it('omits the story context block when no context is provided', () => {
        expect(buildVoiceoverPrompt(SCENES)).not.toContain('STORY CONTEXT:');
        expect(buildVoiceoverPrompt(SCENES, 'en', {})).not.toContain('STORY CONTEXT:');
    });

    it('uses the Arabic example and language rule for Arabic', () => {
        const prompt = buildVoiceoverPrompt(SCENES, 'ar');
        expect(prompt).toContain('Modern Standard Arabic');
        expect(prompt).toContain('صياد سريع لا يرحم'); // canonical narrator-style example
        // Delivery markers stay in English even for Arabic scripts (Gemini TTS guide)
        expect(prompt).toContain('always write the markers themselves in English');
    });

    it('uses the English example and language rule by default', () => {
        const prompt = buildVoiceoverPrompt(SCENES);
        expect(prompt).toContain('Write the narration in English.');
        expect(prompt).toContain('A swift, merciless hunter.');
    });

    it('adds the strict warning only on retry', () => {
        expect(buildVoiceoverPrompt(SCENES)).not.toContain('WARNING:');
        expect(buildVoiceoverPrompt(SCENES, 'en', undefined, true)).toContain('WARNING:');
    });

    it('embeds the scene descriptions verbatim as beat structure', () => {
        const prompt = buildVoiceoverPrompt(SCENES);
        expect(prompt).toContain(SCENES);
        expect(prompt).toContain('VISUAL BEAT STRUCTURE');
    });
});
