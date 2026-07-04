/**
 * Cost Estimator Tests
 *
 * Covers project cost estimation, detailed breakdowns, and formatting helpers.
 */

import { describe, it, expect } from 'vitest';
import type { StoryState } from '@/types';
import {
  estimateProjectCost,
  getDetailedCostBreakdown,
  estimateShotBreakdownCost,
  estimateImageGenerationCost,
  estimateWithVideoCost,
  formatCost,
  getCostTier,
  getCostTierColor,
} from './costEstimator';

/**
 * Build a minimal StoryState with a given number of scenes and (optionally) shots.
 * Only `breakdown.length` and `shots?.length` are read by the estimator.
 */
function makeStory(sceneCount: number, shotCount?: number): StoryState {
  const story: Partial<StoryState> = {
    breakdown: Array.from({ length: sceneCount }),
  };
  if (shotCount !== undefined) {
    story.shots = Array.from({ length: shotCount });
  }
  return story as unknown as StoryState;
}

describe('estimateProjectCost', () => {
  it('estimates shots as 5x scenes when no explicit shots exist', () => {
    // 2 scenes: LLM 2*0.10 + 2*0.05, images (2*5)*0.08 = 0.30 + 0.80
    expect(estimateProjectCost(makeStory(2))).toBeCloseTo(1.1, 5);
  });

  it('uses the explicit shot count when provided', () => {
    // 2 scenes, 3 shots: 0.30 + 3*0.08 = 0.30 + 0.24
    expect(estimateProjectCost(makeStory(2, 3))).toBeCloseTo(0.54, 5);
  });

  it('is zero for an empty story', () => {
    expect(estimateProjectCost(makeStory(0))).toBe(0);
  });
});

describe('getDetailedCostBreakdown', () => {
  it('breaks the cost into scenes, shots, llm, and image components', () => {
    const breakdown = getDetailedCostBreakdown(makeStory(2, 4));
    expect(breakdown.scenes).toBe(2);
    expect(breakdown.shots).toBe(4);
    expect(breakdown.llmCost).toBeCloseTo(0.3, 5);
    expect(breakdown.imageCost).toBeCloseTo(0.32, 5);
    expect(breakdown.videoCost).toBe(0);
    expect(breakdown.total).toBeCloseTo(0.62, 5);
  });
});

describe('single-component estimators', () => {
  it('estimateShotBreakdownCost scales with scene count', () => {
    expect(estimateShotBreakdownCost(4)).toBeCloseTo(0.2, 5);
  });

  it('estimateImageGenerationCost scales with shot count', () => {
    expect(estimateImageGenerationCost(10)).toBeCloseTo(0.8, 5);
  });

  it('estimateWithVideoCost adds per-clip video cost to the base', () => {
    const base = estimateProjectCost(makeStory(2));
    expect(estimateWithVideoCost(makeStory(2), 4)).toBeCloseTo(base + 1.0, 5);
  });
});

describe('formatting helpers', () => {
  it('formatCost renders a two-decimal currency string', () => {
    expect(formatCost(1.1)).toBe('$1.10');
    expect(formatCost(0)).toBe('$0.00');
  });

  it('getCostTier buckets cost into low/medium/high', () => {
    expect(getCostTier(0.5)).toBe('low');
    expect(getCostTier(3)).toBe('medium');
    expect(getCostTier(10)).toBe('high');
  });

  it('getCostTierColor maps each tier to a class', () => {
    expect(getCostTierColor(0.5)).toBe('text-emerald-400');
    expect(getCostTierColor(3)).toBe('text-amber-400');
    expect(getCostTierColor(10)).toBe('text-red-400');
  });
});
