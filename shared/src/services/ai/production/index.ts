/**
 * Production Agent - Modular Entry Point
 *
 * This module re-exports all production agent functionality from the modular
 * structure. Import from this file instead of individual modules for cleaner imports.
 *
 * @example
 * import {
 *   runProductionAgent,
 *   ProductionState,
 *   productionTools
 * } from './production';
 */

// --- Interfaces (Step 1.2–1.4) ---
export {
    type ToolExecutionContext,
    type ProductionRepository,
    type StoryModeRepository,
    type LLMService,
    type LLMMessage,
    type LLMResponse,
    type LLMToolCall,
    type LLMToolDefinition,
    type ToolResult,
} from "./interfaces";

// --- Repository Implementations (Step 1.3) ---
export {
    InMemoryProductionRepository,
    InMemoryStoryModeRepository,
    productionRepository,
    storyModeRepository,
} from "./repositories";

// --- Pure Logic Layer (Step 1.1) ---
export * as ToolLogic from "./tools/logic";

// --- Types ---
export {
    // Schemas (PascalCase as defined)
    PlanVideoSchema,
    NarrateScenesSchema,
    GenerateVisualsSchema,
    PlanSFXSchema,
    ValidatePlanSchema,
    AdjustTimingSchema,
    GenerateVideoSchema,
    AnimateImageSchema,
    GenerateMusicSchema,
    StoryModeSchema,
    VerifyCharacterConsistencySchema,

    // Interfaces
    type ProductionState,
    type ProductionProgress,
    type StoryModeState,

    // Helper functions
    createInitialState,
} from "./types";

// --- Store ---
export {
    productionStore,
    storyModeStore,
    getProductionSession as getProductionSessionFromStore,
    clearProductionSession as clearProductionSessionFromStore,
    initializeProductionSession,
    updateProductionSession,
    flushPendingPersistence,
} from "./store";

// --- Utilities ---
export {
    detectLanguageFromText,
    generateSessionId,
    validateContentPlanId,
    isValidSessionId,
    createStepIdentifier,
} from "./utils";

// --- Tools ---
export {
    // Content Tools
    planVideoTool,
    narrateScenesTool,
    validatePlanTool,
    adjustTimingTool,
    generateVisualsTool,
    planSFXTool,
    // Progress callback (used by tools)
    setGlobalProgressCallback,
    getGlobalProgressCallback,
} from "./tools/contentTools";

export {
    // Media Tools
    generateVideoTool,
    animateImageTool,
    generateMusicTool,
} from "./tools/mediaTools";

export {
    // Status Tools
    getProductionStatusTool,
    markCompleteTool,
} from "./tools/statusTools";

export {
    // Story Tools
    generateBreakdownTool,
    createScreenplayTool,
    generateCharactersTool,
    generateShotlistTool,
    verifyCharacterConsistencyTool,
} from "./tools/storyTools";

// --- Tool Registration ---
export {
    productionTools,
    storyModeTools,
    toolMap,
    registerProductionTools,
    toolRegistry,
    ToolGroup,
    createToolDefinition,
} from "./toolRegistration";

// --- Agent Core ---
export {
    runProductionAgentWithSubagents,
    getProductionSession,
    clearProductionSession,
    checkResultCache,
} from "./agentCore";

// --- Story Service (direct tool invocations, replaces runProductionAgent) ---
export {
    invokeGenerateBreakdown,
    invokeCreateScreenplay,
    invokeGenerateCharacters,
    invokeGenerateShotlist,
    invokeVerifyCharacterConsistency,
    invokeRegenerateScene,
    type StoryToolResult,
} from "./storyService";

// --- Story Pipeline Orchestrator (Phase 5 step 1) ---
// NOTE: runStoryPipeline moved to @studio/client (it drives the client-only
// storyPipelineMachine). Import it from @studio/client/src/services/ai/
// production/storyOrchestrator instead.

// --- Re-exports from external modules ---
export {
    analyzeIntent,
    generateIntentHint,
    detectYouTubeUrl,
    shouldAnimate,
    shouldGenerateMusic,
    extractStyle,
    type IntentDetectionResult,
} from "../../agent/intentDetection";

export {
    type ToolError,
    type PartialSuccessReport,
    type RecoveryStrategy,
    type ErrorCategory,
    ErrorTracker,
    formatErrorsForResponse,
    getRecoveryStrategy,
    classifyError,
} from "../../agent/errorRecovery";

// --- Orchestration (merged from services/orchestration/) ---
export * from "./orchestratorTypes";
export * from "./productionApi";
export * from "./parallelExecutionEngine";
