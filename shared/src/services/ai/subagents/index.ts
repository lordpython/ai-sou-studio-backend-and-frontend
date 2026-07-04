/**
 * Subagent System - Base Types and Interfaces
 *
 * This module provides the foundational types and interfaces for the multi-agent
 * production system based on the supervisor + subagent pattern from LangChain.
 *
 * Architecture:
 * - Supervisor Agent: Orchestrates workflow and routes to specialized subagents
 * - Import Subagent: Handles YouTube/audio import and transcription
 * - Content Subagent: Creates content plan, generates narration, validates quality
 * - Media Subagent: Generates visuals, animation, music, and SFX
 * - Enhancement/Export Subagent: Post-processes, mixes audio, exports video
 */

import { StructuredTool } from "@langchain/core/tools";
import { ToolError } from "../../agent/errorRecovery";
// Import from leaf modules, NOT the ../production barrel: the barrel pulls in
// agentCore → supervisorAgent → stageContracts → this module, and that cycle
// leaves SubagentName undefined during stageContracts' module evaluation.
import { ProductionProgress } from "../production/types";
import { flushPendingPersistence } from "../production/store";
import { agentLogger } from "../../infrastructure/logger";

const log = agentLogger.child('Subagent');

// Enum lives in a leaf module (see names.ts for why); re-exported here so
// existing importers keep working.
import { SubagentName } from "./names";
export { SubagentName };

/**
 * Completed stage information
 */
export interface CompletedStage {
  /** Name of the subagent that completed */
  subagent: SubagentName;
  /** When the stage completed */
  completedAt: number;
  /** Duration in milliseconds */
  duration: number;
  /** Whether the stage succeeded */
  success: boolean;
}

/**
 * User preferences for production
 */
export interface UserPreferences {
  /** Visual style (cinematic, anime, watercolor, etc.) */
  style?: string;
  /** Whether user wants animation */
  animation?: boolean;
  /** Whether user wants background music */
  music?: boolean;
  /** Whether user wants sound effects */
  sfx?: boolean;
  /** Whether user wants subtitles */
  subtitles?: boolean;
  /** Aspect ratio (16:9, 9:16, 1:1) */
  aspectRatio?: string;
  /** Export format (mp4, webm) */
  format?: string;
  /** Whether to upload to cloud */
  uploadToCloud?: boolean;
  /** Make cloud files public */
  makePublic?: boolean;
  /** ISO 639-1 language code (e.g. 'en', 'ar', 'he'). Propagated to content narration and subtitles. 'auto' = detect. */
  language?: string;
}

/**
 * Progress callback function type
 */
export type ProgressCallback = (progress: ProductionProgress) => void;

/**
 * Context passed to each subagent invocation
 */
export interface SubagentContext {
  /** Session ID for state management */
  sessionId: string | null;
  /** Instruction/task for the subagent */
  instruction: string;
  /** Stages that have already completed */
  priorStages: CompletedStage[];
  /** User preferences for this production */
  userPreferences: UserPreferences;
  /** Optional progress callback */
  onProgress?: ProgressCallback;
}

/**
 * Result returned by a subagent
 */
export interface SubagentResult {
  /** Whether the subagent succeeded */
  success: boolean;
  /** Session ID (created if null was passed in) */
  sessionId: string;
  /** Stage that was completed */
  completedStage: SubagentName;
  /** Errors encountered (if any) */
  errors?: ToolError[];
  /** Duration in milliseconds */
  duration: number;
  /** Human-readable message */
  message: string;
  /** Whether a fallback was applied */
  fallbackApplied?: boolean;
}

/**
 * Subagent interface
 *
 * Each specialized subagent implements this interface.
 */
export interface Subagent {
  /** Unique name of the subagent */
  name: SubagentName;
  /** Description of the subagent's capabilities */
  description: string;
  /** Tools available to this subagent */
  tools: StructuredTool[];
  /** System prompt for this subagent */
  systemPrompt: string;
  /** Maximum iterations for the subagent loop */
  maxIterations: number;
  /** Invoke the subagent with a context */
  invoke: (context: SubagentContext) => Promise<SubagentResult>;
}

/**
 * Subagent factory function type
 */
export type SubagentFactory = (apiKey: string) => Subagent;

/**
 * Recovery strategy for handling subagent failures
 */
export interface RecoveryStrategy {
  /** Whether to continue production if this subagent fails */
  continueOnFailure: boolean;
  /** Maximum retry attempts */
  maxRetries: number;
  /** Delay between retries in milliseconds */
  initialDelayMs: number;
  /** Fallback action to take if retries fail */
  fallbackAction?: string;
}

/**
 * Recovery policy per subagent — the single source of truth for retry/fallback
 * behavior. Previously this table was duplicated as prose in the supervisor
 * prompt (and drifted from it — e.g. the prompt said "RETRY once" while this
 * table has always retried twice). The prompt now only tells the LLM how to
 * react to the *result* of a delegation (see SUPERVISOR_AGENT_PROMPT's
 * "How to react to verification results" section); it no longer restates
 * these numbers, so there is nothing left to drift.
 */
