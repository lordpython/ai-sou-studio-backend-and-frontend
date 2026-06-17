/**
 * Screenplay prompt builder tests.
 *
 * Locks in that the shared image-readiness guidance is injected into every
 * format's screenplay prompt and that the placeholder never leaks as a literal.
 * The `action` line is fed verbatim to the image model, so this guidance is the
 * lever that keeps generated visuals concrete and professional.
 */

import { describe, it, expect } from 'vitest';
import { buildScreenplayPrompt, SCREENPLAY_VISUAL_GUIDANCE } from './prompts';
import type { VideoFormat } from '../../../types';

const ACTS = [
  { title: 'The Setup', emotionalHook: 'curiosity', narrativeBeat: 'introduce the world' },
  { title: 'The Turn', emotionalHook: 'tension', narrativeBeat: 'raise the stakes' },
];

const FORMATS: VideoFormat[] = [
  'youtube-narrator',
  'advertisement',
  'movie-animation',
  'educational',
  'shorts',
  'documentary',
  'music-video',
  'news-politics',
];

describe('buildScreenplayPrompt — visual guidance injection', () => {
  it.each(FORMATS)('injects image-ready action guidance for %s', (formatId) => {
    const prompt = buildScreenplayPrompt(ACTS, { formatId });
    // Guidance present
    expect(prompt).toContain(SCREENPLAY_VISUAL_GUIDANCE);
    // No unresolved placeholder leaked into the final prompt
    expect(prompt).not.toContain('{{visual_guidance}}');
    // Key professional-output instructions survive substitution
    expect(prompt).toContain('rendered directly by an image model');
    expect(prompt).toMatch(/Do NOT bake in on-screen text/);
  });
});
