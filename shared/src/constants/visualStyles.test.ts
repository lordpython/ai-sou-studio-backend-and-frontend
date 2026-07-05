import { describe, it, expect } from 'vitest';
import { VISUAL_STYLES, VISUAL_STYLE_ART_MAP, visualStyleToArtStyle } from './visualStyles';
import { IMAGE_STYLE_MODIFIERS, VIDEO_STYLE_MODIFIERS } from './styles';

describe('visualStyleToArtStyle', () => {
    it('maps every VISUAL_STYLES key to a real prompt-modifier entry', () => {
        for (const key of Object.keys(VISUAL_STYLES)) {
            const artStyle = visualStyleToArtStyle(key);
            // The mapped name must exist in BOTH prompt modifier tables,
            // otherwise image/video generation silently falls back to Cinematic.
            expect(IMAGE_STYLE_MODIFIERS[artStyle], `IMAGE_STYLE_MODIFIERS missing "${artStyle}" (from ${key})`).toBeDefined();
            expect(VIDEO_STYLE_MODIFIERS[artStyle], `VIDEO_STYLE_MODIFIERS missing "${artStyle}" (from ${key})`).toBeDefined();
        }
    });

    it('covers every VisualStyleKey in the map (exhaustive)', () => {
        expect(Object.keys(VISUAL_STYLE_ART_MAP).sort()).toEqual(Object.keys(VISUAL_STYLES).sort());
    });

    it('passes through legacy art-style names unchanged', () => {
        expect(visualStyleToArtStyle('Cinematic')).toBe('Cinematic');
        expect(visualStyleToArtStyle('Pop Music Video')).toBe('Pop Music Video');
        expect(visualStyleToArtStyle('Archival Documentary')).toBe('Archival Documentary');
    });

    it('falls back to Cinematic for empty values', () => {
        expect(visualStyleToArtStyle(undefined)).toBe('Cinematic');
        expect(visualStyleToArtStyle(null)).toBe('Cinematic');
        expect(visualStyleToArtStyle('')).toBe('Cinematic');
    });
});
