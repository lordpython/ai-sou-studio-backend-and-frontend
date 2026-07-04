/**
 * JSONExtractor Tests
 *
 * Covers the multi-strategy extraction pipeline, sanitization,
 * storyboard validation, reconstruction, and metrics/reporting helpers.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { JSONExtractor } from './jsonExtractor';
import { ExtractionMethod } from './types';
import type { ValidationResult } from './types';

describe('JSONExtractor.extractJSON', () => {
  let extractor: JSONExtractor;

  beforeEach(() => {
    extractor = new JSONExtractor();
  });

  it('returns null for empty, whitespace-only, or non-string input', async () => {
    expect(await extractor.extractJSON('')).toBeNull();
    expect(await extractor.extractJSON('    \n\t ')).toBeNull();
    // @ts-expect-error deliberately passing a non-string to test the guard
    expect(await extractor.extractJSON(null)).toBeNull();
  });

  it('parses a clean JSON string directly with full confidence', async () => {
    const result = await extractor.extractJSON('{"a": 1, "b": [2, 3]}');
    expect(result).not.toBeNull();
    expect(result?.data).toEqual({ a: 1, b: [2, 3] });
    expect(result?.method).toBe(ExtractionMethod.REGEX_PATTERN);
    expect(result?.confidence).toBe(1.0);
  });

  it('extracts JSON from a ```json fenced code block', async () => {
    const content = 'Here is the data:\n```json\n{"scene": 1}\n```\nDone.';
    const result = await extractor.extractJSON(content);
    expect(result?.data).toEqual({ scene: 1 });
    expect(result?.method).toBe(ExtractionMethod.MARKDOWN_BLOCKS);
    expect(result?.confidence).toBe(0.95);
  });

  it('extracts JSON from a generic ``` code block', async () => {
    const content = 'output:\n```\n{"ok": true}\n```';
    const result = await extractor.extractJSON(content);
    expect(result?.data).toEqual({ ok: true });
    expect(result?.method).toBe(ExtractionMethod.MARKDOWN_BLOCKS);
    expect(result?.confidence).toBe(0.9);
  });

  it('extracts a JSON object embedded in prose', async () => {
    const content = 'The model said {"title": "hello"} and stopped.';
    const result = await extractor.extractJSON(content);
    expect(result?.data).toEqual({ title: 'hello' });
    expect(result?.method).toBe(ExtractionMethod.REGEX_PATTERN);
    expect(result?.confidence).toBe(0.8);
  });

  it('extracts a JSON array embedded in prose', async () => {
    const content = 'items: [1, 2, 3] end';
    const result = await extractor.extractJSON(content);
    expect(result?.data).toEqual([1, 2, 3]);
    expect(result?.confidence).toBe(0.75);
  });

  it('repairs trailing commas via fixCommonJsonIssues', async () => {
    const content = 'noise {"a": 1, "b": 2,} noise';
    const result = await extractor.extractJSON(content);
    expect(result?.data).toEqual({ a: 1, b: 2 });
    expect(result?.method).toBe(ExtractionMethod.BRACKET_MATCHING);
    expect(result?.confidence).toBe(0.7);
  });

  it('repairs truncated prompts JSON by appending a closing suffix', async () => {
    const content = 'prefix {"prompts": [{"text": "a scene here"}';
    const result = await extractor.extractJSON(content);
    expect(result).not.toBeNull();
    const data = result?.data as { prompts: unknown[] };
    expect(Array.isArray(data.prompts)).toBe(true);
    expect(data.prompts.length).toBeGreaterThan(0);
    expect(result?.method).toBe(ExtractionMethod.BRACKET_MATCHING);
  });

  it('returns null when no JSON can be recovered', async () => {
    const result = await extractor.extractJSON('just some plain prose without structure');
    expect(result).toBeNull();
  });

  it('records failures and resets state between extractions', async () => {
    await extractor.extractJSON('not json at all');
    expect(extractor.getLastError()).not.toBeNull();
    expect(extractor.getMethodFailures().length).toBeGreaterThan(0);

    await extractor.extractJSON('{"clean": true}');
    // A successful direct parse should not record any failures.
    expect(extractor.getMethodFailures()).toHaveLength(0);
    expect(extractor.getLastError()).toBeNull();
  });
});

describe('JSONExtractor.extractAndValidate', () => {
  let extractor: JSONExtractor;
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('returns validated data when the validator succeeds', async () => {
    const result = await extractor.extractAndValidate('{"n": 5}', (data) => {
      const obj = data as { n: number };
      return obj.n * 2;
    });
    expect(result?.data).toBe(10);
    expect(result?.method).toBe(ExtractionMethod.REGEX_PATTERN);
    expect(result?.confidence).toBe(1.0);
  });

  it('returns null when extraction fails', async () => {
    const result = await extractor.extractAndValidate('no json', () => 1);
    expect(result).toBeNull();
  });

  it('returns null when the validator throws', async () => {
    const result = await extractor.extractAndValidate('{"n": 1}', () => {
      throw new Error('invalid');
    });
    expect(result).toBeNull();
  });
});

describe('JSONExtractor sanitizeJsonString / fixCommonJsonIssues', () => {
  const extractor = new JSONExtractor();

  it('escapes newlines, carriage returns, and tabs and strips other control chars', () => {
    const out = extractor.sanitizeJsonString('a\nb\tc\rd\x00e');
    expect(out).toBe('a\\nb\\tc\\rde');
  });

  it('removes trailing commas before closing braces/brackets', () => {
    expect(extractor.fixCommonJsonIssues('{"a": 1,}')).toBe('{"a": 1}');
    expect(extractor.fixCommonJsonIssues('[1, 2,]')).toBe('[1, 2]');
    // The captured whitespace before the closing token is preserved.
    expect(extractor.fixCommonJsonIssues('{"a": 1, }')).toBe('{"a": 1 }');
  });
});

describe('JSONExtractor.validateStoryboard', () => {
  let extractor: JSONExtractor;
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('rejects non-object input', () => {
    const result = extractor.validateStoryboard('nope');
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain('JSON must be an object');
    expect(result.fieldErrors[0]?.field).toBe('root');
  });

  it('rejects objects missing any storyboard array field', () => {
    const result = extractor.validateStoryboard({ foo: 'bar' });
    expect(result.isValid).toBe(false);
    expect(result.errors[0]).toContain('Missing required storyboard array field');
  });

  it('rejects when the storyboard field is not an array', () => {
    const result = extractor.validateStoryboard({ prompts: 'not-array' });
    expect(result.isValid).toBe(false);
    expect(result.fieldErrors[0]?.expectedType).toBe('array');
  });

  it('rejects an empty storyboard array', () => {
    const result = extractor.validateStoryboard({ prompts: [] });
    expect(result.isValid).toBe(false);
    expect(result.errors[0]).toContain('cannot be empty');
  });

  it('accepts a valid storyboard and recognizes alternative array field names', () => {
    const result = extractor.validateStoryboard({
      scenes: [{ prompt: 'A wide cinematic establishing shot of a city' }],
    });
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('warns (but stays valid) for prompts shorter than the minimum length', () => {
    const result = extractor.validateStoryboard({ prompts: [{ prompt: 'short' }] });
    expect(result.isValid).toBe(true);
    expect(result.warnings.some((w) => w.includes('very short'))).toBe(true);
  });

  it('flags scenes that are missing text fields', () => {
    const result = extractor.validateStoryboard({ prompts: [{ mood: 'happy' }] });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('Missing required text field'))).toBe(true);
  });

  it('flags non-string text fields', () => {
    const result = extractor.validateStoryboard({ prompts: [{ prompt: 123 }] });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('Must be a string'))).toBe(true);
  });

  it('warns about out-of-range confidence and invalid source values', () => {
    const result = extractor.validateStoryboard({
      prompts: [{ prompt: 'A long enough scene prompt', confidence: 5, source: 'bogus' }],
    });
    expect(result.warnings.some((w) => w.includes('confidence'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('source'))).toBe(true);
  });

  it('warns when metadata is present but not an object', () => {
    const result = extractor.validateStoryboard({
      prompts: [{ prompt: 'A long enough scene prompt' }],
      metadata: 'oops',
    });
    expect(result.warnings.some((w) => w.includes('Metadata'))).toBe(true);
  });
});

describe('JSONExtractor.attemptReconstruction', () => {
  let extractor: JSONExtractor;
  const emptyValidation = (): ValidationResult => ({
    isValid: false,
    errors: [],
    warnings: [],
    fieldErrors: [],
    suggestions: [],
  });
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('leaves the result unchanged for non-object input', () => {
    const result = extractor.attemptReconstruction(null, emptyValidation());
    expect(result.fixedData).toBeUndefined();
  });

  it('reconstructs prompts from an array field', () => {
    const result = extractor.attemptReconstruction(
      { scenes: [{ text: 'a reconstructed scene description' }] },
      emptyValidation(),
    );
    const fixed = result.fixedData as { prompts: { prompt: string; scene: number }[] };
    expect(fixed.prompts).toHaveLength(1);
    expect(fixed.prompts[0]?.prompt).toBe('a reconstructed scene description');
    expect(fixed.prompts[0]?.scene).toBe(1);
  });

  it('reconstructs prompts from a bare scene-like object', () => {
    const result = extractor.attemptReconstruction(
      { description: 'a single scene object' },
      emptyValidation(),
    );
    const fixed = result.fixedData as { prompts: { prompt: string }[] };
    expect(fixed.prompts[0]?.prompt).toBe('a single scene object');
  });

  it('does not set fixedData when nothing scene-like is found', () => {
    const result = extractor.attemptReconstruction({ irrelevant: 42 }, emptyValidation());
    expect(result.fixedData).toBeUndefined();
  });
});

describe('JSONExtractor sanitization', () => {
  let extractor: JSONExtractor;
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('strips script tags and javascript: protocol from strings', () => {
    const out = extractor.sanitizeString('<script>alert(1)</script>Hello');
    expect(out).toBe('Hello');
    expect(extractor.sanitizeString('javascript:doEvil()')).not.toContain('javascript:');
  });

  it('recursively sanitizes objects and arrays, preserving null/undefined', () => {
    expect(extractor.sanitizeJSON(null)).toBeNull();
    expect(extractor.sanitizeJSON(undefined)).toBeUndefined();
    const result = extractor.sanitizeJSON({
      a: '<script>x</script>clean',
      b: ['<iframe></iframe>text', 42],
    });
    expect(result).toEqual({ a: 'clean', b: ['text', 42] });
  });

  it('detects harmful content and reports the patterns found', () => {
    const harmful = extractor.detectHarmfulContent('<script>x</script>');
    expect(harmful.isHarmful).toBe(true);
    expect(harmful.detectedPatterns).toContain('script tags');

    const safe = extractor.detectHarmfulContent('a perfectly ordinary sentence');
    expect(safe.isHarmful).toBe(false);
    expect(safe.detectedPatterns).toHaveLength(0);
  });

  it('sanitizeStoryboard cleans scene text fields across array names', () => {
    const sanitized = extractor.sanitizeStoryboard({
      prompts: [{ prompt: '<script>x</script>a prompt', scene: 1, confidence: 0.5, source: 'llm' }],
      metadata: { note: 'ok' },
    });
    expect(sanitized.prompts?.[0]?.prompt).toBe('a prompt');
    expect(sanitized.prompts?.[0]?.scene).toBe(1);
  });

  it('sanitizeAndValidate returns both sanitized data and a validation result', () => {
    const { sanitized, validation } = extractor.sanitizeAndValidate({
      prompts: [{ prompt: 'A sufficiently long clean prompt' }],
    });
    expect(sanitized).toBeTruthy();
    expect(validation.isValid).toBe(true);
  });
});

describe('JSONExtractor reporting helpers', () => {
  let extractor: JSONExtractor;
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('formatValidationReport renders status, errors, warnings, and suggestions', () => {
    const report = extractor.formatValidationReport({
      isValid: false,
      errors: ['bad'],
      warnings: ['careful'],
      fieldErrors: [{ field: 'prompts', message: 'missing', suggestion: 'add it' }],
      suggestions: ['try again'],
    });
    expect(report).toContain('Status: INVALID');
    expect(report).toContain('bad');
    expect(report).toContain('careful');
    expect(report).toContain('prompts');
    expect(report).toContain('try again');
  });

  it('getValidationSummary condenses a validation result', () => {
    const summary = extractor.getValidationSummary({
      isValid: false,
      errors: ['first error', 'second error'],
      warnings: ['w1'],
      fieldErrors: [],
      suggestions: ['do this'],
    });
    expect(summary).toEqual({
      isValid: false,
      errorCount: 2,
      warningCount: 1,
      primaryError: 'first error',
      primarySuggestion: 'do this',
    });
  });

  it('getFieldErrors filters field errors by pattern', () => {
    const errors = extractor.getFieldErrors(
      {
        isValid: false,
        errors: [],
        warnings: [],
        fieldErrors: [
          { field: 'prompts[0].prompt', message: 'x' },
          { field: 'metadata', message: 'y' },
        ],
        suggestions: [],
      },
      /^prompts/,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.field).toBe('prompts[0].prompt');
  });

  it('mergeValidationResults combines and dedupes results', () => {
    const merged = extractor.mergeValidationResults(
      { isValid: true, errors: [], warnings: ['w'], fieldErrors: [], suggestions: ['s'] },
      { isValid: false, errors: ['e'], warnings: [], fieldErrors: [], suggestions: ['s'] },
    );
    expect(merged.isValid).toBe(false);
    expect(merged.errors).toEqual(['e']);
    expect(merged.suggestions).toEqual(['s']);
  });

  it('createValidationError produces a structured VALIDATION_ERROR', () => {
    const err = extractor.createValidationError({
      isValid: false,
      errors: ['primary problem'],
      warnings: [],
      fieldErrors: [{ field: 'prompts', message: 'm', suggestion: 'fix prompts' }],
      suggestions: ['general suggestion'],
    });
    expect(err.type).toBe('VALIDATION_ERROR');
    expect(err.message).toBe('primary problem');
    expect(err.suggestions).toContain('fix prompts');
    expect(err.suggestions).toContain('general suggestion');
  });

  it('createParseError includes attempted methods and diagnostic suggestions', async () => {
    await extractor.extractJSON('{ unbalanced');
    const parseError = extractor.createParseError('{ unbalanced');
    expect(parseError.type).toBe('EXTRACTION_ERROR');
    expect(parseError.attemptedMethods.length).toBeGreaterThan(0);
    expect(parseError.suggestions.some((s) => s.includes('Unbalanced braces'))).toBe(true);
  });
});

describe('JSONExtractor metrics', () => {
  let extractor: JSONExtractor;
  beforeEach(() => { extractor = new JSONExtractor(); });

  it('tracks success metrics and effectiveness summary', async () => {
    await extractor.extractJSON('{"a": 1}');
    const metrics = extractor.getMetricsForMethod(ExtractionMethod.REGEX_PATTERN);
    expect(metrics?.successCount).toBe(1);
    expect(metrics?.averageConfidence).toBe(1.0);

    const summary = extractor.getMethodEffectivenessSummary();
    expect(summary.totalExtractions).toBeGreaterThan(0);
    expect(summary.overallSuccessRate).toBeGreaterThan(0);
    expect(summary.mostEffective).toBe(ExtractionMethod.REGEX_PATTERN);
  });

  it('reports retry information for direct successes', async () => {
    await extractor.extractJSON('{"a": 1}');
    expect(extractor.wasRetryRequired()).toBe(false);
    expect(extractor.getRetryCount()).toBe(0);
    expect(extractor.getLastSuccess()?.method).toBe(ExtractionMethod.REGEX_PATTERN);
  });

  it('resetMetrics clears accumulated counts', async () => {
    await extractor.extractJSON('{"a": 1}');
    extractor.resetMetrics();
    const metrics = extractor.getMetricsForMethod(ExtractionMethod.REGEX_PATTERN);
    expect(metrics?.successCount).toBe(0);
    expect(extractor.getMethodMetrics().size).toBe(4);
  });
});
