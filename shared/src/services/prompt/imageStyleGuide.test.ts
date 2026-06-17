/**
 * Image Style Guide tests.
 *
 * Guards the cross-scene palette/lighting LOCK contract that the format
 * pipelines depend on: an extracted style (from the anchor frame) must actually
 * override the per-style defaults so every later scene shares one grade. Also
 * covers `fromShotBreakdown` (story pipeline) and `selectSceneSubjects` (the
 * character-continuity bridge).
 */

import { describe, it, expect } from 'vitest';
import {
  buildImageStyleGuide,
  fromShotBreakdown,
  selectSceneSubjects,
  type ExtractedStyleOverride,
} from './imageStyleGuide';

describe('buildImageStyleGuide — style lock overrides', () => {
  it('falls back to per-style defaults when no overrides given', () => {
    const guide = buildImageStyleGuide({ scene: 'a quiet street', style: 'Cinematic' });
    expect(guide.color_palette.length).toBeGreaterThan(0);
    expect(guide.lighting.source).toBeTruthy();
  });

  it('pins color_palette, lighting, textures, and mood when provided', () => {
    const locked = {
      color_palette: ['teal', 'amber', 'charcoal'],
      lighting: { source: 'golden hour', quality: 'consistent' },
      textures: ['35mm film grain'],
      mood: 'tense, foreboding',
    };
    const guide = buildImageStyleGuide({ scene: 'a chase', style: 'Cinematic', ...locked });
    expect(guide.color_palette).toEqual(locked.color_palette);
    expect(guide.lighting).toEqual(locked.lighting);
    expect(guide.textures).toEqual(locked.textures);
    expect(guide.mood).toBe(locked.mood);
  });

  it('produces an identical grade across different scenes when the lock is applied', () => {
    const lock = {
      color_palette: ['muted sepia', 'deep green'],
      lighting: { source: 'overcast diffused', quality: 'consistent' },
    };
    const a = buildImageStyleGuide({ scene: 'scene A', style: 'Cinematic', ...lock });
    const b = buildImageStyleGuide({ scene: 'scene B interior', style: 'Cinematic', ...lock });
    expect(a.color_palette).toEqual(b.color_palette);
    expect(a.lighting).toEqual(b.lighting);
  });
});

describe('fromShotBreakdown — ExtractedStyleOverride application', () => {
  const shot = {
    description: 'Layla walks through the ruins',
    shotType: 'wide',
    cameraAngle: 'Eye-level',
    movement: 'static',
    lighting: 'Natural',
    emotion: 'somber',
  };
  const characters = [
    { name: 'Layla', visualDescription: 'a woman in a red cloak with green eyes' },
  ];

  it('maps extracted palette/lighting/texture/mood onto the guide', () => {
    const extracted: ExtractedStyleOverride = {
      colorPalette: ['rust', 'ash gray'],
      lighting: 'low-angle dusk',
      texture: 'dust haze',
      moodKeywords: ['desolate', 'quiet'],
    };
    const guide = fromShotBreakdown(shot, characters, 'Cinematic', extracted);
    expect(guide.color_palette).toEqual(['rust', 'ash gray']);
    expect(guide.lighting.source).toBe('low-angle dusk');
    expect(guide.textures).toContain('dust haze');
    expect(guide.mood).toBe('desolate, quiet');
  });

  it('places a named character as a centered subject', () => {
    const guide = fromShotBreakdown(shot, characters, 'Cinematic');
    expect(guide.subjects.length).toBe(1);
    expect(guide.subjects[0]?.position).toBe('center');
  });
});

describe('selectSceneSubjects — character continuity bridge', () => {
  const characters = [
    { role: 'lead', displayName: 'Sara', visualDesc: 'short black hair, leather jacket' },
    { role: 'narrator', displayName: 'Narrator', visualDesc: 'n/a' },
    { role: 'support', displayName: 'Omar', visualDesc: 'tall, glasses' },
  ];

  it('includes only characters named in the scene text', () => {
    const subjects = selectSceneSubjects('Sara opens the door', characters);
    expect(subjects).toHaveLength(1);
    expect(subjects[0]?.description).toContain('leather jacket');
  });

  it('never auto-places the narrator and returns empty for unnamed scenes', () => {
    expect(selectSceneSubjects('Narrator speaks over a black screen', characters)).toHaveLength(0);
    expect(selectSceneSubjects('an empty landscape', characters)).toHaveLength(0);
  });
});
