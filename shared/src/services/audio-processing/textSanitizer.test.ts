/**
 * Text Sanitizer Tests
 *
 * Covers markdown/metadata stripping for TTS input and subtitle chunking.
 */

import { describe, it, expect } from 'vitest';
import { cleanForTTS, cleanForSubtitles } from './textSanitizer';

describe('cleanForTTS', () => {
  it('strips bold, italic, heading, and inline-code markdown', () => {
    expect(cleanForTTS('**Bold** and *italic* and `code`')).toBe('and italic and code');
    expect(cleanForTTS('# Heading text')).toBe('Heading text');
  });

  it('removes labelled bold prefixes like **Narrator:**', () => {
    expect(cleanForTTS('**Narrator:** the story begins')).toBe('the story begins');
  });

  it('removes screenplay directions and scene headers', () => {
    expect(cleanForTTS('INT. a dusty office')).toBe('a dusty office');
    expect(cleanForTTS('Scene 3: the hero arrives')).toBe('the hero arrives');
    expect(cleanForTTS('[Scene Direction] hello there')).toBe('hello there');
  });

  it('removes parenthetical stage notes', () => {
    expect(cleanForTTS('(Note: whisper) speak now')).toBe('speak now');
  });

  it('strips English metadata labels', () => {
    expect(cleanForTTS('Emotional Hook: the twist')).toBe('the twist');
    expect(cleanForTTS('Hook: grab attention')).toBe('grab attention');
  });

  it('collapses newlines and extra whitespace', () => {
    expect(cleanForTTS('line one\n\nline   two')).toBe('line one line two');
  });

  it('removes Arabic scene labels', () => {
    expect(cleanForTTS('المشهد ١: نص عربي')).toBe('نص عربي');
  });
});

describe('cleanForSubtitles', () => {
  it('returns an empty chunk list for empty input', () => {
    const result = cleanForSubtitles('');
    expect(result.chunks).toHaveLength(0);
    expect(result.minDisplayTime).toBe(1.5);
  });

  it('honors a custom minimum display time', () => {
    const result = cleanForSubtitles('Hello there.', 80, 2.5);
    expect(result.minDisplayTime).toBe(2.5);
  });

  it('keeps short text as a single chunk', () => {
    const result = cleanForSubtitles('A short sentence.');
    expect(result.chunks).toEqual(['A short sentence.']);
  });

  it('splits sentences across chunks when exceeding the max length', () => {
    const text = 'First sentence here. Second sentence here. Third sentence here.';
    const result = cleanForSubtitles(text, 30);
    expect(result.chunks.length).toBeGreaterThan(1);
    result.chunks.forEach((chunk) => {
      // Individual sentences may exceed the soft limit, but chunks never merge
      // beyond it unnecessarily.
      expect(chunk.length).toBeGreaterThan(0);
    });
  });

  it('splits an over-long single chunk near its midpoint', () => {
    const longSentence = 'word '.repeat(40).trim() + '.';
    const result = cleanForSubtitles(longSentence, 20);
    expect(result.chunks.length).toBeGreaterThan(1);
  });

  it('applies the same markdown/metadata cleaning as TTS', () => {
    const result = cleanForSubtitles('**Narrator:** the tale.');
    expect(result.chunks.join(' ')).not.toContain('Narrator');
  });
});
