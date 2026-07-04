/**
 * XState Machine Type Definitions — Canonical events and contexts
 *
 * This module defines the typed context schemas and event discriminants
 * for all 6 state machines identified in the pre-migration audit.
 *
 * These are pure type-level definitions with zero runtime impact.
 * They will be used by XState `setup()` calls in subsequent migration phases.
 *
 * Machines:
 *   1. productionPipeline  — Supervisor + subagent orchestration
 *   2. contentQualityLoop  — Nested quality validation cycle (inside #1)
 *   3. jobLifecycle        — Server-side render job state machine
 *   4. parallelExecution   — Task queue engine per-task lifecycle
 *   5. storyPipeline       — Story mode sequential pipeline
 *   6. generation          — Client-side generation stage tracking
 */

import type { ContentPlan, NarrationSegment, ValidationResult, Scene, Character } from '../types';
import type { ProductionState, ProductionProgress } from '../services/ai/production/types';
import type { ProductionConfig, ProductionStage as OrchestratorProductionStage } from '../services/ai/production/orchestratorTypes';
import type { GenerationStage, ExportFormat, ExportQuality } from '../types/generation';
import type { TaskType, TaskState, Task, ExecutionProgress } from '../services/ai/production/parallelExecutionEngine';
import type { StoryStep, ScreenplayScene, StoryState } from '../types/story';
import type { ShotlistEntry } from '../types/story';
import type { VideoFormat, CheckpointState } from '../types/pipeline';
import type { StoryModeState } from '../services/ai/production/types';

// ============================================================================
// Re-exported domain types for machine consumers
// ============================================================================

export type {
    ContentPlan,
    NarrationSegment,
    ValidationResult,
    Scene,
    Character,
} from '../types';

export type {
    ProductionState,
    ProductionProgress,
    StoryModeState,
} from '../services/ai/production/types';

export type {
    ProductionConfig,
    ProductionStage as OrchestratorProductionStage,
} from '../services/ai/production/orchestratorTypes';

export type {
    GenerationStage,
    ExportFormat,
    ExportQuality,
} from '../types/generation';

export type {
    TaskType,
    TaskState,
    Task,
    ExecutionProgress,
} from '../services/ai/production/parallelExecutionEngine';

export type {
    StoryStep,
    ScreenplayScene,
    StoryState,
} from '../types/story';

export type {
    VideoFormat,
    CheckpointState,
} from '../types/pipeline';

// ============================================================================
// Server types inlined (server/ is a separate package, can't import directly)
// ============================================================================

export type JobStatus =
    | 'pending'
    | 'uploading'
    | 'queued'
    | 'recovering'
    | 'encoding'
    | 'complete'
    | 'failed';

export interface FrameChecksum {
    frameIndex: number;
    checksum: string;
    size: number;
}

export interface EncodingConfig {
    fps: number;
    encoder: 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'libx264';
    width?: number;
    height?: number;
    quality?: number;
}

export interface JobProgress {
    jobId: string;
    status: JobStatus;
    progress: number;
    message: string;
    currentFrame?: number;
    totalFrames?: number;
    encodingSpeed?: string;
    estimatedTimeRemaining?: number;
    error?: string;
}

// ============================================================================
// Machine 1: Production Pipeline (Supervisor + Subagents)
// ============================================================================

export type SubagentName =
    | 'import'
    | 'content'
    | 'media'
    | 'enhancement_export';

export interface SubagentResult {
    completedStage: SubagentName;
    data?: Record<string, unknown>;
}

export interface IntentResult {
    requiresImport: boolean;
    topic: string;
    targetDuration?: number;
    style?: string;
    mood?: string;
    language?: string;
}

export interface ProductionMachineContext {
    sessionId: string | null;
    userRequest: string;
    completedStages: SubagentName[];
    productionState: ProductionState;
    iteration: number;
    maxIterations: number;
    errors: ProductionError[];
    qualityScore: number;
    qualityIterations: number;
    progress: ProductionProgressValue;
}

