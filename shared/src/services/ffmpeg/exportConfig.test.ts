/**
 * Export Config Tests
 *
 * Covers format-aware transition resolution in mergeExportConfig and the
 * videoPurpose → VideoFormat mapping that drives it. The professional-look
 * goal: ads/shorts get hard cuts, news gets slides, music gets fades, while
 * long-form/narrative content keeps the smooth dissolve default.
 */

import { describe, it, expect } from 'vitest';
import { mergeExportConfig, DEFAULT_EXPORT_CONFIG } from './exportConfig';
import { videoPurposeToFormat } from './formatAssembly';

describe('mergeExportConfig — format-aware transitions', () => {
  it('keeps the dissolve default when no format or transition is provided', () => {
    const merged = mergeExportConfig({ orientation: 'landscape' });
    expect(merged.transitionType).toBe(DEFAULT_EXPORT_CONFIG.transitionType);
    expect(merged.transitionDuration).toBe(DEFAULT_EXPORT_CONFIG.transitionDuration);
  });

  it('derives the transition from formatId when none is set explicitly', () => {
    expect(mergeExportConfig({ formatId: 'advertisement' }).transitionType).toBe('none');
    expect(mergeExportConfig({ formatId: 'shorts' }).transitionType).toBe('none');
    expect(mergeExportConfig({ formatId: 'news-politics' }).transitionType).toBe('slide');
    expect(mergeExportConfig({ formatId: 'music-video' }).transitionType).toBe('fade');
    expect(mergeExportConfig({ formatId: 'documentary' }).transitionType).toBe('dissolve');
  });

  it('derives the transition duration from formatId', () => {
    expect(mergeExportConfig({ formatId: 'advertisement' }).transitionDuration).toBe(0.3);
    expect(mergeExportConfig({ formatId: 'documentary' }).transitionDuration).toBe(1.5);
    expect(mergeExportConfig({ formatId: 'music-video' }).transitionDuration).toBe(0.5);
  });

  it('lets an explicit transitionType win over the format default', () => {
    const merged = mergeExportConfig({ formatId: 'advertisement', transitionType: 'dissolve' });
    expect(merged.transitionType).toBe('dissolve');
  });

  it('lets an explicit transitionDuration win over the format default', () => {
    const merged = mergeExportConfig({ formatId: 'advertisement', transitionDuration: 2 });
    expect(merged.transitionDuration).toBe(2);
  });

  it('honors pre-built assemblyRules over the formatId fallback', () => {
    const merged = mergeExportConfig({
      formatId: 'documentary',
      assemblyRules: {
        formatId: 'documentary',
        aspectRatio: '16:9',
        defaultTransition: 'slide',
        transitionDuration: 0.8,
      },
    });
    expect(merged.transitionType).toBe('slide');
    expect(merged.transitionDuration).toBe(0.8);
  });
});

describe('videoPurposeToFormat', () => {
  it('maps fast-paced purposes to hard-cut formats', () => {
    expect(videoPurposeToFormat('commercial')).toBe('advertisement');
    expect(videoPurposeToFormat('social_short')).toBe('shorts');
  });

  it('maps news, music, documentary, and educational distinctly', () => {
    expect(videoPurposeToFormat('news_report')).toBe('news-politics');
    expect(videoPurposeToFormat('music_video')).toBe('music-video');
    expect(videoPurposeToFormat('lyric_video')).toBe('music-video');
    expect(videoPurposeToFormat('documentary')).toBe('documentary');
    expect(videoPurposeToFormat('educational')).toBe('educational');
  });

  it('maps story genres to the cinematic movie-animation format', () => {
    expect(videoPurposeToFormat('story_drama')).toBe('movie-animation');
    expect(videoPurposeToFormat('story_scifi')).toBe('movie-animation');
  });

  it('falls back to youtube-narrator (dissolve) for narrative/ambiguous purposes', () => {
    expect(videoPurposeToFormat('storytelling')).toBe('youtube-narrator');
    expect(videoPurposeToFormat('horror_mystery')).toBe('youtube-narrator');
    expect(videoPurposeToFormat(undefined)).toBe('youtube-narrator');
  });
});
