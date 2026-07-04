/**
 * formatTextWithStyle tests.
 *
 * Locks in the Gemini TTS prompting-guide contract: the synthesis prompt
 * always carries an explicit "TTS the following transcript:" preamble so the
 * model neither rejects the request (PROHIBITED_CONTENT on vague prompts)
 * nor reads the director's notes aloud, and delivery markers are converted
 * out of the spoken text into instructions.
 */

import { describe, it, expect, vi } from 'vitest';

vi.mock('../../ai/apiClient', () => ({
    ai: {},
    API_KEY: 'test-key',
    MODELS: { TTS: 'test-tts-model' },
    withRetry: (fn: () => unknown) => fn(),
}));

vi.mock('../deapiService', () => ({
    generateDeapiQwenTTS: vi.fn(),
    mapLanguageToDeApiFormat: vi.fn(),
    DEAPI_TTS_MODELS: { QWEN3_VOICE_DESIGN: 'qwen3' },
}));

vi.mock('../../tracing', () => ({
    traceAsync: (fn: unknown) => fn,
}));

vi.mock('../../infrastructure/aiLogService', () => ({
    logAICall: vi.fn(),
}));

import { formatTextWithStyle } from './ttsCore';

describe('formatTextWithStyle', () => {
    it('labels the transcript and puts director notes first', () => {
        const result = formatTextWithStyle('The spider waits.', {
            persona: 'A quiet poet',
            emotion: 'hushed, tender',
            pacing: 'slow and flowing',
        });

        expect(result).toContain('TTS the following transcript:\nThe spider waits.');
        expect(result.indexOf('A quiet poet')).toBeLessThan(result.indexOf('TTS the following transcript:'));
    });

    it('adds the synthesis preamble even without a style prompt', () => {
        expect(formatTextWithStyle('The spider waits.'))
            .toBe('TTS the following transcript:\nThe spider waits.');
    });

    it('converts delivery markers out of the spoken transcript', () => {
        const result = formatTextWithStyle('[pause: beat] The spider waits.');
        const transcript = result.split('TTS the following transcript:\n')[1];
        expect(transcript).not.toContain('[pause: beat]');
        expect(transcript).toContain('The spider waits.');
    });
});
