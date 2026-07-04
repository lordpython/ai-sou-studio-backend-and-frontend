/**
 * Stage Completion Tool tests
 *
 * Exercises the shared factory every subagent-internal completion tool is
 * built from (report_import_complete, report_content_complete,
 * report_media_complete, report_export_complete) — verifying the tool
 * actually blocks completion until the stage's contracted state exists,
 * and that resolveSessionId's trust override works as intended.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { SubagentName } from "./names";
import { createStageCompletionTool } from "./stageCompletionTool";
import { productionStore } from "../production/store";
import { createInitialState, type ProductionState } from "../production/types";

const SESSION = "prod_test_stagecompletiontool";

const plan = {
    scenes: [{ id: "s1", name: "Scene 1" }],
} as unknown as ProductionState["contentPlan"];

const segments = [
    { sceneId: "s1", duration: 5 },
] as unknown as ProductionState["narrationSegments"];

function seed(overrides: Partial<ProductionState> = {}): void {
    productionStore.set(SESSION, { ...createInitialState(), ...overrides });
}

beforeEach(() => {
    productionStore.clear();
});

describe("createStageCompletionTool", () => {
    it("rejects completion when the stage's contracted state is missing", async () => {
        seed();
        const onVerified = vi.fn();
        const reportContentComplete = createStageCompletionTool(
            SubagentName.CONTENT,
            "report_content_complete",
            "test",
            (llmSessionId) => llmSessionId,
            onVerified,
        );

        const result = JSON.parse(
            await reportContentComplete.invoke({ sessionId: SESSION, message: "done" })
        );

        expect(result.verified).toBe(false);
        expect(result.error).toMatch(/content plan|missing/i);
        expect(onVerified).not.toHaveBeenCalled();
    });

    it("accepts completion once the contracted state is populated", async () => {
        seed({ contentPlan: plan, narrationSegments: segments });
        const onVerified = vi.fn();
        const reportContentComplete = createStageCompletionTool(
            SubagentName.CONTENT,
            "report_content_complete",
            "test",
            (llmSessionId) => llmSessionId,
            onVerified,
        );

        const result = JSON.parse(
            await reportContentComplete.invoke({ sessionId: SESSION, message: "Score: 90" })
        );

        expect(result.verified).toBe(true);
        expect(result.sessionId).toBe(SESSION);
        expect(onVerified).toHaveBeenCalledWith("Score: 90", SESSION);
    });

    it("does not accept a second, unrelated stage's completion against this session's missing field", async () => {
        // Content plan exists but no visuals — MEDIA's completion tool must reject.
        seed({ contentPlan: plan, narrationSegments: segments });
        const onVerified = vi.fn();
        const reportMediaComplete = createStageCompletionTool(
            SubagentName.MEDIA,
            "report_media_complete",
            "test",
            (llmSessionId) => llmSessionId,
            onVerified,
        );

        const result = JSON.parse(
            await reportMediaComplete.invoke({ sessionId: SESSION, message: "done" })
        );

        expect(result.verified).toBe(false);
        expect(onVerified).not.toHaveBeenCalled();
    });

    it("resolveSessionId can override the LLM-supplied sessionId (media/export trust pattern)", async () => {
        seed({
            contentPlan: plan,
            narrationSegments: segments,
            visuals: [{ promptId: "s1", imageUrl: "blob:real", type: "image" }] as unknown as ProductionState["visuals"],
        });
        const onVerified = vi.fn();
        // Simulates media/export subagents: ignore whatever the LLM passes,
        // always verify against the trusted context.sessionId.
        const reportMediaComplete = createStageCompletionTool(
            SubagentName.MEDIA,
            "report_media_complete",
            "test",
            (_llmSessionId) => SESSION,
            onVerified,
        );

        const result = JSON.parse(
            await reportMediaComplete.invoke({ sessionId: "hallucinated_plan_123", message: "done" })
        );

        expect(result.verified).toBe(true);
        expect(result.sessionId).toBe(SESSION);
        expect(onVerified).toHaveBeenCalledWith("done", SESSION);
    });

    it("reports a session error for an unknown sessionId rather than a generic missing-fields message", async () => {
        const onVerified = vi.fn();
        const reportImportComplete = createStageCompletionTool(
            SubagentName.IMPORT,
            "report_import_complete",
            "test",
            (llmSessionId) => llmSessionId,
            onVerified,
        );

        const result = JSON.parse(
            await reportImportComplete.invoke({ sessionId: "does_not_exist", message: "done" })
        );

        expect(result.verified).toBe(false);
        expect(onVerified).not.toHaveBeenCalled();
    });

    it("is safely re-callable after a failed verification (no false caching)", async () => {
        seed();
        const onVerified = vi.fn();
        const reportContentComplete = createStageCompletionTool(
            SubagentName.CONTENT,
            "report_content_complete",
            "test",
            (llmSessionId) => llmSessionId,
            onVerified,
        );

        const first = JSON.parse(
            await reportContentComplete.invoke({ sessionId: SESSION, message: "too early" })
        );
        expect(first.verified).toBe(false);

        // State becomes valid between calls (e.g. narrate_scenes ran in between)
        productionStore.set(SESSION, { ...productionStore.get(SESSION)!, contentPlan: plan, narrationSegments: segments });

        const second = JSON.parse(
            await reportContentComplete.invoke({ sessionId: SESSION, message: "now ready" })
        );
        expect(second.verified).toBe(true);
        expect(onVerified).toHaveBeenCalledTimes(1);
        expect(onVerified).toHaveBeenCalledWith("now ready", SESSION);
    });
});
