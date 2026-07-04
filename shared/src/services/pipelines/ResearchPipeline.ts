/**
 * ResearchPipeline — shared base for research-driven video formats
 *
 * Documentary, News/Politics, Educational, and YouTube Narrator formats all
 * open with a research phase and thread the results into script generation and
 * the final result the same way. This intermediate class captures that shared
 * behavior so each format only declares what actually differs (research depth,
 * result count, log label, and an optional approval checkpoint).
 */

import type { PipelineResult } from './formatRouter';
import { ResearchService, type ResearchResult } from '../content/researchService';
import { ParallelExecutionEngine } from '../ai/production/parallelExecutionEngine';
import {
  BasePipeline,
  type FormatConfig,
  type PipelineContext,
  type PipelineData,
} from './BasePipeline';

/** Data-driven description of a format's opening research phase. */
export interface ResearchPhaseConfig {
  /** Log line emitted when the phase starts. Defaults to 'Phase 1: Research'. */
  readonly logLabel?: string;
  /** Research depth passed to ResearchService. */
  readonly depth: 'shallow' | 'medium' | 'deep';
  /** Maximum number of sources to gather. */
  readonly maxResults: number;
  /** When true, structured research is persisted onto ctx.brief.research. */
  readonly persistToBrief?: boolean;
  /** Optional approval checkpoint to run after research completes. */
  readonly checkpoint?: {
    readonly name: string;
    readonly buildPayload: (research: ResearchResult) => Record<string, unknown>;
  };
}

export abstract class ResearchPipeline extends BasePipeline {
  protected readonly researchService: ResearchService;

  /** Each format declares how its research phase behaves. */
  protected abstract readonly researchPhase: ResearchPhaseConfig;

  constructor(
    config: FormatConfig,
    researchService?: ResearchService,
    parallelEngine?: ParallelExecutionEngine,
  ) {
    super(config, parallelEngine);
    this.researchService = researchService ?? new ResearchService();
  }

  protected async beforePipeline(ctx: PipelineContext): Promise<Record<string, unknown>> {
    const phase = this.researchPhase;
    this.log.info(phase.logLabel ?? 'Phase 1: Research');

    const researchResult: ResearchResult = await this.researchService.research({
      topic: ctx.request.idea,
      language: ctx.language as 'ar' | 'en',
      depth: phase.depth,
      sources: ['web', 'knowledge-base', ...(ctx.request.referenceDocuments?.length ? ['references' as const] : [])],
      maxResults: phase.maxResults,
      referenceDocuments: ctx.request.referenceDocuments,
    });

    this.log.info(`Research complete: ${researchResult.sources.length} sources, confidence=${researchResult.confidence.toFixed(2)}`);

    if (phase.persistToBrief) {
      // Persist structured research into the brief so downstream consumers
      // (imageService, narratorService, future scene generators) can read it
      // without threading hookData through every call site.
      ctx.brief.research = {
        summary: researchResult.summary,
        citations: researchResult.citations.map(c => ({
          title: c.text.slice(0, 80),
          url: (c as unknown as { url?: string }).url ?? '',
        })),
      };
    }

    if (phase.checkpoint) {
      await this.requireApproval(
        ctx.checkpoints,
        phase.checkpoint.name,
        phase.checkpoint.buildPayload(researchResult),
        { research: researchResult },
      );
    }

    return { research: researchResult };
  }

  protected getFormatOptions(
    _ctx: PipelineContext,
    hookData: Record<string, unknown>,
  ): Record<string, unknown> {
    const research = hookData.research as ResearchResult;
    return {
      researchSummary: research.summary,
      researchCitations: research.citations.map(c => c.text).join('; '),
    };
  }

  /**
   * Build a success result for research formats. The shared shape carries the
   * screenplay, visuals, narration, assembly data, and research; `extra` folds
   * in any format-specific fields (e.g. learning objectives).
   */
  protected buildResearchSuccessResult(
    sessionId: string,
    data: PipelineData,
    extra?: Record<string, unknown>,
  ): PipelineResult {
    return {
      success: true,
      partialResults: {
        sessionId,
        screenplay: data.screenplay,
        visuals: data.visuals,
        narrationSegments: data.narrationSegments,
        ...data.assemblyData,
        ...(extra ?? {}),
        research: data.hookData.research,
        totalDuration: data.totalDuration,
        shotlist: data.shotlist,
      },
    };
  }
}
