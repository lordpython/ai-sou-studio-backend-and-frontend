/**
 * Stage Completion Tool - Shared factory for subagent-internal completion
 *
 * Each subagent's own LLM loop previously signaled "I'm done" via free-text
 * string matching (e.g. "Content complete" && "Score:" in contentSubagent.ts,
 * or "Export complete" && "Format:" in enhancementExportSubagent.ts). That's
 * brittle: it breaks silently on model-phrasing changes and never verifies
 * the subagent actually wrote its contracted ProductionState fields before
 * declaring victory — the exact "compliant-sounding but wrong trajectory"
 * failure mode the supervisor's report_production_complete tool was built to
 * catch at the top level.
 *
 * This factory builds the same kind of verified completion tool, scoped to a
 * single subagent's own stage contract, so every subagent enforces it the
 * same way instead of four independent string-matching implementations.
 */

import { z } from "zod";
import { tool, type StructuredTool } from "@langchain/core/tools";
import { SubagentName } from "./names";
import { verifyStageOutput } from "./stageContracts";

interface StageCompletionArgs {
    sessionId: string;
    message: string;
}

/**
 * Build a completion tool bound to one subagent's stage contract.
 *
 * @param subagent - which STAGE_CONTRACTS entry to verify against
 * @param toolName - the tool name exposed to the LLM (e.g. "report_content_complete")
 * @param description - shown to the LLM; should say when to call it
 * @param resolveSessionId - given the LLM-supplied sessionId, return the sessionId
 *   to actually verify against. Subagents that already know their own sessionId
 *   (media, export — validated non-null before the model ever runs) should
 *   ignore the LLM's value entirely and return the trusted one, the same
 *   anti-hallucination override plan_video already applies in contentSubagent.ts.
 *   The import subagent has no sessionId until its own tool creates one, so it
 *   must trust whatever the LLM extracted from that tool's result.
 * @param onVerified - invoked once verification passes, with the completion
 *   message and the sessionId that was verified. The caller uses this to set
 *   its own completion flag and return from its iteration loop.
 */
export function createStageCompletionTool(
    subagent: SubagentName,
    toolName: string,
    description: string,
    resolveSessionId: (llmSessionId: string) => string,
    onVerified: (message: string, sessionId: string) => void,
): StructuredTool {
    return tool(
        async ({ sessionId, message }: StageCompletionArgs) => {
            const effectiveSessionId = resolveSessionId(sessionId);
            const verification = verifyStageOutput(effectiveSessionId, subagent);

            if (!verification.ok) {
                const missing = verification.missing.map(m => m.description).join(", ");
                return JSON.stringify({
                    verified: false,
                    error: verification.sessionError
                        ?? `Cannot report completion: ${missing} missing. Call the required tool(s) first.`,
                });
            }

            onVerified(message, effectiveSessionId);
            return JSON.stringify({ verified: true, sessionId: effectiveSessionId });
        },
        {
            name: toolName,
            description,
            schema: z.object({
                sessionId: z.string().describe("The sessionId this stage used for its tool calls"),
                message: z.string().describe("Human-readable summary of what this stage produced"),
            }),
        }
    );
}
