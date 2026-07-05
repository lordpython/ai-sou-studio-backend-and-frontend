/**
 * BasePipeline — Template Method for format-specific video pipelines
 *
 * Handles all shared boilerplate: session setup, checkpoint management,
 * script generation, visual generation, narration, state persistence,
 * and error handling. Subclasses override hooks for format-specific logic.
 *
 * @see FormatPipeline interface in formatRouter.ts
 */

import type { FormatMetadata, VideoFormat, Scene, NarrationSegment, ScreenplayScene } from '../../types';
import type { VideoPurpose } from '../../constants';
import type { FormatPipeline, PipelineRequest, PipelineResult, PipelineCallbacks } from './formatRouter';
import { formatRegistry } from './formatRegistry';
import {
  buildBreakdownPrompt,
  buildScreenplayPrompt,
  countScriptWords,
  validateDurationConstraint,
  type FormatAwareGenerationOptions,
} from '../ai/storyPipeline';
import { ParallelExecutionEngine, type Task } from '../ai/production/parallelExecutionEngine';
import { CheckpointSystem } from '../project/checkpointSystem';
import { narrateScene, getFormatVoiceForLanguage, type NarratorConfig } from '../media/narratorService';
import type { StylePrompt } from '../media/narratorService/voiceConfig';
import type { ArcBeat } from '../ai/productionBrief';
import type { LanguageCode } from '../../constants';
import { generateImageFromPrompt } from '../media/imageService';
import { buildImageStyleGuide, selectSceneSubjects, type ExtractedStyleOverride } from '../prompt/imageStyleGuide';
import { extractVisualStyle } from '../media/visualConsistencyService';
import { buildAssemblyRules } from '../ffmpeg/formatAssembly';
import { detectLanguage } from '../content/languageDetector';
import { storyModeStore } from '../ai/production/store';
import type { StoryModeState } from '../ai/production/types';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { GEMINI_API_KEY, MODELS } from '../ai/apiClient';
import type { z } from 'zod';
import { agentLogger } from '../infrastructure/logger';
import { enrichBrief } from '../ai/briefEnrichment';
import type { ProductionBrief, UserIntent } from '../ai/productionBrief';

// ============================================================================
// FormatConfig — captures data-driven differences between formats
// ============================================================================

export interface FormatConfig {
  /** Format identifier (e.g. 'advertisement', 'documentary') */
  readonly formatId: VideoFormat;
  /** Session ID prefix (e.g. 'ad', 'doc', 'sht') */
  readonly sessionPrefix: string;
  /** Logger child name */
  readonly loggerName: string;
  /** LLM temperature for script generation */
  readonly temperature: number;
  /** Visual style string passed to imageService */
  readonly visualStyle: string;
  /** Default mood fallback for style guides */
  readonly defaultMood: string;
  /** Aspect ratio for generated visuals */
  readonly aspectRatio: '16:9' | '9:16';
  /** Emotional tone applied to narration scenes */
  readonly emotionalTone: string;
  /** Video purpose for narrator config */
  readonly videoPurpose: VideoPurpose;
  /** Default shot properties for shotlist entries */
  readonly shotDefaults: { cameraAngle: string; movement: string; lighting: string };
  /** Retry delay (ms) for parallel visual generation */
  readonly retryDelay: number;
  /** Zod schema for story breakdown */
  readonly breakdownSchema: z.ZodTypeAny;
  /** Zod schema for screenplay */
  readonly screenplaySchema: z.ZodTypeAny;
}

// ============================================================================
// Pipeline execution context — passed to hooks
// ============================================================================

export interface PipelineContext {
  readonly sessionId: string;
  readonly language: string;
  readonly metadata: FormatMetadata;
  readonly request: PipelineRequest;
  readonly checkpoints: CheckpointSystem;
  /** Enriched brief — populated before beforePipeline runs. Downstream hooks consume this. */
  brief: ProductionBrief;
  cancelled: boolean;
}

