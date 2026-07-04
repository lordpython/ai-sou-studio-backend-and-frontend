/**
 * Camera-language guard tests.
 *
 * Locks in that filmmaking vocabulary (English + Arabic) is detected and
 * stripped sentence-by-sentence, while ordinary narration passes untouched.
 * This is the last line of defense that keeps shot descriptions from being
 * spoken aloud by TTS.
 */

import { describe, it, expect } from 'vitest';
import { containsCameraLanguage, removeCameraSentences } from './cameraLanguage';

describe('containsCameraLanguage', () => {
    it.each([
        'The camera slowly zooms into the spider web',
        'The camera tracks the hand across the table',
        'A wide shot of the abandoned house',
        'Extreme close-up on her trembling fingers',
        'Seen from a low angle, the tower looms',
        'The scene fades out as dawn breaks',
        'Cut to the empty hallway',
    ])('detects English camera language: %s', (text) => {
        expect(containsCameraLanguage(text)).toBe(true);
    });

    it.each([
        'لقطة متوسطة من زاوية منخفضة لليد وهي تلمس الخيط',
        'تتحرك الكاميرا ببطء نحو الشبكة',
        'من زاوية عالية نرى العنكبوت',
    ])('detects Arabic camera language: %s', (text) => {
        expect(containsCameraLanguage(text)).toBe(true);
    });

    it.each([
        'A shot rang out in the night',
        'She zooms past on her bicycle',
        'He cut the rope and ran to the door',
        'The spider waits in silence, patient as stone',
        'في الصمت، ينسج العنكبوت خيوطه الفضية',
    ])('ignores ordinary narration: %s', (text) => {
        expect(containsCameraLanguage(text)).toBe(false);
    });

    it('returns false for empty input', () => {
        expect(containsCameraLanguage('')).toBe(false);
    });
});

describe('removeCameraSentences', () => {
    it('drops camera sentences and keeps story sentences', () => {
        const text = 'The camera slowly zooms into the web. Rain falls softly on the silver silk. Cut to the window.';
        expect(removeCameraSentences(text)).toBe('Rain falls softly on the silver silk.');
    });

    it('handles Arabic sentence terminators', () => {
        const text = 'لقطة متوسطة من زاوية منخفضة. ينسج العنكبوت خيوطه في الظلام.';
        expect(removeCameraSentences(text)).toBe('ينسج العنكبوت خيوطه في الظلام.');
    });

    it('returns empty string when every sentence is camera-directed', () => {
        const text = 'The camera pans across the room. Close-up on the door handle.';
        expect(removeCameraSentences(text)).toBe('');
    });

    it('returns clean text unchanged (modulo whitespace)', () => {
        const text = 'The spider waits. Dawn arrives slowly.';
        expect(removeCameraSentences(text)).toBe('The spider waits. Dawn arrives slowly.');
    });

    it('returns empty string for empty input', () => {
        expect(removeCameraSentences('')).toBe('');
    });
});
