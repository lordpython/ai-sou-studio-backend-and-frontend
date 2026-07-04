/**
 * FallbackProcessor Tests
 *
 * Covers text-based prompt extraction, basic storyboard generation,
 * notification callbacks, and fallback metrics tracking.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FallbackProcessor } from './fallbackProcessor';
import type { FallbackNotification } from './types';

describe('FallbackProcessor.extractPromptsFromText', () => {
  let processor: FallbackProcessor;
  beforeEach(() => { processor = new FallbackProcessor(); });

  it('returns an empty result for empty or non-string input', () => {
    const empty = processor.extractPromptsFromText('');
    expect(empty.prompts).toHaveLength(0);
    expect(empty.confidence).toBe(0);
    // @ts-expect-error deliberately passing a non-string
    expect(processor.extractPromptsFromText(null).prompts).toHaveLength(0);
  });

  it('extracts visual prompts from descriptive sentences', () => {
    const content =
      'Scene: a beautiful sunrise over rolling green hills with soft golden light.';
    const result = processor.extractPromptsFromText(content);
    expect(result.prompts.length).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('captures emotional content when present', () => {
    const content =
      'Mood: melancholic and reflective throughout the whole dramatic sequence of events.';
    const result = processor.extractPromptsFromText(content);
    expect(result.emotionalContent.length).toBeGreaterThan(0);
  });

  it('falls back to visual-looking sentences when no patterns match directly', () => {
    const content =
      'The mountain landscape stretched far into the distance. Birds flew overhead calmly.';
    const result = processor.extractPromptsFromText(content);
    expect(result.prompts.length).toBeGreaterThan(0);
  });
});

describe('FallbackProcessor.generateBasicStoryboard', () => {
  let processor: FallbackProcessor;
  beforeEach(() => { processor = new FallbackProcessor(); });

  it('builds numbered scenes with fallback source metadata', () => {
    const content =
      'Scene: a vibrant city street at night. Show a dramatic neon-lit alleyway with rain.';
    const storyboard = processor.generateBasicStoryboard(content);
    expect(storyboard.metadata.source).toBe('fallback');
    expect(storyboard.metadata.extractionMethod).toBe('text_based');
    expect(storyboard.prompts.length).toBeGreaterThan(0);
    storyboard.prompts.forEach((scene, i) => {
      expect(scene.scene).toBe(i + 1);
      expect(scene.source).toBe('fallback');
    });
  });

  it('creates a minimal scene from raw content when nothing is extracted', () => {
    const content = 'xyzzy plugh frobnicate wibble';
    const storyboard = processor.generateBasicStoryboard(content);
    expect(storyboard.prompts).toHaveLength(1);
    expect(storyboard.prompts[0]?.confidence).toBe(0.1);
    expect(storyboard.metadata.warnings.length).toBeGreaterThan(0);
  });

  it('truncates very long raw content to 200 characters plus an ellipsis', () => {
    const content = 'q'.repeat(500);
    const storyboard = processor.generateBasicStoryboard(content);
    const prompt = storyboard.prompts[0]?.prompt ?? '';
    expect(prompt.endsWith('...')).toBe(true);
    expect(prompt.length).toBe(203);
  });
});

describe('FallbackProcessor notifications', () => {
  let processor: FallbackProcessor;
  beforeEach(() => { processor = new FallbackProcessor(); });

  it('invokes registered notification callbacks', () => {
    const received: FallbackNotification[] = [];
    const callback = (n: FallbackNotification) => received.push(n);
    processor.registerNotificationCallback(callback);

    processor.generateBasicStoryboard('Scene: a calm serene lake at dawn with mist rising.', 'unit_test');
    expect(received).toHaveLength(1);
    expect(received[0]?.type).toBe('fallback_used');
    expect(received[0]?.message).toContain('unit_test');

    processor.unregisterNotificationCallback(callback);
    processor.generateBasicStoryboard('Scene: another dramatic vista.', 'unit_test');
    expect(received).toHaveLength(1);
  });

  it('isolates callback errors so one bad listener does not break processing', () => {
    const good = vi.fn();
    processor.registerNotificationCallback(() => { throw new Error('boom'); });
    processor.registerNotificationCallback(good);
    expect(() =>
      processor.generateBasicStoryboard('Scene: a bright colorful market square.'),
    ).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
  });
});

describe('FallbackProcessor metrics', () => {
  let processor: FallbackProcessor;
  beforeEach(() => { processor = new FallbackProcessor(); });

  it('accumulates usage counts and computes a success rate', () => {
    processor.generateBasicStoryboard('Scene: a dramatic stormy ocean with towering waves.', 'reason_a');
    processor.generateBasicStoryboard('Scene: a peaceful quiet forest clearing in autumn light.', 'reason_a');

    const metrics = processor.getMetrics();
    expect(metrics.totalFallbackUsages).toBe(2);
    expect(metrics.fallbackReasons.get('reason_a')).toBe(2);

    const summary = processor.getMetricsSummary();
    expect(summary.totalUsages).toBe(2);
    expect(summary.successRate).toBeGreaterThan(0);
    expect(summary.topReasons[0]).toEqual({ reason: 'reason_a', count: 2 });
  });

  it('resetMetrics clears accumulated state', () => {
    processor.generateBasicStoryboard('Scene: a glowing sunset over calm desert dunes.');
    processor.resetMetrics();
    const metrics = processor.getMetrics();
    expect(metrics.totalFallbackUsages).toBe(0);
    expect(metrics.fallbackReasons.size).toBe(0);
  });
});

describe('FallbackProcessor.processWithFallback', () => {
  let processor: FallbackProcessor;
  beforeEach(() => { processor = new FallbackProcessor(); });

  it('returns a storyboard when prompts can be extracted', () => {
    const result = processor.processWithFallback(
      'Scene: a stunning aerial view of a snow-capped mountain range at sunrise.',
      'json_parse_error',
    );
    expect(result).not.toBeNull();
    expect(result?.prompts.length).toBeGreaterThan(0);
  });

  it('returns null when no prompts can be produced from empty content', () => {
    const result = processor.processWithFallback('', 'empty_input');
    expect(result).toBeNull();
  });
});