export interface ProductionProgressValue {
    stage: string;
    message: string;
    percentage: number;
}

export interface ProductionError {
    stage: string;
    message: string;
    recoverable: boolean;
    timestamp: number;
}

export type ProductionEvent =
    | { type: 'START'; userRequest: string; sessionId?: string }
    | { type: 'INTENT_ANALYZED'; intent: IntentResult }
    | { type: 'SESSION_CREATED'; sessionId: string }
    | { type: 'IMPORT_COMPLETED'; result: SubagentResult }
    | { type: 'IMPORT_SKIPPED' }
    | { type: 'IMPORT_FAILED'; error: Error }
    | { type: 'CONTENT_INIT_COMPLETE' }
    | { type: 'CONTENT_PLAN_CREATED'; contentPlan: ContentPlan }
    | { type: 'NARRATION_COMPLETE'; segments: NarrationSegment[] }
    | { type: 'QUALITY_SCORED'; score: number; suggestions: string[] }
    | { type: 'QUALITY_PASSED'; score: number }
    | { type: 'QUALITY_FAILED'; score: number; suggestions: string[] }
    | { type: 'TIMING_ADJUSTED'; adjustedPlan: ContentPlan }
    | { type: 'CONTENT_COMPLETED'; result: SubagentResult }
    | { type: 'MEDIA_COMPLETED'; result: SubagentResult }
    | { type: 'MEDIA_FAILED'; error: Error }
    | { type: 'ENHANCEMENT_EXPORT_COMPLETED'; result: SubagentResult }
    | { type: 'ENHANCEMENT_EXPORT_FAILED'; error: Error }
    | { type: 'STAGE_COMPLETED'; stage: SubagentName; result: SubagentResult }
    | { type: 'STAGE_FAILED'; stage: SubagentName; error: Error }
    | { type: 'TOOL_EXECUTED'; toolName: string; result: unknown }
    | { type: 'TOOL_FAILED'; toolName: string; error: Error }
    | { type: 'ITERATION_LIMIT_REACHED' }
    | { type: 'CANCEL' }
    | { type: 'RETRY' };

// ============================================================================
// Machine 2: Content Quality Loop (Hierarchical, nested within Machine 1)
// ============================================================================

export interface ContentQualityContext {
    contentPlan: ContentPlan | null;
    narrationSegments: NarrationSegment[];
    qualityScore: number;
    qualityIterations: number;
    maxQualityIterations: number;
    consecutivePlanVideoCalls: number;
    planVideoResult: unknown;
}

export type ContentQualityEvent =
    | { type: 'PLAN_CREATED'; contentPlan: ContentPlan }
    | { type: 'NARRATION_COMPLETE'; segments: NarrationSegment[] }
    | { type: 'VALIDATION_RESULT'; result: ValidationResult }
    | { type: 'ADJUST_TIMING' }
    | { type: 'TIMING_ADJUSTED'; adjustedPlan: ContentPlan }
    | { type: 'QUALITY_PASSED' }
    | { type: 'QUALITY_FAILED'; score: number; suggestions: string[] }
    | { type: 'DEDUP_TRIGGERED' }
    | { type: 'STUCK_DETECTED' }
    | { type: 'MAX_ITERATIONS_REACHED' };

// ============================================================================
// Machine 3: Job Lifecycle (Server-Side Render Queue)
// ============================================================================

export interface JobLifecycleContext {
    jobId: string;
    sessionId: string;
    status: JobStatus;
    config: EncodingConfig;
    frameManifest: {
        totalFrames: number;
        receivedFrames: number;
        checksums: Record<number, FrameChecksum>;
        validated: boolean;
        missingFrames: number[];
    };
    progress: number;
    currentFrame: number;
    retryCount: number;
    maxRetries: number;
    workerId: string | null;
    lastHeartbeat: number | null;
    lastError: string | null;
    createdAt: number;
    startedAt: number | null;
    completedAt: number | null;
    outputPath: string | null;
}

