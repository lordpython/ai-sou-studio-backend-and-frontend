/**
 * Shot breakdown schema/normalization tests.
 *
 * Locks in the production-side data contract: LLM output is zod-validated
 * (entries without a usable visual description are dropped, not normalized
 * into placeholder shots), and the audio field `scriptSegment` is guaranteed
 * camera-language-free at creation. `description` stays verbatim — it is the
 * VISUAL field and camera vocabulary is expected there.
 *
 * Exercised through breakSceneIntoShots with an injected fake model, so the
 * real parse → validate → normalize path runs without network access.
 */

import { describe, it, expect } from 'vitest';
import type { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { breakSceneIntoShots } from './shotBreakdownAgent';
import type { ScreenplayScene } from '@/types';

const SCENE: ScreenplayScene = {
    id: 'scene_1',
    sceneNumber: 1,
    heading: 'INT. WEB — NIGHT',
    action: 'A spider weaves silk in the dark.',
    dialogue: [],
    charactersPresent: [],
};

function fakeModel(shots: unknown): ChatGoogleGenerativeAI {
    return {
        invoke: async () => ({ content: '```json\n' + JSON.stringify(shots) + '\n```' }),
    } as unknown as ChatGoogleGenerativeAI;
}

describe('breakSceneIntoShots — schema validation', () => {
    it('drops entries without a usable visual description, keeps the rest', async () => {
        const model = fakeModel([
            { shotType: 'Wide', description: 'short' }, // < 10 chars → dropped
            { shotType: 'Medium', duration: 5, description: 'The camera pushes toward the web glinting in moonlight.' },
            { notAShot: true }, // no description at all → dropped
        ]);

        const shots = await breakSceneIntoShots(SCENE, 'Drama', model);

        expect(shots).toHaveLength(1);
        expect(shots[0]?.description).toContain('glinting in moonlight');
    });

    it('throws when no valid shots survive validation', async () => {
        const model = fakeModel([{ description: 'tiny' }, {}]);
        await expect(breakSceneIntoShots(SCENE, 'Drama', model)).rejects.toThrow(/no valid shots/);
    });

    it('coerces a string duration instead of rejecting the shot', async () => {
        const model = fakeModel([
            { description: 'A long slow reveal of the web at dawn.', duration: '6' },
        ]);

        const shots = await breakSceneIntoShots(SCENE, 'Drama', model);
        expect(shots[0]?.duration).toBe(6);
    });
});

describe('breakSceneIntoShots — visual/audio separation', () => {
    it('keeps camera vocabulary in description (visual field) verbatim', async () => {
        const model = fakeModel([
            {
                description: 'The camera zooms into a close-up of the spider on its web.',
                scriptSegment: 'The spider waits in silence, patient as stone.',
            },
        ]);

        const shots = await breakSceneIntoShots(SCENE, 'Drama', model);
        expect(shots[0]?.description).toContain('camera zooms');
        expect(shots[0]?.scriptSegment).toBe('The spider waits in silence, patient as stone.');
    });

    it('scrubs camera sentences that leak into scriptSegment', async () => {
        const model = fakeModel([
            {
                description: 'A moonlit web in the corner of an abandoned room.',
                scriptSegment: 'Close-up on the spider. She weaves through the night, patient and unseen.',
            },
        ]);

        const shots = await breakSceneIntoShots(SCENE, 'Drama', model);
        expect(shots[0]?.scriptSegment).toBe('She weaves through the night, patient and unseen.');
    });

    it('drops scriptSegment entirely when it is pure camera language', async () => {
        const model = fakeModel([
            {
                description: 'A moonlit web in the corner of an abandoned room.',
                scriptSegment: 'The camera pans across the web. Wide shot of the room.',
            },
        ]);

        const shots = await breakSceneIntoShots(SCENE, 'Drama', model);
        expect(shots[0]?.scriptSegment).toBeUndefined();
    });
});
