/**
 * generateVoiceoverScripts validation tests.
 *
 * Locks in the camera-language safety contract: scripts that leak filmmaking
 * vocabulary trigger one strict retry, unfixable scripts are scrubbed
 * sentence-level, and scenes with nothing speakable are omitted from the map
 * rather than falling back to visual text. Also verifies the total-failure
 * path still returns an empty map (non-fatal).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInvoke = vi.fn();

vi.mock('@langchain/google-genai', () => ({
    ChatGoogleGenerativeAI: vi.fn().mockImplementation(function (this: any) {
        this.withStructuredOutput = () => ({ invoke: mockInvoke });
    }),
}));

vi.mock('../../ai/apiClient', () => ({
    GEMINI_API_KEY: 'test-key',
    MODELS: { TEXT: 'test-text-model' },
}));

vi.mock('../../media/imageService', () => ({
    generateImageFromPrompt: vi.fn(),
}));

vi.mock('../../prompt/imageStyleGuide', () => ({
    buildImageStyleGuide: vi.fn(),
}));

import { generateVoiceoverScripts } from './stages';
import type { ScreenplayScene } from './schemas';

const SCENES: ScreenplayScene[] = [
    { id: 's1', sceneNumber: 1, heading: 'INT. WEB — NIGHT', action: 'A spider weaves silk.', dialogue: [], charactersPresent: [] },
    { id: 's2', sceneNumber: 2, heading: 'EXT. GARDEN — DAWN', action: 'Dew gathers on the threads.', dialogue: [], charactersPresent: [] },
];

describe('generateVoiceoverScripts — camera-language validation', () => {
    beforeEach(() => {
        mockInvoke.mockReset();
    });

    it('returns clean scripts without retrying', async () => {
        mockInvoke.mockResolvedValueOnce({
            voiceovers: [
                { sceneId: 's1', script: 'In the dark, the spider weaves her silver art.' },
                { sceneId: 's2', script: 'Dawn drapes the threads in trembling light.' },
            ],
        });

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(mockInvoke).toHaveBeenCalledTimes(1);
        expect(map.get('s1')).toContain('silver art');
        expect(map.get('s2')).toContain('trembling light');
    });

    it('retries scenes whose script contains camera language', async () => {
        mockInvoke
            .mockResolvedValueOnce({
                voiceovers: [
                    { sceneId: 's1', script: 'The camera slowly zooms into the web.' },
                    { sceneId: 's2', script: 'Dawn drapes the threads in trembling light.' },
                ],
            })
            .mockResolvedValueOnce({
                voiceovers: [
                    { sceneId: 's1', script: 'Slowly, the web reveals its hidden pattern.' },
                ],
            });

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(mockInvoke).toHaveBeenCalledTimes(2);
        // Retry prompt carries the strict warning
        expect(String(mockInvoke.mock.calls[1]?.[0])).toContain('WARNING:');
        expect(map.get('s1')).toBe('Slowly, the web reveals its hidden pattern.');
        expect(map.get('s2')).toContain('trembling light');
    });

    it('retries scenes missing from the first response', async () => {
        mockInvoke
            .mockResolvedValueOnce({
                voiceovers: [{ sceneId: 's1', script: 'The spider waits in silence.' }],
            })
            .mockResolvedValueOnce({
                voiceovers: [{ sceneId: 's2', script: 'Morning light finds the finished web.' }],
            });

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(map.size).toBe(2);
        expect(map.get('s2')).toBe('Morning light finds the finished web.');
    });

    it('scrubs camera sentences when the retry also fails validation', async () => {
        mockInvoke
            .mockResolvedValueOnce({
                voiceovers: [
                    { sceneId: 's1', script: 'The camera pans across the web. The spider waits in silence.' },
                    { sceneId: 's2', script: 'Dawn drapes the threads in light.' },
                ],
            })
            .mockRejectedValueOnce(new Error('retry quota exceeded'));

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(map.get('s1')).toBe('The spider waits in silence.');
        expect(map.get('s2')).toBe('Dawn drapes the threads in light.');
    });

    it('omits scenes whose script is entirely camera language', async () => {
        mockInvoke
            .mockResolvedValueOnce({
                voiceovers: [
                    { sceneId: 's1', script: 'Close-up on the web. The camera pans across the garden.' },
                    { sceneId: 's2', script: 'Dawn drapes the threads in light.' },
                ],
            })
            .mockRejectedValueOnce(new Error('retry quota exceeded'));

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(map.has('s1')).toBe(false);
        expect(map.get('s2')).toBe('Dawn drapes the threads in light.');
    });

    it('returns an empty map when the first call fails entirely (non-fatal)', async () => {
        mockInvoke.mockRejectedValueOnce(new Error('API down'));

        const map = await generateVoiceoverScripts(SCENES, undefined, 'en');

        expect(map.size).toBe(0);
    });

    it('threads story context into the prompt', async () => {
        mockInvoke.mockResolvedValueOnce({
            voiceovers: [
                { sceneId: 's1', script: 'In the dark, the spider weaves.' },
                { sceneId: 's2', script: 'Dawn arrives softly.' },
            ],
        });

        await generateVoiceoverScripts(SCENES, undefined, 'ar', {
            concept: 'A lonely spider weaves art no one sees',
            tone: 'quiet, poetic',
        });

        const prompt = String(mockInvoke.mock.calls[0]?.[0]);
        expect(prompt).toContain('A lonely spider weaves art no one sees');
        expect(prompt).toContain('Modern Standard Arabic');
    });
});
