/**
 * Time Formatting Tests
 *
 * Covers relative-time buckets, absolute formatting, and duration rendering.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { formatRelativeTime, formatAbsoluteTime, formatDuration } from './timeFormatting';

const NOW = new Date('2024-06-15T12:00:00Z').getTime();
const ago = (ms: number) => NOW - ms;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatRelativeTime', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const withFrozenNow = (fn: () => void) => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    fn();
  };

  it('returns "in the future" for future timestamps', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(NOW + 10 * SECOND)).toBe('in the future');
    });
  });

  it('returns "just now" for sub-minute differences', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(ago(30 * SECOND))).toBe('just now');
    });
  });

  it('pluralizes minutes correctly', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(ago(1 * MINUTE))).toBe('1 minute ago');
      expect(formatRelativeTime(ago(5 * MINUTE))).toBe('5 minutes ago');
    });
  });

  it('renders hours and days', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(ago(1 * HOUR))).toBe('1 hour ago');
      expect(formatRelativeTime(ago(3 * DAY))).toBe('3 days ago');
    });
  });

  it('renders weeks and months', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(ago(2 * 7 * DAY))).toBe('2 weeks ago');
      expect(formatRelativeTime(ago(2 * 30 * DAY))).toBe('2 months ago');
    });
  });

  it('falls back to an absolute date beyond a year', () => {
    withFrozenNow(() => {
      const result = formatRelativeTime(ago(400 * DAY));
      expect(result).not.toContain('ago');
      expect(result).toContain('2023');
    });
  });

  it('accepts Date instances as well as numeric timestamps', () => {
    withFrozenNow(() => {
      expect(formatRelativeTime(new Date(ago(1 * HOUR)))).toBe('1 hour ago');
    });
  });
});

describe('formatAbsoluteTime', () => {
  it('produces a locale date-time string containing the year', () => {
    const result = formatAbsoluteTime(new Date('2024-06-15T12:00:00Z'));
    expect(result).toContain('2024');
  });
});

describe('formatDuration', () => {
  it('renders sub-minute durations in seconds', () => {
    expect(formatDuration(45)).toBe('45s');
  });

  it('renders minutes with and without trailing seconds', () => {
    expect(formatDuration(90)).toBe('1m 30s');
    expect(formatDuration(120)).toBe('2m');
  });

  it('renders hours with and without trailing minutes', () => {
    expect(formatDuration(3600)).toBe('1h');
    expect(formatDuration(3900)).toBe('1h 5m');
  });
});