/** Data accumulated during pipeline execution, passed to buildSuccessResult */
export interface PipelineData {
  screenplay: ScreenplayScene[];
  breakdownResult: Record<string, unknown>;
  screenplayResult: Record<string, unknown>;
  visuals: Array<{ sceneId: string; imageUrl: string }>;
  narrationSegments: NarrationSegment[];
  scenes: Scene[];
  totalDuration: number;
  shotlist: StoryModeState['shotlist'];
  wordCount: number;
  durationCheck: { valid: boolean; message?: string; estimatedSeconds: number };
  assemblyData: Record<string, unknown>;
  /** Format-specific data from hooks */
  hookData: Record<string, unknown>;
}

/** Thrown when user rejects a checkpoint — caught by the template method */
class PipelineRejectedError extends Error {
  constructor(
    public readonly phase: string,
    public readonly partialResults: Record<string, unknown>,
  ) {
    super(`${phase} rejected by user`);
    this.name = 'PipelineRejectedError';
  }
}

// ============================================================================
// BasePipeline abstract class
// ============================================================================

export abstract class BasePipeline implements FormatPipeline {
  protected readonly config: FormatConfig;
  protected readonly parallelEngine: ParallelExecutionEngine;
  /** Rebound per-execute with the run's sessionId (see execute) */
  protected log: ReturnType<typeof agentLogger.child>;

  constructor(config: FormatConfig, parallelEngine?: ParallelExecutionEngine) {
    this.config = config;
    this.parallelEngine = parallelEngine ?? new ParallelExecutionEngine();
    this.log = agentLogger.child(config.loggerName);
  }

  getMetadata(): FormatMetadata {
    return formatRegistry.getFormat(this.config.formatId)!;
  }

  async validate(request: PipelineRequest): Promise<boolean> {
    return !!request.idea && request.idea.trim().length > 0;
  }

  // --------------------------------------------------------------------------
  // Template Method — orchestrates the entire pipeline lifecycle
  // --------------------------------------------------------------------------