const RECOVERY_TABLE: Record<SubagentName, RecoveryStrategy> = {
  [SubagentName.IMPORT]: {
    // Import is optional - can continue without it
    continueOnFailure: true,
    maxRetries: 2,
    initialDelayMs: 1000,
    fallbackAction: "Use topic-based workflow instead of import",
  },
  [SubagentName.CONTENT]: {
    // Content is critical - cannot continue without it
    continueOnFailure: false,
    maxRetries: 2,
    initialDelayMs: 1000,
    fallbackAction: undefined,
  },
  [SubagentName.MEDIA]: {
    // Media is critical but can use placeholders
    continueOnFailure: true,
    maxRetries: 2,
    initialDelayMs: 1000,
    fallbackAction: "Use placeholder visuals",
  },
  [SubagentName.ENHANCEMENT_EXPORT]: {
    // Export is critical but can return asset bundle
    continueOnFailure: true,
    maxRetries: 2,
    initialDelayMs: 1000,
    fallbackAction: "Return asset bundle for manual assembly",
  },
};

const DEFAULT_RECOVERY_STRATEGY: RecoveryStrategy = {
  continueOnFailure: false,
  maxRetries: 1,
  initialDelayMs: 1000,
};

/**
 * Get recovery strategy for a subagent
 */
export function getRecoveryStrategy(subagent: SubagentName): RecoveryStrategy {
  return RECOVERY_TABLE[subagent] ?? DEFAULT_RECOVERY_STRATEGY;
}

/**
 * Execute a subagent with error handling and retry logic
 */
export async function executeSubagent(
  subagent: Subagent,
  context: SubagentContext
): Promise<SubagentResult> {
  const strategy = getRecoveryStrategy(subagent.name);
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= strategy.maxRetries + 1; attempt++) {
    try {
      const result = await subagent.invoke(context);

      // Stage boundary: flush debounced persistence so a crash after this
      // point cannot lose the stage's output. Non-fatal — a persistence
      // failure must not count as a subagent failure and trigger a retry.
      const sessionId = result.sessionId || context.sessionId;
      if (sessionId) {
        try {
          await flushPendingPersistence(sessionId);
        } catch (persistError) {
          log.warn(`[Subagent:${subagent.name}] Stage-boundary flush failed (non-fatal):`, persistError);
        }
      }

      return result;
    } catch (error) {
      lastError = error as Error;
      log.error(`[Subagent:${subagent.name}] Attempt ${attempt} failed:`, error);

      if (attempt <= strategy.maxRetries) {
        const delay = strategy.initialDelayMs * Math.pow(2, attempt - 1);
        log.info(`[Subagent:${subagent.name}] Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  // All retries failed
  if (strategy.continueOnFailure && strategy.fallbackAction) {
    log.warn(
      `[Subagent:${subagent.name}] All retries failed. Applying fallback: ${strategy.fallbackAction}`
    );

    return {
      success: false,
      sessionId: context.sessionId || "",
      completedStage: subagent.name,
      errors: [
        {
          tool: subagent.name,
          error: lastError?.message || "Unknown error",
          category: "transient" as const,
          timestamp: Date.now(),
          retryCount: strategy.maxRetries,
          recoverable: false,
          fallbackApplied: strategy.fallbackAction,
        },
      ],
      duration: 0,
      message: `Fallback applied: ${strategy.fallbackAction}`,
      fallbackApplied: true,
    };
  }

  // Critical failure - throw error
  throw lastError || new Error(`Subagent ${subagent.name} failed after ${strategy.maxRetries} retries`);
}

/**
 * Calculate overall progress percentage based on subagent stage
 */
export function calculateOverallPercentage(
  subagent: SubagentName,
  subagentPercentage: number
): number {
  // Weight each stage (total should be 100%)
  const stageWeights = {
    [SubagentName.IMPORT]: 10, // Optional, quick
    [SubagentName.CONTENT]: 30, // Critical, complex
    [SubagentName.MEDIA]: 40, // Critical, slow
    [SubagentName.ENHANCEMENT_EXPORT]: 20, // Critical, medium
  };

  const stageOffsets = {
    [SubagentName.IMPORT]: 0,
    [SubagentName.CONTENT]: 10,
    [SubagentName.MEDIA]: 40,
    [SubagentName.ENHANCEMENT_EXPORT]: 80,
  };

  const weight = stageWeights[subagent];
  const offset = stageOffsets[subagent];

  return offset + (subagentPercentage / 100) * weight;
}

// Export subagent factory functions
export { createImportSubagent } from "./importSubagent";
export { createContentSubagent } from "./contentSubagent";
export { createMediaSubagent } from "./mediaSubagent";
export { createEnhancementExportSubagent } from "./enhancementExportSubagent";
export { runSupervisorAgent, type SupervisorOptions, type SupervisorResult } from "./supervisorAgent";
