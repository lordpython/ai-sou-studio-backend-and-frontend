/**
 * narrateAllShots behavior tests.
 *
 * Locks in the two fixes from the narration-quality audit:
 * 1. TTS style is no longer hardcoded to the 'dramatic' firelight persona —
 *    a story-level styleOverride / videoPurpose / defaultVoice from config
 *    reaches synthesizeSpeech.
 * 2. Visual text (scene action / shot description) is never spoken verbatim:
 *    camera-directed sentences are stripped and all-camera shots are skipped,
 *    while LLM voiceover text keeps its delivery markers for expressive TTS.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSynthesizeSpeech = vi.fn();

vi.mock('./ttsCore', () => ({
    DEFAULT_NARRATOR_CONFIG: {},
    NarratorError: class NarratorError extends Error {},
    synthesizeSpeech: (...args: unknown[]) => mockSynthesizeSpeech(...args),
    synthesizeMultiSpeaker: vi.fn(),
    calculateAudioDuration: vi.fn().mockReturnValue(2.5),
    buildDirectorNote: vi.fn().mockReturnValue(''),
    buildTripletDirectorNote: vi.fn().mockReturnValue(''),
}));

vi.mock('../../ai/apiClient', () => ({
    MODELS: { TTS: 'test-tts-model' },
}));

vi.mock('../../tracing', () => ({
    traceAsync: (fn: unknown) => fn,
}));

vi.mock('../../cloud/cloudStorageService', () => ({
    cloudAutosave: { saveNarration: vi.fn() },
}));

vi.mock('../../infrastructure/aiLogService', () => ({
    logAICall: vi.fn(),
}));

import { narrateAllShots } from './narration';
import type { ShotlistEntry, ScreenplayScene } from '@/types';

const FIRELIGHT_PERSONA = 'A legendary storyteller narrating an epic tale by firelight';

function makeShot(overrides: Partial<ShotlistEntry> = {}): ShotlistEntry {
    return {
        id: 'shot_1',
        sceneId: 'scene_1',
        shotNumber: 1,
        description: 'The camera slowly zooms into the spider web',
        cameraAngle: 'Close-up',
        movement: 'Zoom',
        imageUrl: 'https://example.com/shot.png',
        ...overrides,
    };
}

const SCENES: ScreenplayScene[] = [
    { id: 'scene_1', sceneNumber: 1, heading: 'INT. WEB — NIGHT', action: 'A spider weaves silk in the dark.', dialogue: [], charactersPresent: [] },
];

describe('narrateAllShots — TTS style resolution', () => {
    beforeEach(() => {
        mockSynthesizeSpeech.mockReset();
        mockSynthesizeSpeech.mockResolvedValue(new Blob(['audio'], { type: 'audio/wav' }));
    });

    it('uses the story-level styleOverride instead of the hardcoded firelight persona', async () => {
        const vo = new Map([['scene_1', 'In the dark, the spider weaves her silver art.']]);

        await narrateAllShots(
            [makeShot()], SCENES,
            {
                styleOverride: { persona: 'A quiet poet recalling a memory at dusk', emotion: 'hushed, tender', pacing: 'slow and flowing' },
                defaultVoice: 'Vindemiatrix',
            },
            undefined, undefined, undefined, undefined, vo,
        );

        expect(mockSynthesizeSpeech).toHaveBeenCalledTimes(1);
        const voiceConfig = mockSynthesizeSpeech.mock.calls[0]?.[1];
        expect(voiceConfig.stylePrompt.persona).toBe('A quiet poet recalling a memory at dusk');
        expect(voiceConfig.stylePrompt.persona).not.toContain(FIRELIGHT_PERSONA);
        expect(voiceConfig.voiceName).toBe('Vindemiatrix');
    });

    it('keeps the dramatic profile as fallback when no config is given', async () => {
        const vo = new Map([['scene_1', 'In the dark, the spider weaves.']]);

        await narrateAllShots([makeShot()], SCENES, undefined, undefined, undefined, undefined, undefined, vo);

        const voiceConfig = mockSynthesizeSpeech.mock.calls[0]?.[1];
        expect(voiceConfig.stylePrompt.persona).toBe(FIRELIGHT_PERSONA);
    });

    it('applies the videoPurpose style when no override exists', async () => {
        const vo = new Map([['scene_1', 'In the dark, the spider weaves.']]);

        await narrateAllShots(
            [makeShot()], SCENES,
            { videoPurpose: 'music_video' },
            undefined, undefined, undefined, undefined, vo,
        );

        const voiceConfig = mockSynthesizeSpeech.mock.calls[0]?.[1];
        expect(voiceConfig.stylePrompt.persona).toBe('A cinematic music video narrator');
    });
});

describe('narrateAllShots — narration text safety', () => {
    beforeEach(() => {
        mockSynthesizeSpeech.mockReset();
        mockSynthesizeSpeech.mockResolvedValue(new Blob(['audio'], { type: 'audio/wav' }));
    });

    it('keeps delivery markers in the TTS text but strips them from the stored transcript', async () => {
        const vo = new Map([['scene_1', '[breath] The spider waits [pause: beat] in silence.']]);

        const results = await narrateAllShots(
            [makeShot()], SCENES, undefined, undefined, undefined, undefined, undefined, vo,
        );

        const ttsText = mockSynthesizeSpeech.mock.calls[0]?.[0];
        expect(ttsText).toContain('[pause: beat]');
        expect(results[0]?.text).not.toContain('[pause: beat]');
        expect(results[0]?.text).toContain('The spider waits');
    });

    it('never speaks camera-directed fallback text verbatim', async () => {
        // No voiceover map, no scriptSegment → falls back to scene action,
        // which mixes camera language with story text.
        const scenes: ScreenplayScene[] = [
            { id: 'scene_1', sceneNumber: 1, heading: 'INT. WEB', action: 'The camera slowly zooms into the web. Rain falls softly on the silver silk.', dialogue: [], charactersPresent: [] },
        ];

        await narrateAllShots([makeShot()], scenes, undefined, undefined, undefined, undefined, undefined, undefined);

        const ttsText = String(mockSynthesizeSpeech.mock.calls[0]?.[0]);
        expect(ttsText).not.toMatch(/camera/i);
        expect(ttsText).toContain('Rain falls softly');
    });

    it('skips shots whose only text is camera directions', async () => {
        const scenes: ScreenplayScene[] = [
            { id: 'scene_1', sceneNumber: 1, heading: 'INT. WEB', action: 'The camera pans across the room.', dialogue: [], charactersPresent: [] },
        ];
        // Shot description is also pure camera language (the default fixture).
        const results = await narrateAllShots(
            [makeShot()], scenes, undefined, undefined, undefined, undefined, undefined, undefined,
        );

        expect(mockSynthesizeSpeech).not.toHaveBeenCalled();
        expect(results).toEqual([]);
    });

    it('scrubs camera sentences that leak into scriptSegment', async () => {
        const shot = makeShot({
            scriptSegment: 'Close-up on the spider. She weaves through the night, patient and unseen.',
        });

        await narrateAllShots([shot], SCENES, undefined, undefined, undefined, undefined, undefined, undefined);

        const ttsText = String(mockSynthesizeSpeech.mock.calls[0]?.[0]);
        expect(ttsText).not.toMatch(/close-up/i);
        expect(ttsText).toContain('She weaves through the night');
    });
});
