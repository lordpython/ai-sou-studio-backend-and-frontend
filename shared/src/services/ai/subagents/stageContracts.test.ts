/**
 * Stage Contracts tests
 *
 * Verifies the pre/postcondition checks the supervisor uses around
 * subagent delegations, against the in-memory production store.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { SubagentName } from "./index";
import {
    STAGE_CONTRACTS,
    verifyStagePreconditions,
    verifyStageOutput,
} from "./stageContracts";
import { productionStore, updateProductionSession } from "../production/store";
import { createInitialState, type ProductionState } from "../production/types";

const SESSION = "prod_test_stagecontracts";

const plan = {
    scenes: [{ id: "s1", name: "Scene 1" }],
} as unknown as ProductionState["contentPlan"];

const segments = [
    { sceneId: "s1", duration: 5 },
] as unknown as ProductionState["narrationSegments"];

const realVisual = [
    { promptId: "s1", imageUrl: "blob:abc", type: "image" },
] as unknown as ProductionState["visuals"];

const placeholderVisuals = [
    { promptId: "s1", imageUrl: "", isPlaceholder: true },
] as unknown as ProductionState["visuals"];

const exportResult = { format: "mp4" } as unknown as ProductionState["exportResult"];

function seed(overrides: Partial<ProductionState> = {}): void {
    productionStore.set(SESSION, { ...createInitialState(), ...overrides });
}

beforeEach(() => {
    productionStore.clear();
});

describe("STAGE_CONTRACTS map", () => {
    it("defines a contract for every subagent", () => {
        for (const name of Object.values(SubagentName)) {
            expect(STAGE_CONTRACTS[name]).toBeDefined();
            expect(STAGE_CONTRACTS[name].produces.length).toBeGreaterThan(0);
        }
    });
});

describe("verifyStagePreconditions", () => {
    it("passes stages with no prerequisites even without a sessionId", () => {
        expect(verifyStagePreconditions(null, SubagentName.CONTENT).ok).toBe(true);
        expect(verifyStagePreconditions(null, SubagentName.IMPORT).ok).toBe(true);
    });

    it("fails MEDIA with a session error when sessionId is missing", () => {
        const result = verifyStagePreconditions(null, SubagentName.MEDIA);
        expect(result.ok).toBe(false);
        expect(result.sessionError).toContain("no sessionId");
        expect(result.missing.map(m => m.field)).toEqual(["contentPlan", "narrationSegments"]);
    });

    it("fails MEDIA with a session error for an unknown (hallucinated) sessionId", () => {
        const result = verifyStagePreconditions("plan_123", SubagentName.MEDIA);
        expect(result.ok).toBe(false);
        expect(result.sessionError).toContain('"plan_123" does not exist');
    });

    it("fails MEDIA when content plan exists but narration is empty", () => {
        seed({ contentPlan: plan });
        const result = verifyStagePreconditions(SESSION, SubagentName.MEDIA);
        expect(result.ok).toBe(false);
        expect(result.missing.map(m => m.field)).toEqual(["narrationSegments"]);
        expect(result.sessionError).toBeUndefined();
    });

    it("passes MEDIA when content plan and narration exist", () => {
        seed({ contentPlan: plan, narrationSegments: segments });
        expect(verifyStagePreconditions(SESSION, SubagentName.MEDIA).ok).toBe(true);
    });

    it("fails ENHANCEMENT_EXPORT when visuals are only placeholders", () => {
        seed({ contentPlan: plan, visuals: placeholderVisuals });
        const result = verifyStagePreconditions(SESSION, SubagentName.ENHANCEMENT_EXPORT);
        expect(result.ok).toBe(false);
        expect(result.missing.map(m => m.field)).toEqual(["visuals"]);
    });

    it("passes ENHANCEMENT_EXPORT with plan and at least one real visual", () => {
        seed({ contentPlan: plan, visuals: realVisual });
        expect(verifyStagePreconditions(SESSION, SubagentName.ENHANCEMENT_EXPORT).ok).toBe(true);
    });
});

describe("verifyStageOutput", () => {
    it("fails CONTENT on a fresh session, listing both contracted fields", () => {
        seed();
        const result = verifyStageOutput(SESSION, SubagentName.CONTENT);
        expect(result.ok).toBe(false);
        expect(result.missing.map(m => m.field)).toEqual(["contentPlan", "narrationSegments"]);
    });

    it("passes CONTENT once plan and narration are written", () => {
        seed({ contentPlan: plan, narrationSegments: segments });
        expect(verifyStageOutput(SESSION, SubagentName.CONTENT).ok).toBe(true);
    });

    it("fails CONTENT when the content plan has zero scenes", () => {
        seed({
            contentPlan: { scenes: [] } as unknown as ProductionState["contentPlan"],
            narrationSegments: segments,
        });
        const result = verifyStageOutput(SESSION, SubagentName.CONTENT);
        expect(result.ok).toBe(false);
        expect(result.missing.map(m => m.field)).toEqual(["contentPlan"]);
    });

    it("fails MEDIA when visuals are placeholder-only", () => {
        seed({ visuals: placeholderVisuals });
        expect(verifyStageOutput(SESSION, SubagentName.MEDIA).ok).toBe(false);
    });

    it("passes MEDIA with a real visual", () => {
        seed({ visuals: realVisual });
        expect(verifyStageOutput(SESSION, SubagentName.MEDIA).ok).toBe(true);
    });

    it("passes ENHANCEMENT_EXPORT once exportResult is set", () => {
        seed({ exportResult });
        expect(verifyStageOutput(SESSION, SubagentName.ENHANCEMENT_EXPORT).ok).toBe(true);
    });

    it("reports a session error for an unknown or empty sessionId", () => {
        expect(verifyStageOutput("nope", SubagentName.CONTENT).sessionError).toContain("does not exist");
        expect(verifyStageOutput("", SubagentName.CONTENT).sessionError).toContain("without a sessionId");
    });

    it("attaches recent write-log entries with source tags on failure", () => {
        seed();
        updateProductionSession(SESSION, { qualityScore: 42 }, "test_tool");
        const result = verifyStageOutput(SESSION, SubagentName.CONTENT);
        expect(result.ok).toBe(false);
        expect(result.recentWrites).toBeDefined();
        const last = result.recentWrites?.at(-1);
        expect(last?.source).toBe("test_tool");
        expect(last?.fields).toEqual(["qualityScore"]);
    });
});
