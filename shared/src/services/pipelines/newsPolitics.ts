/**
 * News/Politics Pipeline
 *
 * Produces balanced, factual news-style videos with multi-source research,
 * citations, and neutral voiceover.
 * Phases: Research → Script → Visuals → Audio → Assembly.
 *
 * Requirements: 9.1–9.6
 */

import type { ScreenplayScene } from '../../types';
import type { PipelineResult } from './formatRouter';
import { type ResearchResult, type ResearchService } from '../content/researchService';
import type { ParallelExecutionEngine } from '../ai/production/parallelExecutionEngine';
import { buildBreakdownSchema, buildScreenplaySchema } from './schemas';
import {
  type FormatConfig,
  type PipelineContext,
  type PipelineData,
} from './BasePipeline';
import { ResearchPipeline, type ResearchPhaseConfig } from './ResearchPipeline';

const config: FormatConfig = {
  formatId: 'news-politics',
  sessionPrefix: 'news',
  loggerName: 'NewsPoliticsPipeline',
  temperature: 0.5,
  visualStyle: 'News Broadcast',
  defaultMood: 'serious',
  aspectRatio: '16:9',
  emotionalTone: 'professional',
  videoPurpose: 'news_report',
  shotDefaults: { cameraAngle: 'Medium', movement: 'Static', lighting: 'Studio' },
  retryDelay: 1000,
  breakdownSchema: buildBreakdownSchema({ minActs: 3, maxActs: 5 }),
  screenplaySchema: buildScreenplaySchema({ minScenes: 3, maxScenes: 7 }),
};

export class NewsPoliticsPipeline extends ResearchPipeline {
  protected readonly researchPhase: ResearchPhaseConfig = {
    logLabel: 'Phase 1: Balanced multi-source research',
    depth: 'medium',
    maxResults: 12,
    checkpoint: {
      name: 'research-and-sources',
      buildPayload: (research: ResearchResult) => ({
        sourceCount: research.sources.length,
        confidence: research.confidence,
        topics: research.sources.map(s => s.title).slice(0, 5),
        summaryPreview: research.summary.slice(0, 300),
      }),
    },
  };

  constructor(researchService?: ResearchService, parallelEngine?: ParallelExecutionEngine) {
    super(config, researchService, parallelEngine);
  }

  protected getScriptCheckpointConfig(
    screenplay: ScreenplayScene[],
    _wordCount: number,
    _durationCheck: { valid: boolean; message?: string; estimatedSeconds: number },
    _hookData: Record<string, unknown>,
  ): { name: string; payload: Record<string, unknown> } {
    return {
      name: 'script-review',
      payload: {
        sceneCount: screenplay.length,
        scenes: screenplay.map(s => ({
          heading: s.heading,
          actionPreview: s.action.slice(0, 120),
        })),
      },
    };
  }

  protected buildSuccessResult(sessionId: string, data: PipelineData): PipelineResult {
    return this.buildResearchSuccessResult(sessionId, data);
  }
}
