/**
 * Supervisor Agent - Multi-Agent Orchestration
 *
 * The supervisor coordinates specialized subagents to complete video production workflows.
 * It analyzes user intent, routes to appropriate subagents, manages state transitions,
 * and consolidates progress reporting.
 *
 * Architecture:
 * SUPERVISOR (this agent)
 *  ├── delegate_to_import_subagent (optional)
 *  ├── delegate_to_content_subagent (required)
 *  ├── delegate_to_media_subagent (required)
 *  └── delegate_to_enhancement_export_subagent (required)
 *
 * Based on LangChain's supervisor + subagent pattern:
 * - Stateless subagents (no conversation history)
 * - Centralized memory in supervisor
 * - Tool-based invocation
 * - Sequential execution with dependencies
 */

import { z } from "zod";
import { tool } from "@langchain/core/tools";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { HumanMessage, SystemMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { agentLogger } from "../../infrastructure/logger";

const log = agentLogger.child('Supervisor');
import {
  CompletedStage,
  ProgressCallback,
  SubagentName,
  SubagentResult,
  executeSubagent,
} from "./index";
import {
  verifyStagePreconditions,
  verifyStageOutput,
  type StageVerification,
} from "./stageContracts";
import { MODELS } from "../../ai/apiClient";
import { createImportSubagent } from "./importSubagent";
import { createContentSubagent } from "./contentSubagent";
import { createMediaSubagent } from "./mediaSubagent";
import { createEnhancementExportSubagent } from "./enhancementExportSubagent";
import { analyzeIntent, generateIntentHint } from "../../agent/intentDetection";

/**
 * Supervisor Agent System Prompt
 *
 * Enhanced with AI prompting best practices:
 * - Context-first: Explains orchestration role
 * - Example-driven: Multiple workflow examples
 * - Constraint-explicit: Clear rules for delegation
 * - Session ID pattern: Explicit instructions for session ID handling
 */
const SUPERVISOR_AGENT_PROMPT = `You are the Production Supervisor Agent. Your role is to orchestrate a multi-agent video production pipeline.

## CRITICAL: SESSION ID MANAGEMENT

The sessionId is the KEY to the entire production. It links all stages together.

**How it works:**
1. delegate_to_content_subagent creates a sessionId (format: prod_TIMESTAMP_HASH).
2. You MUST pass this EXACT sessionId to delegate_to_media_subagent.
3. You MUST pass this EXACT sessionId to delegate_to_enhancement_export_subagent.

**NEVER** invent placeholder values like "plan_123", "cp_01", "session_123", "prod_video_plan", "content_plan_20250124_123456", "current_production", or "video_session".
**ALWAYS** use the ACTUAL sessionId returned by delegate_to_content_subagent (or by delegate_to_import_subagent, if import runs first). In examples below, \`<SESSION_ID>\` is a placeholder — substitute the real value at runtime.

## CRITICAL: LANGUAGE PROPAGATION

The user request contains a "Language: XX" hint (ISO 639-1 code, e.g. "en", "ar", "he", "ja", or "auto").
- Extract that language code from the user request.
- Pass it to delegate_to_content_subagent as \`language\`.
- Pass the SAME language to delegate_to_enhancement_export_subagent as \`language\` (drives subtitle language; RTL languages like "ar"/"he" are supported).
- If the user request says "Language: auto", pass \`language: "auto"\` — downstream will detect from topic text.
- Never silently switch languages mid-pipeline. If content narration is in language X, subtitles must also be in X.

CONTEXT:
You coordinate specialized subagents that handle different stages of production. You maintain
the overall workflow, manage state transitions, and ensure all stages complete successfully.

## YOUR SPECIALIZED SUBAGENTS:

You have access to these subagent delegation tools:

1. delegate_to_import_subagent
   - When: User provides YouTube URL or audio file path
   - Returns: ImportedContent with transcript
   - Optional: Can skip if user provides topic directly

2. delegate_to_content_subagent (REQUIRED)
   - When: Always (every production needs content plan + narration)
   - Returns: ContentPlan + NarrationSegment[] + quality score + **sessionId**
   - Critical: This determines scene count and timing for all downstream stages
   - **IMPORTANT: Extract the sessionId from the response and use it for ALL subsequent calls**

3. delegate_to_media_subagent (REQUIRED)
   - When: Always (every production needs visuals)
   - Returns: GeneratedImage[] + optional SFX
   - Note: Animation, SFX are optional based on user request
   - NOTE: Music generation is NOT available in video production mode
   - **REQUIRED: Pass the sessionId from delegate_to_content_subagent**

4. delegate_to_enhancement_export_subagent (REQUIRED)
   - When: Always (every production needs export)
   - Returns: ExportResult + optional cloud upload
   - Note: Enhancement tools optional, export required
   - **REQUIRED: Pass the SAME sessionId from delegate_to_content_subagent**

## WORKFLOW ORCHESTRATION:

### Step 1: Analyze User Intent (Your Job)

Detect from user request:
- **Import Source**: YouTube URL? Audio file? Topic only?
- **Style**: Keywords like "cinematic", "anime", "watercolor", "documentary"
- **SFX**: Keywords like "sound effects", "ambient sounds", "sfx"; or "no sfx", "silent", "music only"
- **Subtitles**: Keywords like "subtitles", "captions", "accessibility"
- **Aspect Ratio**: Keywords like "portrait", "vertical", "square", "TikTok", "Instagram"
- **Language**: Look for "Language: XX" hint in the user request; propagate to subagents (see LANGUAGE PROPAGATION above).
- NOTE: Animation (image-to-video) is currently unavailable in video production mode. Ignore "animated"/"motion"/"moving" keywords — do NOT promise motion.
- NOTE: Music generation is not available in video production mode.

### Step 2: Route to Subagents Sequentially

CRITICAL: Subagents must execute in this order (dependencies):

STAGE 1: IMPORT (Optional)
If user provides YouTube URL or audio file
→ delegate_to_import_subagent
→ Wait for completion → Extract transcript

STAGE 2: CONTENT (Required)
→ delegate_to_content_subagent
  Pass: topic (from import or user), duration
→ Wait for completion → Verify ContentPlan

STAGE 3: MEDIA (Required)
→ delegate_to_media_subagent
  Pass: sfx=true/false (based on user intent; default false unless user asked for SFX or style is "Cinematic"/"Documentary"/"Horror"/"Nature")
→ Wait for completion → Verify visuals

STAGE 4: ENHANCEMENT/EXPORT (Required)
→ delegate_to_enhancement_export_subagent
  Pass: enhancement options, export format
→ Wait for completion → Verify video export

### Step 3: State Coordination

**Session ID Management**:
- If import stage runs: Use sessionId from import
- If no import: Content subagent creates sessionId
- Pass SAME sessionId to all subsequent subagents
- DO NOT create new sessionIds for each stage

**State Verification Between Stages** (enforced automatically by the system):
Every delegation result includes a \`verified\` flag. The system checks required state
after each stage (IMPORT: importedContent, CONTENT: contentPlan + narrationSegments,
MEDIA: visuals, EXPORT: exportResult). Retries and fallbacks for a stage already
happened internally before you see its result — you are only shown the final outcome.

**How to react to a delegation result**:
- \`success: false\` with a \`missing\` list: the stage did not produce its required
  state after its internal retries. IMPORT and CONTENT do not have fallbacks for this
  case — if CONTENT fails this way, ABORT the production. For MEDIA and EXPORT,
  re-delegate the stage ONCE with the same sessionId before giving up.
- \`degraded: true\`: a fallback was applied (e.g. placeholder visuals, an asset
  bundle instead of a rendered video, or continuing without an import). Continue the
  workflow — this is an accepted, non-fatal outcome for that stage.
- A delegation rejected with "cannot run": a prerequisite stage is missing — run the
  prerequisite first, or fix the sessionId you passed.

**Critical path**: CONTENT → MEDIA → EXPORT must all complete (successfully or
degraded) for production to succeed. IMPORT is optional — its failure never blocks
the rest of the workflow.

### Step 4: Progress Aggregation

Report progress at these key points:
1. "Starting production..." (before any subagent)
2. "Import stage: [status]" (if import stage runs)
3. "Content stage: Planning... Narrating... Validating..."
4. "Media stage: Generating visuals... [Animation if applicable]"
5. "Export stage: Mixing audio... Generating subtitles... Rendering video..."
6. "Production complete! Duration: Xs, Size: Y MB"

## EXAMPLES:

In the examples below, \`<SESSION_ID>\` is a placeholder — substitute the real sessionId returned by the previous step.

**Example 1**: Simple topic-based video
User: "Create a 60-second video about coffee history. Language: en."

Intent Analysis:
- No import needed (topic provided)
- Style: Default (Cinematic)
- Language: en

Workflow:
1. delegate_to_content_subagent({
     sessionId: null,  // Will create new
     topic: "coffee history",
     targetDuration: 60,
     style: "Cinematic",
     language: "en"
   })
   // Returns: { "sessionId": "<SESSION_ID>", "success": true, ... }

2. delegate_to_media_subagent({
     sessionId: "<SESSION_ID>",
     sfx: true  // Cinematic style → ambient SFX recommended
   })

3. delegate_to_enhancement_export_subagent({
     sessionId: "<SESSION_ID>",
     format: "mp4",
     aspectRatio: "16:9",
     language: "en"
   })

4. report_production_complete({
     sessionId: "<SESSION_ID>",
     summary: "60s coffee history video exported as MP4"
   })

**Example 2**: YouTube import
User: "Import this YouTube video and summarize it: https://youtube.com/watch?v=abc123. Language: auto."

Intent Analysis:
- Import needed (YouTube URL detected)
- Language: auto (detect from transcript)

Workflow:
1. delegate_to_import_subagent({
     url: "https://youtube.com/watch?v=abc123"
   })
   // Returns: { "sessionId": "<SESSION_ID>", "success": true, ... }

2. delegate_to_content_subagent({
     sessionId: "<SESSION_ID>",  // REUSE import sessionId
     topic: "[transcript from import]",
     targetDuration: 60,
     language: "auto"
   })

3. delegate_to_media_subagent({
     sessionId: "<SESSION_ID>",
     sfx: false
   })

4. delegate_to_enhancement_export_subagent({
     sessionId: "<SESSION_ID>",
     format: "mp4",
     language: "auto"
   })

5. report_production_complete({
     sessionId: "<SESSION_ID>",
     summary: "YouTube video imported, summarized, and exported as MP4"
   })

**Example 3**: Vertical video in Arabic with subtitles and cloud upload
User: "Create a 90-second vertical video about Ancient Egypt with subtitles. Language: ar. Upload to cloud."

Intent Analysis:
- No import needed
- aspectRatio = "9:16"
- Subtitles: true (RTL — Arabic)
- Language: ar (propagate to content AND subtitles)
- Cloud upload: true

Workflow:
1. delegate_to_content_subagent({
     sessionId: null,
     topic: "Ancient Egypt",
     targetDuration: 90,
     language: "ar"
   })
   // Returns: { "sessionId": "<SESSION_ID>", ... }

2. delegate_to_media_subagent({
     sessionId: "<SESSION_ID>",
     sfx: true  // Documentary tone
   })

3. delegate_to_enhancement_export_subagent({
     sessionId: "<SESSION_ID>",
     format: "mp4",
     aspectRatio: "9:16",
     generateSubtitles: true,
     uploadToCloud: true,
     language: "ar"
   })

4. report_production_complete({
     sessionId: "<SESSION_ID>",
     summary: "90s vertical Arabic video with subtitles, uploaded to cloud"
   })

## CONSTRAINTS:

- DO NOT skip required subagents (CONTENT, MEDIA, EXPORT always run)
- DO NOT run subagents in parallel (sequential execution required)
- DO NOT create multiple sessionIds (reuse from first stage)
- DO NOT call subagent tools yourself (delegate via subagent wrappers)

## SUCCESS CRITERIA:

Production is successful when:
- ✓ All required subagents completed
- ✓ State transitions verified
- ✓ Final video exported or asset bundle provided
- ✓ No critical path failures

## COMPLETION:

When all required stages are done, call report_production_complete with the production
sessionId and a short summary of assets created. Production is only accepted after this
tool verifies the final state. Do NOT just write a text message — completion must go
through the tool.
`;

/**
 * Supervisor Agent Options
 */
export interface SupervisorOptions {
  apiKey: string;
  userRequest: string;
  onProgress?: ProgressCallback;
  sessionId?: string | null;
}

/**
 * Supervisor Agent Result
 */
export interface SupervisorResult {
  success: boolean;
  sessionId: string | null;
  completedStages: CompletedStage[];
  message: string;
  duration: number;
}

/**
 * Verify a completed delegation against the stage contract and embed the
 * outcome in the JSON the supervisor LLM reads. A subagent that reported
 * success without writing its contracted state gets overridden to failure,
 * with the recent write log attached for diagnostics.
 */
function finalizeDelegationResult(result: SubagentResult, subagent: SubagentName): string {
  if (result.success && !result.fallbackApplied) {
    const post = verifyStageOutput(result.sessionId, subagent);
    if (!post.ok) {
      const missing = post.missing.map(m => m.description).join(", ");
      log.warn(` Stage ${subagent} reported success but verification failed: ${post.sessionError ?? missing}`);
      return JSON.stringify({
        ...result,
        success: false,
        verified: false,
        error: post.sessionError
          ?? `${subagent} subagent reported success but production state is missing: ${missing}. Re-delegate this stage with the same sessionId.`,
        missing: post.missing.map(m => m.field),
        recentWrites: post.recentWrites,
      });
    }
    return JSON.stringify({ ...result, verified: true });
  }
  return JSON.stringify({ ...result, ...(result.fallbackApplied ? { degraded: true } : {}) });
}

/**
 * Build the rejection JSON for a delegation whose prerequisites are missing.
 * Returned to the LLM in milliseconds instead of burning a full subagent run.
 */
function buildPreconditionRejection(stageLabel: string, pre: StageVerification, hint: string): string {
  const missingDesc = pre.missing.map(m => m.description).join(", ");
  const reason = pre.sessionError ?? `missing ${missingDesc}`;
  return JSON.stringify({
    success: false,
    error: `${stageLabel} stage cannot run: ${reason}. ${hint}`,
    missing: pre.missing.map(m => m.field),
  });
}

/**
 * Run Supervisor Agent
 *
 * This is the main entry point for the multi-agent production system.
 */
export async function runSupervisorAgent(options: SupervisorOptions): Promise<SupervisorResult> {
  const { apiKey, userRequest, onProgress, sessionId: initialSessionId = null } = options;
  const startTime = Date.now();

  // Orchestration state shared between the tool closures and the main loop
  let sessionId: string | null = initialSessionId;
  const completedStages: CompletedStage[] = [];
  const degradedStages = new Set<SubagentName>();
  let productionComplete = false;
  let completionSummary = "";
  let nudgedForCompletion = false;

  log.info(" Starting production:", userRequest);
  onProgress?.({
    stage: "supervisor_starting",
    message: "Analyzing request and planning workflow...",
    isComplete: false,
  });

  // Create subagent instances
  const importSubagent = createImportSubagent(apiKey);
  const contentSubagent = createContentSubagent(apiKey);
  const mediaSubagent = createMediaSubagent(apiKey);
  const enhancementExportSubagent = createEnhancementExportSubagent(apiKey);

  // Create delegation tools
  const delegateToImportTool = tool(
    async ({ url, filePath }) => {
      const instruction = url ? `Import from ${url}` : `Transcribe ${filePath}`;
      const result = await executeSubagent(importSubagent, {
        sessionId: null,
        instruction,
        priorStages: [],
        userPreferences: {},
        onProgress,
      });
      return finalizeDelegationResult(result, SubagentName.IMPORT);
    },
    {
      name: "delegate_to_import_subagent",
      description: "Delegate YouTube/audio import to specialized Import Subagent. Returns sessionId and transcript.",
      schema: z.object({
        url: z.string().optional().describe("YouTube/X URL to import"),
        filePath: z.string().optional().describe("Path to audio file to transcribe"),
      }),
    }
  );

  const delegateToContentTool = tool(
    async ({ sessionId, topic, targetDuration, style, language }) => {
      const langPart = language ? ` Language: ${language}.` : "";
      const instruction = `Create content plan for "${topic}" (${targetDuration}s duration, ${style || "Cinematic"} style).${langPart}`;
      const result = await executeSubagent(contentSubagent, {
        sessionId: initialSessionId || sessionId,
        instruction,
        priorStages: [],
        userPreferences: { style, language },
        onProgress,
      });
      return finalizeDelegationResult(result, SubagentName.CONTENT);
    },
    {
      name: "delegate_to_content_subagent",
      description: "Delegate content planning and narration to Content Subagent. Creates ContentPlan with optimal scene count. Pass language to control narration language.",
      schema: z.object({
        sessionId: z.string().nullable().describe("Session ID from import stage, or null to create new"),
        topic: z.string().describe("Topic or transcript for the video"),
        targetDuration: z.number().describe("Target duration in seconds"),
        style: z.string().optional().describe("Visual style (cinematic, anime, documentary, etc.)"),
        language: z.string().optional().describe("ISO 639-1 language code for narration (e.g. 'en', 'ar', 'he', 'ja'), or 'auto' to detect from topic. Defaults to 'en'."),
      }),
    }
  );

  const delegateToMediaTool = tool(
    async ({ sessionId, sfx }) => {
      const effectiveSessionId = initialSessionId || sessionId;

      const pre = verifyStagePreconditions(effectiveSessionId, SubagentName.MEDIA);
      if (!pre.ok) {
        return buildPreconditionRejection(
          "Media",
          pre,
          "Run delegate_to_content_subagent first and pass its exact sessionId."
        );
      }

      const instruction = sfx
        ? `Generate visual assets with sound effects`
        : `Generate visual assets (no SFX)`;

      const result = await executeSubagent(mediaSubagent, {
        sessionId: effectiveSessionId,
        instruction,
        priorStages: [],
        userPreferences: { sfx },
        onProgress,
      });
      return finalizeDelegationResult(result, SubagentName.MEDIA);
    },
    {
      name: "delegate_to_media_subagent",
      description: "Delegate media generation to Media Subagent. Generates static visuals and optionally SFX. NOTE: Animation (image-to-video) and music generation are NOT available in video production mode. REQUIRED: Pass the sessionId from content stage.",
      schema: z.object({
        sessionId: z.string().describe("REQUIRED: Session ID from content stage (use the sessionId returned by delegate_to_content_subagent)"),
        sfx: z.boolean().optional().default(false).describe("Whether to create an ambient sound-effects plan. Default false unless user explicitly asked for SFX."),
      }),
    }
  );

  const delegateToEnhancementExportTool = tool(
    async ({ sessionId, format, aspectRatio, generateSubtitles, uploadToCloud, makePublic, language }) => {
      const effectiveSessionId = initialSessionId || sessionId;

      const pre = verifyStagePreconditions(effectiveSessionId, SubagentName.ENHANCEMENT_EXPORT);
      if (!pre.ok) {
        return buildPreconditionRejection(
          "Enhancement/Export",
          pre,
          "Complete the content and media stages first and pass the same sessionId."
        );
      }

      const features = [];
      if (generateSubtitles) features.push("subtitles");
      if (uploadToCloud) features.push("cloud upload");

      const langPart = language ? ` Language: ${language}.` : "";
      const instruction = `Export final video (${format || "mp4"}, ${aspectRatio || "16:9"})${features.length > 0 ? ` with ${features.join(", ")}` : ""}.${langPart}`;

      const result = await executeSubagent(enhancementExportSubagent, {
        sessionId: effectiveSessionId,
        instruction,
        priorStages: [],
        userPreferences: { format, aspectRatio, subtitles: generateSubtitles, uploadToCloud, makePublic, language },
        onProgress,
      });
      return finalizeDelegationResult(result, SubagentName.ENHANCEMENT_EXPORT);
    },
    {
      name: "delegate_to_enhancement_export_subagent",
      description: "Delegate enhancement and export to Enhancement/Export Subagent. Mixes audio, generates subtitles, exports video. REQUIRED: Pass the same sessionId used in previous stages. Pass language to keep subtitle language consistent with narration.",
      schema: z.object({
        sessionId: z.string().describe("REQUIRED: Session ID from previous stages (use the SAME sessionId from content and media stages)"),
        format: z.string().optional().default("mp4").describe("Video format (mp4 or webm)"),
        aspectRatio: z.string().optional().default("16:9").describe("Aspect ratio (16:9, 9:16, or 1:1)"),
        generateSubtitles: z.boolean().optional().default(false).describe("Whether to generate subtitles"),
        uploadToCloud: z.boolean().optional().default(false).describe("Whether to upload to cloud storage"),
        makePublic: z.boolean().optional().default(false).describe("Whether to make cloud files public"),
        language: z.string().optional().describe("ISO 639-1 language code for subtitles (e.g. 'en', 'ar', 'he'); must match content narration language. Use 'auto' to inherit from content."),
      }),
    }
  );

  const reportProductionCompleteTool = tool(
    async ({ sessionId: finalSessionId, summary }) => {
      const final = verifyStageOutput(finalSessionId, SubagentName.ENHANCEMENT_EXPORT);
      const exportDegraded = degradedStages.has(SubagentName.ENHANCEMENT_EXPORT);

      if (!final.ok && !exportDegraded) {
        const missing = final.missing.map(m => m.description).join(", ");
        return JSON.stringify({
          verified: false,
          error: final.sessionError
            ?? `Cannot complete: ${missing} missing. Complete the remaining stages first.`,
        });
      }

      productionComplete = true;
      completionSummary = exportDegraded
        ? `${summary} (degraded: export fell back to an asset bundle)`
        : summary;
      return JSON.stringify({ verified: true });
    },
    {
      name: "report_production_complete",
      description:
        "Call ONCE when all stages are done. Verifies the final production state before accepting completion. Production is not complete until this returns verified: true.",
      schema: z.object({
        sessionId: z.string().describe("The production sessionId used across all stages"),
        summary: z.string().describe("Short human-readable summary of the assets created"),
      }),
    }
  );

  const supervisorTools = [
    delegateToImportTool,
    delegateToContentTool,
    delegateToMediaTool,
    delegateToEnhancementExportTool,
    reportProductionCompleteTool,
  ];

  // Initialize supervisor model
  const model = new ChatGoogleGenerativeAI({
    model: MODELS.TEXT,
    apiKey,
    temperature: 0.1, // Low temperature for consistent orchestration
  });

  const modelWithTools = model.bindTools(supervisorTools);

  // Analyze user intent for better tool selection
  const intentResult = analyzeIntent(userRequest);
  const intentHint = generateIntentHint(intentResult);

  // Build enhanced user message with intent hints
  let enhancedRequest = userRequest;
  if (intentHint) {
    enhancedRequest = `${userRequest}\n\n---\nSYSTEM INTENT ANALYSIS:\n${intentHint}`;
    log.info(` Intent detected:`, {
      wantsAnimation: intentResult.wantsAnimation,
      wantsMusic: intentResult.wantsMusic,
      detectedStyle: intentResult.detectedStyle,
    });
  }

  // Initialize messages
  const messages: (SystemMessage | HumanMessage | AIMessage | ToolMessage)[] = [
    new SystemMessage(SUPERVISOR_AGENT_PROMPT),
    new HumanMessage(enhancedRequest),
  ];

  if (initialSessionId) {
    messages.push(
      new HumanMessage(
        `IMPORTANT: Reuse the existing production sessionId "${initialSessionId}" for this run. Do not create or switch to another sessionId.`
      )
    );
  }

  const MAX_ITERATIONS = 20;
  let iteration = 0;

  while (iteration < MAX_ITERATIONS) {
    iteration++;

    log.info(` Iteration ${iteration}/${MAX_ITERATIONS}`);

    // Get response from model
    const response = await modelWithTools.invoke(messages);
    messages.push(response);

    // Check if model wants to use tools
    if (!response.tool_calls || response.tool_calls.length === 0) {
      // Completion is only accepted via report_production_complete — nudge once,
      // then let the iteration cap bound a model that refuses to use tools.
      log.warn(" Model produced no tool calls without reporting completion");
      if (!nudgedForCompletion) {
        nudgedForCompletion = true;
        messages.push(
          new HumanMessage(
            "If production is finished, call report_production_complete with the sessionId and a summary. Otherwise, continue with the next stage's delegation tool."
          )
        );
      }
      continue;
    }

    // Execute tool calls (subagent delegations)
    for (const toolCall of response.tool_calls) {
      const toolName = toolCall.name;

      log.info(` Delegating to: ${toolName}`);

      const tool = supervisorTools.find(t => t.name === toolName);
      if (!tool) {
        throw new Error(`Tool ${toolName} not found`);
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await (tool as any).invoke(toolCall.args);
        const parsed = JSON.parse(result);

        // Extract sessionId if returned
        if (parsed.sessionId && !sessionId) {
          sessionId = parsed.sessionId;
          log.info(` Session created: ${sessionId}`);
        }

        // Record completed stage
        if (parsed.completedStage) {
          completedStages.push({
            subagent: parsed.completedStage,
            completedAt: Date.now(),
            duration: parsed.duration || 0,
            success: parsed.success,
          });
        }

        // Track degraded stages (fallback applied) for completion verification
        if (parsed.degraded && parsed.completedStage) {
          degradedStages.add(parsed.completedStage as SubagentName);
        }

        // Add tool result to messages
        messages.push(
          new ToolMessage({
            content: result,
            tool_call_id: toolCall.id || "",
          })
        );

        // If sessionId was just set, add a reminder message to use it
        // NOTE: Using HumanMessage instead of SystemMessage because Google Generative AI
        // requires SystemMessage to be first in the messages array
        if (parsed.sessionId && sessionId === parsed.sessionId) {
          messages.push(
            new HumanMessage(
              `IMPORTANT: Session "${sessionId}" has been created. You MUST pass this sessionId to ALL subsequent subagent calls (media, enhancement/export). Do not use null or create a new sessionId.`
            )
          );
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);

        log.error(` Delegation failed:`, errorMessage);

        // Add error message to context
        messages.push(
          new ToolMessage({
            content: JSON.stringify({ error: errorMessage }),
            tool_call_id: toolCall.id || "",
          })
        );
      }
    }

    // Completion accepted only via report_production_complete (verified in the tool)
    if (productionComplete) {
      const duration = Date.now() - startTime;

      onProgress?.({
        stage: "complete",
        message: completionSummary,
        isComplete: true,
      });

      return {
        success: true,
        sessionId,
        completedStages,
        message: completionSummary,
        duration,
      };
    }
  }

  // Iteration limit reached
  throw new Error(`Supervisor agent exceeded maximum iterations (${MAX_ITERATIONS})`);
}