  async execute(request: PipelineRequest, callbacks?: PipelineCallbacks): Promise<PipelineResult> {
    const sessionId = `${this.config.sessionPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // Correlate every log line from this run. Pipeline instances are
    // singletons but runs are serialized by the UI, so rebinding is safe.
    this.log = agentLogger.child(this.config.loggerName).withRun(sessionId);
    const language = request.language ?? detectLanguage(request.idea);
    const metadata = this.getMetadata();

    let cancelled = false;
    // +1 for brief-approval checkpoint (runs before all format-declared checkpoints)
    const checkpoints = new CheckpointSystem({
      maxCheckpoints: metadata.checkpointCount + 1,
      onCheckpointCreated: callbacks?.onCheckpointCreated,
    });
    callbacks?.onCheckpointSystemCreated?.(checkpoints);
    callbacks?.onCancelRequested?.(() => { cancelled = true; checkpoints.dispose(); });

    this.log.info(`Starting ${this.config.loggerName}: "${request.idea.slice(0, 60)}..." [${language}]`);

    // === Brief enrichment + approval (runs BEFORE any expensive phase) ===
    const intent: UserIntent = {
      idea: request.idea,
      formatId: this.config.formatId,
      language: language as UserIntent['language'],
      ...(request.genre && { genre: request.genre }),
      ...(request.referenceDocuments?.length && {
        references: { documents: request.referenceDocuments },
      }),
    };

    const brief: ProductionBrief = await enrichBrief(
      intent,
      { sessionId, userId: request.userId, projectId: request.projectId },
      this.config,
    );

    const ctx: PipelineContext = {
      sessionId, language, metadata, request, checkpoints, brief, cancelled,
    };

    try {
      // === Brief-approval checkpoint — fast, cheap, fixes direction before expensive work ===
      await this.requireApproval(
        checkpoints,
        'brief-approval',
        {
          idea: intent.idea,
          audience: brief.inferred?.audience,
          tone: brief.inferred?.tone,
          characters: brief.narrative?.characters.map(c => ({
            role: c.role, displayName: c.displayName, visualDesc: c.visualDesc,
          })) ?? [],
          arc: brief.narrative?.arc.map(a => ({
            actIndex: a.actIndex, emotionalTone: a.emotionalTone, keyInfo: a.keyInfo,
          })) ?? [],
        },
        { brief },
      );

      // === Hook: Pre-pipeline (research, lyrics analysis, etc.) ===
      const hookData = await this.beforePipeline(ctx);

      // === Script generation ===
      // Brief-derived context auto-flows into every pipeline's prompts.
      // Subclass getFormatOptions() can still override any field.
      const briefOptions: Partial<FormatAwareGenerationOptions> = {
        ...(ctx.brief.inferred?.audience && { audience: ctx.brief.inferred.audience }),
        ...(ctx.brief.inferred?.tone && { tone: ctx.brief.inferred.tone }),
        ...(ctx.brief.narrative && {
          narrativeContext: JSON.stringify({
            characters: ctx.brief.narrative.characters.map(c => ({
              role: c.role, name: c.displayName, look: c.visualDesc, personality: c.personality,
            })),
            arc: ctx.brief.narrative.arc,
          }),
        }),
      };

      const formatOptions: FormatAwareGenerationOptions = {
        formatId: this.config.formatId,
        genre: request.genre,
        language,
        ...briefOptions,
        ...this.getFormatOptions(ctx, hookData),
      };

      const model = new ChatGoogleGenerativeAI({
        model: MODELS.TEXT,
        apiKey: GEMINI_API_KEY,
        temperature: this.config.temperature,
      });

      const breakdownPrompt = buildBreakdownPrompt(request.idea, formatOptions);
      const breakdownResult = await model.withStructuredOutput(this.config.breakdownSchema).invoke(breakdownPrompt);

      const screenplayPrompt = buildScreenplayPrompt(breakdownResult.acts, formatOptions);
      const screenplayResult = await model.withStructuredOutput(this.config.screenplaySchema).invoke(screenplayPrompt);

      const screenplay: ScreenplayScene[] = screenplayResult.scenes.map((s: any, i: number) => ({
        id: `scene_${i}`,
        sceneNumber: i + 1,
        heading: s.heading,
        action: s.action,
        dialogue: s.dialogue.filter((d: any) => d.text.trim().length > 0),
        charactersPresent: [],
      }));

      if (screenplay.length === 0) {
        checkpoints.dispose();
        return { success: false, error: 'Script generation returned no scenes' };
      }

      // Duration validation
      const wordCount = countScriptWords(screenplay);
      const durationCheck = validateDurationConstraint(wordCount, metadata);
      if (!durationCheck.valid) {
        this.log.warn(`Duration constraint: ${durationCheck.message}`);
      }

      // === Hook: After script generation (CTA extraction, beat metadata, etc.) ===
      const postScriptData = await this.afterScriptGeneration(
        ctx, screenplay, screenplayResult, breakdownResult, durationCheck, hookData,
      );
      Object.assign(hookData, postScriptData);

      // Persist state
      const state: StoryModeState = {
        id: sessionId,
        topic: request.idea,
        breakdown: this.buildBreakdownSummary(breakdownResult),
        screenplay,
        characters: [],
        shotlist: [],
        currentStep: 'screenplay',
        updatedAt: Date.now(),
        formatId: this.config.formatId,
        language,
      };
      storyModeStore.set(sessionId, state);

      // === Script checkpoint ===
      const scriptCheckpoint = this.getScriptCheckpointConfig(
        screenplay, wordCount, durationCheck, hookData,
      );
      await this.requireApproval(
        checkpoints, scriptCheckpoint.name, scriptCheckpoint.payload,
        { screenplay, ...hookData },
      );

      // === Visual generation ===
      const visuals = await this.generateVisuals(
        ctx, screenplay, breakdownResult, metadata,
      );

      // Shotlist update
      state.shotlist = visuals.map((v, i) => ({
        id: `shot_${i}`,
        sceneId: v.sceneId,
        shotNumber: i + 1,
        description: screenplay[i]?.action ?? '',
        cameraAngle: this.config.shotDefaults.cameraAngle,
        movement: this.config.shotDefaults.movement,
        lighting: this.config.shotDefaults.lighting,
        dialogue: this.buildShotDialogue(screenplay[i]),
        imageUrl: v.imageUrl,
      }));
      state.currentStep = 'shotlist';
      state.updatedAt = Date.now();
      storyModeStore.set(sessionId, state);

      // === Hook: After visual generation (beat alignment, etc.) ===
      const postVisualData = await this.afterVisualGeneration(
        ctx, visuals, screenplay, hookData,
      );
      Object.assign(hookData, postVisualData);

      // === Visual checkpoint ===
      const visualCheckpoint = this.getVisualCheckpointConfig(visuals, screenplay, hookData);
      await this.requireApproval(
        checkpoints, visualCheckpoint.name, visualCheckpoint.payload,
        { screenplay, visuals, ...hookData },
      );

      // === Narration ===
      const { scenes, narrationSegments } = await this.generateNarration(
        ctx, screenplay, durationCheck, hookData,
      );

      // === Assembly ===
      const totalDuration = narrationSegments.reduce((sum, s) => sum + s.audioDuration, 0);
      const assemblyData = await this.buildAssembly(
        ctx, totalDuration, screenplay, narrationSegments, hookData,
      );

      // === Final checkpoint ===
      await this.requireApproval(
        checkpoints, 'final-assembly',
        {
          sceneCount: screenplay.length,
          visualCount: visuals.length,
          narrationCount: narrationSegments.length,
          totalDuration,
        },
        { screenplay, visuals, narrationSegments, ...hookData },
      );

      // === Finalize ===
      state.currentStep = 'production';
      state.updatedAt = Date.now();
      state.checkpoints = checkpoints.getAllCheckpoints();
      // Keep the final state in the store — callers read it by sessionId to
      // resume/inspect the completed session. (Only failed runs are evicted.)
      storyModeStore.set(sessionId, state);

      checkpoints.dispose();

      const pipelineData: PipelineData = {
        screenplay, breakdownResult, screenplayResult,
        visuals, narrationSegments, scenes, totalDuration,
        shotlist: state.shotlist, wordCount, durationCheck,
        assemblyData, hookData,
      };

      this.log.info(`${this.config.loggerName} complete: ${screenplay.length} scenes, ${visuals.length} visuals`);
      return this.buildSuccessResult(sessionId, pipelineData);

    } catch (error) {
      checkpoints.dispose();
      storyModeStore.delete(sessionId);

      if (error instanceof PipelineRejectedError) {
        this.log.info(`${error.phase} rejected by user`);
        return { success: false, error: error.message, partialResults: error.partialResults };
      }

      const msg = error instanceof Error ? error.message : String(error);
      this.log.error(`${this.config.loggerName} failed:`, msg);
      return { success: false, error: msg };
    }
  }

  // --------------------------------------------------------------------------
  // Shared helpers
  // --------------------------------------------------------------------------

  /**
   * Require user approval via checkpoint. Throws PipelineRejectedError if rejected.
   */
  protected async requireApproval(
    checkpoints: CheckpointSystem,
    phase: string,
    payload: Record<string, unknown>,
    partialResults: Record<string, unknown>,
  ): Promise<void> {
    const approval = await checkpoints.createCheckpoint(phase, payload);
    if (!approval.approved) {
      throw new PipelineRejectedError(phase, partialResults);
    }
  }

  /** Generate visuals in parallel for all screenplay scenes */
  protected async generateVisuals(
    ctx: PipelineContext,
    screenplay: ScreenplayScene[],
    breakdownResult: Record<string, unknown>,
    metadata: FormatMetadata,
  ): Promise<Array<{ sceneId: string; imageUrl: string }>> {
    const acts = (breakdownResult as any).acts ?? [];
    // Brief characters drive cross-scene visual continuity. A character only
    // appears in scenes that reference it (selectSceneSubjects); the matched
    // lead also seeds generation so recurring people stay on-model.
    const characters = ctx.brief.narrative?.characters ?? [];

    const makeTask = (
      scene: ScreenplayScene,
      i: number,
      lockedStyle?: ExtractedStyleOverride,
    ): Task<{ sceneId: string; imageUrl: string }> => ({
      id: `visual_${i}`,
      type: 'visual' as const,
      priority: 1,
      retryable: true,
      timeout: 60_000,
      execute: async () => {
        // Include dialogue speakers in the match text — a character may speak in
        // a scene without being named in the action prose.
        const speakers = scene.dialogue.map(d => d.speaker).join(' ');
        const sceneText = `${scene.heading} ${scene.action} ${speakers}`;
        const subjects = selectSceneSubjects(sceneText, characters);

        // When a locked style is present (extracted from the anchor frame), the
        // palette/lighting/texture/mood are pinned so every later scene shares
        // one consistent grade instead of drifting frame-to-frame.
        const guide = buildImageStyleGuide({
          scene: scene.action,
          subjects,
          style: this.getVisualStyle(ctx, i),
          background: scene.heading,
          mood: lockedStyle?.moodKeywords?.length
            ? lockedStyle.moodKeywords.join(', ')
            : (acts[i]?.emotionalHook ?? this.config.defaultMood),
          ...(lockedStyle?.colorPalette?.length ? { color_palette: lockedStyle.colorPalette } : {}),
          ...(lockedStyle?.lighting ? { lighting: { source: lockedStyle.lighting, quality: 'consistent' } } : {}),
          ...(lockedStyle?.texture ? { textures: [lockedStyle.texture] } : {}),
        });

        // Pass the scene's lead character as globalSubject so getCharacterSeed
        // gives that person a stable seed across the scenes they appear in
        // (preserves variety for scenes with different/no characters).
        const anchorSubject = subjects[0]?.description ?? '';

        const imageUrl = await generateImageFromPrompt(
          scene.action,
          this.getVisualStyle(ctx, i),
          anchorSubject,
          this.config.aspectRatio,
          true,
          undefined,
          ctx.sessionId,
          i,
          guide,
        );
        return { sceneId: scene.id, imageUrl };
      },
    });

    const runOptions = {
      concurrencyLimit: metadata.concurrencyLimit,
      retryAttempts: 2,
      retryDelay: this.config.retryDelay,
      exponentialBackoff: true,
    };

    // Cross-scene palette/lighting lock: render the first scene as an anchor,
    // extract its actual visual style, then pin that style onto the remaining
    // scenes so the whole piece shares one consistent grade. Mirrors the story
    // pipeline's anchor-extract approach (contentTools.ts). Any failure falls
    // back to ungraded parallel generation so reliability is never reduced.
    let lockedStyle: ExtractedStyleOverride | undefined;
    // Index-stable slots so the returned visuals stay in screenplay order
    // (the shotlist matches visuals against screenplay positionally).
    const slots: Array<{ sceneId: string; imageUrl: string } | undefined> =
      new Array(screenplay.length).fill(undefined);
    let anchored = false;

    if (screenplay.length > 1) {
      const [anchorResult] = await this.parallelEngine.execute(
        [makeTask(screenplay[0]!, 0)],
        runOptions,
      );
      if (anchorResult?.success && anchorResult.data) {
        slots[0] = anchorResult.data;
        anchored = true;
        try {
          const vs = await extractVisualStyle(anchorResult.data.imageUrl, ctx.sessionId);
          lockedStyle = {
            colorPalette: vs.colorPalette,
            lighting: vs.lighting,
            texture: vs.texture,
            moodKeywords: vs.moodKeywords,
          };
          this.log.info(`Style locked from anchor: ${vs.colorPalette.join(', ')}`);
        } catch (err) {
          this.log.warn('Anchor style extraction failed — scenes will use per-scene styling', err);
        }
      }
    }

    // Scenes still needing a visual (all of them, or scenes 1..n after the anchor).
    const remaining = screenplay
      .map((scene, i) => ({ scene, i }))
      .filter(({ i }) => !(anchored && i === 0));

    const remainingResults = await this.parallelEngine.execute(
      remaining.map(({ scene, i }) => makeTask(scene, i, lockedStyle)),
      runOptions,
    );
    // The engine groups results by status (not input order), so match each
    // result back to its scene slot by taskId (`visual_<i>`) rather than by
    // position — this keeps every image aligned to its own scene.
    const dataByTaskId = new Map(
      remainingResults.filter(r => r.success && r.data).map(r => [r.taskId, r.data!]),
    );
    for (const { i } of remaining) {
      const data = dataByTaskId.get(`visual_${i}`);
      if (data) slots[i] = data;
    }

    const visuals = slots.filter((v): v is { sceneId: string; imageUrl: string } => v !== undefined);

    const failedCount = screenplay.length - visuals.length;
    if (failedCount > 0) {
      this.log.warn(`${failedCount} visual(s) failed to generate`);
    }
    this.log.info(`Visuals generated: ${visuals.length}/${screenplay.length}`);

    return visuals;
  }

  /** Generate narration for all scenes */
  protected async generateNarration(
    ctx: PipelineContext,
    screenplay: ScreenplayScene[],
    durationCheck: { estimatedSeconds: number },
    _hookData?: Record<string, unknown>,
  ): Promise<{ scenes: Scene[]; narrationSegments: NarrationSegment[] }> {
    const scenes: Scene[] = screenplay.map((s, i) => ({
      id: s.id,
      name: s.heading,
      duration: durationCheck.estimatedSeconds / screenplay.length,
      visualDescription: s.action,
      narrationScript: s.dialogue.map(d => d.text).join(' '),
      emotionalTone: this.config.emotionalTone as any,
    }));

    const voiceConfig = getFormatVoiceForLanguage(this.config.formatId, ctx.language);
    const baseNarratorConfig: NarratorConfig = {
      defaultVoice: voiceConfig.voiceName,
      videoPurpose: this.config.videoPurpose,
      language: ctx.language as LanguageCode,
      styleOverride: voiceConfig.stylePrompt,
    };

    // The emotional arc shapes per-scene delivery. The narrator VOICE stays
    // fixed (scene.emotionalTone is constant); only the director-note emotion
    // shifts beat-to-beat so the read rises and falls like a professional VO
    // instead of one flat tone across the whole piece.
    const arc = ctx.brief.narrative?.arc ?? [];

    const narrationSegments: NarrationSegment[] = [];
    for (let i = 0; i < scenes.length; i++) {
      if (ctx.cancelled) break;
      const scene = scenes[i]!;
      const sceneConfig = this.applyArcTone(
        baseNarratorConfig, voiceConfig.stylePrompt, arc, i, scenes.length,
      );
      try {
        const segment = await narrateScene(scene, sceneConfig, ctx.sessionId);
        narrationSegments.push(segment);
      } catch (err) {
        this.log.warn(`Narration failed for scene ${scene.id}:`, err);
      }
    }

    this.log.info(`Narration complete: ${narrationSegments.length}/${scenes.length} segments`);
    return { scenes, narrationSegments };
  }

  /**
   * Layer the emotional arc onto a scene's narration config.
   *
   * Maps the scene to its arc beat (proportionally) and folds that beat's
   * emotional tone into the director note's `emotion`, preserving the format's
   * persona/pacing/voice. Returns the base config unchanged when there's no arc.
   */
  protected applyArcTone(
    base: NarratorConfig,
    baseStyle: StylePrompt | undefined,
    arc: ArcBeat[],
    sceneIndex: number,
    sceneCount: number,
  ): NarratorConfig {
    if (arc.length === 0) return base;

    const beatIndex = Math.min(
      arc.length - 1,
      Math.floor((sceneIndex * arc.length) / Math.max(sceneCount, 1)),
    );
    const beatTone = arc[beatIndex]?.emotionalTone?.trim();
    if (!beatTone) return base;

    const baseEmotion = baseStyle?.emotion?.trim();
    const emotion = baseEmotion
      ? `${baseEmotion}, carrying a sense of ${beatTone}`
      : beatTone;

    return { ...base, styleOverride: { ...baseStyle, emotion } };
  }

  // --------------------------------------------------------------------------
  // Overridable hooks — subclasses provide format-specific behavior
  // --------------------------------------------------------------------------

  /**
   * Hook: Runs before script generation. Override for research, lyrics analysis, etc.
   * Return value is stored in hookData and passed to all subsequent hooks.
   */
  protected async beforePipeline(_ctx: PipelineContext): Promise<Record<string, unknown>> {
    return {};
  }

  /**
   * Hook: Additional format options merged into FormatAwareGenerationOptions.
   * Override to add researchSummary, researchCitations, etc.
   */
  protected getFormatOptions(
    _ctx: PipelineContext,
    _hookData: Record<string, unknown>,
  ): Record<string, unknown> {
    return {};
  }

  /**
   * Hook: After script generation. Override for CTA extraction, beat metadata, etc.
   * Returned data is merged into hookData.
   */
  protected async afterScriptGeneration(
    _ctx: PipelineContext,
    _screenplay: ScreenplayScene[],
    _screenplayResult: Record<string, unknown>,
    _breakdownResult: Record<string, unknown>,
    _durationCheck: { valid: boolean; message?: string; estimatedSeconds: number },
    _hookData: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return {};
  }

  /**
   * Hook: After visual generation. Override for beat alignment, etc.
   * Returned data is merged into hookData.
   */
  protected async afterVisualGeneration(
    _ctx: PipelineContext,
    _visuals: Array<{ sceneId: string; imageUrl: string }>,
    _screenplay: ScreenplayScene[],
    _hookData: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return {};
  }

  /**
   * Returns the visual style string for a given scene index.
   * Override if style depends on request.genre (e.g., music video).
   */
  protected getVisualStyle(ctx: PipelineContext, _sceneIndex: number): string {
    return ctx.request.visualStyle ?? this.config.visualStyle;
  }

  /**
   * Build the breakdown summary string for StoryModeState.
   * Override if breakdown acts have different field names (e.g., chapterTitle).
   */
  protected buildBreakdownSummary(breakdownResult: Record<string, unknown>): string {
    const acts = (breakdownResult as any).acts ?? [];
    return acts.map((a: any) => `${a.title}: ${a.narrativeBeat}`).join('\n');
  }

  /**
   * Extract dialogue text for a shotlist entry.
   * Default: first dialogue line. Override for different join strategy.
   */
  protected buildShotDialogue(scene?: ScreenplayScene): string {
    return scene?.dialogue[0]?.text ?? '';
  }

  /**
   * Build assembly rules and format-specific assembly data.
   * Override to add CTA markers, chapter markers, beat metadata, etc.
   */
  protected async buildAssembly(
    _ctx: PipelineContext,
    totalDuration: number,
    _screenplay: ScreenplayScene[],
    _narrationSegments: NarrationSegment[],
    _hookData: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return { assemblyRules: buildAssemblyRules(this.config.formatId, { totalDuration }) };
  }

  /**
   * Build the visual checkpoint config. Override for format-specific payload
   * (e.g., music video includes lyrics per visual).
   */
  protected getVisualCheckpointConfig(
    visuals: Array<{ sceneId: string; imageUrl: string }>,
    screenplay: ScreenplayScene[],
    _hookData: Record<string, unknown>,
  ): { name: string; payload: Record<string, unknown> } {
    return {
      name: 'visual-preview',
      payload: {
        visualCount: visuals.length,
        totalScenes: screenplay.length,
        visuals: visuals.map(v => ({ sceneId: v.sceneId, imageUrl: v.imageUrl })),
      },
    };
  }

  // --------------------------------------------------------------------------
  // Abstract methods — every subclass must implement
  // --------------------------------------------------------------------------

  /**
   * Return the script checkpoint name and payload.
   * Each format names its first checkpoint differently and includes different data.
   */
  protected abstract getScriptCheckpointConfig(
    screenplay: ScreenplayScene[],
    wordCount: number,
    durationCheck: { valid: boolean; message?: string; estimatedSeconds: number },
    hookData: Record<string, unknown>,
  ): { name: string; payload: Record<string, unknown> };

  /**
   * Build the final success result with format-specific fields.
   */
  protected abstract buildSuccessResult(
    sessionId: string,
    data: PipelineData,
  ): PipelineResult;
}
