/**
 * Narrator voice design tests.
 *
 * Locks in the casting contract: the prompt lists every prebuilt voice with
 * its vocal character and warns against default epic delivery; parsing
 * validates voice names case-insensitively and rejects incomplete designs
 * so callers fall back to static defaults instead of sending garbage to TTS.
 */

import { describe, it, expect } from 'vitest';
import { buildVoiceDesignPrompt, parseVoiceDesign } from './voiceDesign';
import { TTS_VOICES, VOICE_PERSONALITIES } from '../../media/narratorService/voiceConfig';

describe('buildVoiceDesignPrompt', () => {
    const CTX = { concept: 'A lonely spider weaves art no one sees', genre: 'Artistic short', tone: 'quiet, poetic' };

    it('lists every available voice with its vocal character', () => {
        const prompt = buildVoiceDesignPrompt(CTX);
        for (const [name, character] of Object.entries(VOICE_PERSONALITIES)) {
            expect(prompt).toContain(`${name} — ${character}`);
        }
    });

    it('includes the story context and language', () => {
        const prompt = buildVoiceDesignPrompt(CTX, 'ar');
        expect(prompt).toContain(CTX.concept);
        expect(prompt).toContain(CTX.genre);
        expect(prompt).toContain(CTX.tone);
        expect(prompt).toContain('Narration language: Arabic');
    });

    it('warns against defaulting to epic trailer delivery', () => {
        expect(buildVoiceDesignPrompt(CTX)).toContain('Never default to "epic movie trailer" delivery');
    });
});

describe('parseVoiceDesign', () => {
    const VALID = {
        voiceName: 'Vindemiatrix',
        persona: 'A quiet poet recalling a memory at dusk',
        emotion: 'hushed, tender, wondering',
        pacing: 'slow and flowing, letting images settle',
    };

    it('accepts a valid design and maps it to a StylePrompt', () => {
        const design = parseVoiceDesign(VALID);
        expect(design).toEqual({
            voiceName: TTS_VOICES.VINDEMIATRIX,
            stylePrompt: {
                persona: VALID.persona,
                emotion: VALID.emotion,
                pacing: VALID.pacing,
            },
        });
    });

    it('matches voice names case-insensitively', () => {
        expect(parseVoiceDesign({ ...VALID, voiceName: '  vindemiatrix ' })?.voiceName)
            .toBe(TTS_VOICES.VINDEMIATRIX);
    });

    it('rejects unknown voices', () => {
        expect(parseVoiceDesign({ ...VALID, voiceName: 'MorganFreeman' })).toBeNull();
    });

    it('rejects designs with empty style fields', () => {
        expect(parseVoiceDesign({ ...VALID, persona: '  ' })).toBeNull();
    });
});