export type JobLifecycleEvent =
    | { type: 'CREATE'; sessionId: string; config: Partial<EncodingConfig> }
    | { type: 'CHUNK_RECEIVED'; frameIndex: number; checksum: FrameChecksum }
    | { type: 'FINALIZE'; totalFrames: number }
    | { type: 'RECOVERY_PASS_1'; jobId: string }
    | { type: 'RECOVERY_PASS_2'; jobId: string }
    | { type: 'WORKER_READY'; workerId: string }
    | { type: 'HEARTBEAT'; workerId: string }
    | { type: 'PROGRESS_UPDATE'; progress: number; currentFrame: number; encodingSpeed?: string }
    | { type: 'ENCODING_COMPLETE'; outputPath: string; outputSize: number }
    | { type: 'ENCODING_FAILED'; error: string }
    | { type: 'TIMEOUT' }
    | { type: 'STALL' }
    | { type: 'RETRY' }
    | { type: 'CLEANUP' };

// ============================================================================
// Machine 4: Parallel Execution (Per-Task Lifecycle)
// ============================================================================

export interface ParallelTaskContext {
    taskId: string;
    taskType: TaskType;
    state: TaskState;
    attempts: number;
    maxAttempts: number;
    startTime: number | null;
    endTime: number | null;
    result: unknown;
    error: Error | null;
}

export type ParallelTaskEvent =
    | { type: 'START' }
    | { type: 'EXECUTE' }
    | { type: 'SUCCESS'; result: unknown }
    | { type: 'FAILURE'; error: Error }
    | { type: 'RETRY' }
    | { type: 'MAX_RETRIES_EXCEEDED' }
    | { type: 'CANCEL' };

export interface ParallelEngineContext {
    executionId: string;
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    inProgressTasks: number;
    queuedTasks: number;
    concurrencyLimit: number;
    isCancelled: boolean;
}

export type ParallelEngineEvent =
    | { type: 'SUBMIT_TASKS'; count: number }
    | { type: 'TASK_STARTED'; taskId: string }
    | { type: 'TASK_COMPLETED'; taskId: string; result: unknown }
    | { type: 'TASK_FAILED'; taskId: string; error: Error }
    | { type: 'TASK_RETRIED'; taskId: string }
    | { type: 'ALL_COMPLETE' }
    | { type: 'CANCEL' };

// ============================================================================
// Machine 5: Story Pipeline
// ============================================================================

/**
 * Story pipeline steps. The set mirrors the four direct-tool calls exposed by
 * `storyService` (`invokeGenerateBreakdown`, `invokeCreateScreenplay`,
 * `invokeGenerateCharacters`, `invokeGenerateShotlist`) plus the bookend
 * `idle`/`complete`/`error` states.
 *
 * Earlier scaffolds also listed `voiceover`/`visuals`/`character_refs`, but
 * `storyService` has no tools backing those — they were aspirational. The
 * Phase 5 migration realigns the machine with the code that actually runs.
 */
export type StoryPipelineStep =
    | 'idle'
    | 'breakdown'
    | 'screenplay'
    | 'characters'
    | 'shotlist'
    | 'complete'
    | 'error';

export interface StoryPipelineContext {
    sessionId: string;
    topic: string;
    formatId?: VideoFormat;
    genre?: string;
    language?: 'ar' | 'en';
    targetDurationSeconds?: number;
    breakdown: string | null;
    screenplay: ScreenplayScene[];
    characters: Character[];
    shotlist: ShotlistEntry[];
    currentStep: StoryPipelineStep;
    error: string | null;
}

export type StoryPipelineEvent =
    | { type: 'START'; topic: string; sessionId?: string; formatId?: VideoFormat; genre?: string; language?: 'ar' | 'en'; targetDurationSeconds?: number }
    | { type: 'BREAKDOWN_COMPLETE'; breakdown: string; sessionId: string }
    | { type: 'SCREENPLAY_COMPLETE'; scenes: ScreenplayScene[] }
    | { type: 'CHARACTERS_COMPLETE'; characters: Character[] }
    | { type: 'SHOTLIST_COMPLETE'; shotlist: ShotlistEntry[] }
    | { type: 'STEP_FAILED'; step: StoryPipelineStep; error: string }
    | { type: 'CANCEL' };

