/**
 * Documentary Pipeline
 *
 * Produces deeply researched long-form videos with chapter structure, citations,
 * and archival visuals. Phases: Research → Script → Visuals → Audio → Assembly.
 *
 * Requirements: 7.1–7.6
 */

import type { ScreenplayScene, NarrationSegment } from '../../types';
import type { PipelineResult } from './formatRouter';
import { type ResearchResult, type ResearchService } from '../content/researchService';
import type { ParallelExecutionEngine } from '../ai/production/parallelExecutionEngine';
import {
  buildAssemblyRules,
  buildChapterMarkers,
  validateChapterSequence,
} from '../ffmpeg/formatAssembly';
import { buildBreakdownSchema, buildScreenplaySchema } from './schemas';
import { z } from 'zod';
import {
  type FormatConfig,
  type PipelineContext,
  type PipelineData,
} from './BasePipeline';
import { ResearchPipeline, type ResearchPhaseConfig } from './ResearchPipeline';

const config: FormatConfig = {
  formatId: 'documentary',
  sessionPrefix: 'doc',
  loggerName: 'DocumentaryPipeline',
  temperature: 0.6,
  visualStyle: 'Archival Documentary',
  defaultMood: 'solemn',
  aspectRatio: '16:9',
  emotionalTone: 'dramatic',
  videoPurpose: 'documentary',
  shotDefaults: { cameraAngle: 'Wide', movement: 'Slow Pan', lighting: 'Natural' },
  retryDelay: 1500,
  breakdownSchema: buildBreakdownSchema({
    minActs: 4, maxActs: 8,
    extraActFields: { chapterTitle: z.string() },
  }),
  screenplaySchema: buildScreenplaySchema({ minScenes: 4, maxScenes: 10 }),
};

export class DocumentaryPipeline extends ResearchPipeline {
  protected readonly researchPhase: ResearchPhaseConfig = {
    logLabel: 'Phase 1: Deep research across multiple sources',
    depth: 'deep',
    maxResults: 20,
    persistToBrief: true,
    checkpoint: {
      name: 'research-summary',
      buildPayload: (research: ResearchResult) => ({
        sourceCount: research.sources.length,
        confidence: research.confidence,
        keyTopics: research.summary.slice(0, 200),
        citationCount: research.citations.length,
      }),
    },
  };

  constructor(researchService?: ResearchService, parallelEngine?: ParallelExecutionEngine) {
    super(config, researchService, parallelEngine);
  }

  /** Documentary breakdown uses chapterTitle instead of title */
  protected buildBreakdownSummary(breakdownResult: Record<string, unknown>): string {
    const acts = (breakdownResult as any).acts ?? [];
    return acts.map((a: any) => `${a.chapterTitle}: ${a.narrativeBeat}`).join('\n');
  }

  protected getScriptCheckpointConfig(
    screenplay: ScreenplayScene[],
    _wordCount: number,
    _durationCheck: { valid: boolean; message?: string; estimatedSeconds: number },
    _hookData: Record<string, unknown>,
  ): { name: string; payload: Record<string, unknown> } {
    return {
      name: 'chapter-structure',
      payload: {
        sceneCount: screenplay.length,
        scenes: screenplay.map(s => ({
          heading: s.heading,
          action: s.action.slice(0, 120),
        })),
      },
    };
  }

  protected async buildAssembly(
    _ctx: PipelineContext,
    totalDuration: number,
    screenplay: ScreenplayScene[],
    narrationSegments: NarrationSegment[],
    _hookData: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const sceneDurations = narrationSegments.map(s => s.audioDuration);
    const chapters = buildChapterMarkers(screenplay, sceneDurations);
    const chaptersValid = validateChapterSequence(chapters);
    if (!chaptersValid) {
      this.log.warn('Chapter sequence validation failed — some chapters may overlap');
    }
    const assemblyRules = buildAssemblyRules('documentary', {
      totalDuration,
      scenes: screenplay,
      sceneDurations,
    });
    return { assemblyRules, chapters, chaptersValid };
  }

  protected buildSuccessResult(sessionId: string, data: PipelineData): PipelineResult {
    return this.buildResearchSuccessResult(sessionId, data);
  }
}
