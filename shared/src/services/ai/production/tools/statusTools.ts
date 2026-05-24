/**
 * Status Tools for Production Agent
 *
 * Tools for checking production status and marking completion.
 *
 * Refactored: Uses ProductionRepository (Step 1.3) instead of direct store access.
 */

import { z } from "zod";
import { tool } from "@langchain/core/tools";
import { productionRepository } from "../repositories";
import { updateProductionSession } from "../store";
import { validateContentPlanId } from "../utils";
import { buildStatusResult, buildMarkCompleteResult } from "./logic";

// --- Get Production Status Tool ---

export const getProductionStatusTool = tool(
    async ({ contentPlanId }) => {
        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state) {
            return JSON.stringify({
                success: true,
                status: 'no_session',
                message: `Session not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        return JSON.stringify(buildStatusResult(state));
    },
    {
        name: "get_production_status",
        description: "Get the current status of a video production session.",
        schema: z.object({
            contentPlanId: z.string().describe("Session ID to check status for"),
        }),
    }
);

// --- Mark Complete Tool ---

export const markCompleteTool = tool(
    async ({ contentPlanId }) => {
        const validationError = validateContentPlanId(contentPlanId);
        if (validationError) return validationError;

        const state = productionRepository.getState(contentPlanId);
        if (!state) {
            return JSON.stringify({
                success: true,
                status: 'no_session',
                message: `Session not found for sessionId: ${contentPlanId}. Make sure you are using the exact sessionId returned by plan_video.`
            });
        }

        updateProductionSession(contentPlanId, { isComplete: true });

        return JSON.stringify(buildMarkCompleteResult(state));
    },
    {
        name: "mark_complete",
        description: "Mark a production session as complete after all assets are generated.",
        schema: z.object({
            contentPlanId: z.string().describe("Session ID to mark as complete"),
        }),
    }
);