// ============================================================================
// Machine 6: Generation (Client-Side Zustand Replacement)
// ============================================================================

export type GenerationMachineState =
    | 'idle'
    | 'transcribing'
    | 'planning'
    | 'generatingImages'
    | 'generatingMusic'
    | 'complete'
    | 'error';

export interface GenerationMachineContext {
    progress: number;
    message: string;
    error: string | null;
    currentScene: number;
    totalScenes: number;
}

export type GenerationMachineEvent =
    | { type: 'START_TRANSCRIPTION' }
    | { type: 'TRANSCRIPTION_COMPLETE' }
    | { type: 'START_PLANNING' }
    | { type: 'PLANNING_COMPLETE' }
    | { type: 'START_IMAGE_GENERATION'; totalScenes: number }
    | { type: 'IMAGE_PROGRESS'; currentScene: number }
    | { type: 'IMAGE_GENERATION_COMPLETE' }
    | { type: 'START_MUSIC_GENERATION' }
    | { type: 'MUSIC_GENERATION_COMPLETE' }
    | { type: 'ERROR'; error: string }
    | { type: 'RESET' };

// ============================================================================
// Machine 7: Export (Client-Side Zustand Replacement)
// ============================================================================

export type ExportMachineState =
    | 'idle'
    | 'configuring'
    | 'initializing'
    | 'uploading'
    | 'queued'
    | 'encoding'
    | 'finalizing'
    | 'complete'
    | 'cancelled'
    | 'error';

export interface ExportMachineContext {
    format: ExportFormat;
    quality: ExportQuality;
    aspectRatio: '16:9' | '9:16' | '1:1';
    includeAudio: boolean;
    progress: number;
    exportedUrl: string | null;
    jobId: string | null;
    error: string | null;
}

export type ExportMachineEvent =
    | { type: 'CONFIGURE'; format?: ExportFormat; quality?: ExportQuality; aspectRatio?: '16:9' | '9:16' | '1:1'; includeAudio?: boolean }
    | { type: 'START_EXPORT'; jobId: string }
    | { type: 'UPLOAD_PROGRESS'; framesUploaded: number; totalFrames: number }
    | { type: 'UPLOAD_COMPLETE' }
    | { type: 'QUEUED' }
    | { type: 'ENCODING_PROGRESS'; progress: number; currentFrame?: number; totalFrames?: number }
    | { type: 'ENCODING_COMPLETE'; outputPath: string }
    | { type: 'FINALIZING' }
    | { type: 'EXPORT_COMPLETE'; url: string }
    | { type: 'CANCEL' }
    | { type: 'ERROR'; error: string }
    | { type: 'RESET' };

// ============================================================================
// SSE Client States (Supporting Machine for Production Pipeline)
// ============================================================================

export type SSEClientState =
    | 'disconnected'
    | 'connecting'
    | 'connected'
    | 'reconnecting'
    | 'polling';

export interface SSEClientContext {
    url: string;
    reconnectAttempts: number;
    maxReconnectAttempts: number;
    pollingAttempts: number;
    maxPollingAttempts: number;
    lastEventId: string | null;
}

export type SSEClientEvent =
    | { type: 'CONNECT'; url: string }
    | { type: 'CONNECTED' }
    | { type: 'EVENT_RECEIVED'; data: unknown; eventId?: string }
    | { type: 'COMPLETE' }
    | { type: 'DISCONNECTED' }
    | { type: 'CONNECTION_ERROR'; error: Error }
    | { type: 'FALLBACK_TO_POLLING' }
    | { type: 'POLL_SUCCESS'; data: unknown }
    | { type: 'POLL_FAILURE'; error: Error }
    | { type: 'MAX_RETRIES_EXCEEDED' }
    | { type: 'DISCONNECT' };
