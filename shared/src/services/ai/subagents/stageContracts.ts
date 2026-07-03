/**
 * Stage Contracts - Code-level verification of subagent state transitions
 *
 * Translates the supervisor prompt's "State Verification Between Stages"
 * table into enforced pre/postconditions over ProductionState. The supervisor
 * uses these to reject delegations whose prerequisites are missing (before
 * burning a subagent invocation) and to catch subagents that report success
 * without writing their contracted output.
 */

// SubagentName comes from the zero-dependency leaf module, NOT ./index:
// STAGE_CONTRACTS below reads the enum at module-evaluation time, and ./index
// sits inside import cycles that would leave the enum uninitialized here.
import { SubagentName } from "./names";
import { productionRepository } from "../production/repositories";
import { type ProductionState } from "../production/types";
import { type ProductionWriteLogEntry } from "../production/store";
import { getImportedContent } from "../../agent/importUtils";

/**
 * Fields a stage can require or produce.
 */
export type ContractField =
    | "importedContent"
    | "contentPlan"
    | "narrationSegments"
    | "visuals"
    | "exportResult";

interface FieldCheck {
    /** True when the field is genuinely populated (not just non-null defaults) */
    check: (state: ProductionState, sessionId: string) => boolean;
    /** Used verbatim in error messages shown to the supervisor LLM and in logs */
    description: string;
}

const FIELD_CHECKS: Record<ContractField, FieldCheck> = {
    importedContent: {
        // The import subagent writes to the importStore (importUtils.ts), not to
        // ProductionState.importedContent — accept either mechanism.
        check: (state, sessionId) =>
            state.importedContent !== null || getImportedContent(sessionId) !== null,
        description: "imported transcript",
    },
    contentPlan: {
        check: state => state.contentPlan !== null && state.contentPlan.scenes.length > 0,
        description: "content plan with at least one scene",
    },
    narrationSegments: {
        check: state => state.narrationSegments.length > 0,
        description: "generated narration segments",
    },
    visuals: {
        // Fallback placeholders have imageUrl: "" — require at least one real asset
        check: state => state.visuals.some(v => Boolean(v?.imageUrl)),
        description: "at least one generated visual",
    },
    exportResult: {
        check: state => state.exportResult !== null,
        description: "final export result",
    },
};

export interface StageContract {
    /** Fields that must be populated BEFORE the stage may run */
    requires: ContractField[];
    /** Fields that must be populated AFTER the stage reports success */
    produces: ContractField[];
}

export const STAGE_CONTRACTS: Record<SubagentName, StageContract> = {
    [SubagentName.IMPORT]: {
        requires: [],
        produces: ["importedContent"],
    },
    [SubagentName.CONTENT]: {
        requires: [],
        produces: ["contentPlan", "narrationSegments"],
    },
    [SubagentName.MEDIA]: {
        requires: ["contentPlan", "narrationSegments"],
        produces: ["visuals"],
    },
    [SubagentName.ENHANCEMENT_EXPORT]: {
        requires: ["contentPlan", "visuals"],
        produces: ["exportResult"],
    },
};

export interface StageVerification {
    ok: boolean;
    missing: Array<{ field: ContractField; description: string }>;
    /** Set when the sessionId itself is missing/unknown, rather than fields */
    sessionError?: string;
    /** Last write-log entries, attached on failure for diagnostics */
    recentWrites?: readonly ProductionWriteLogEntry[];
}

const RECENT_WRITES_COUNT = 10;

function describeFields(fields: ContractField[]): StageVerification["missing"] {
    return fields.map(field => ({ field, description: FIELD_CHECKS[field].description }));
}

function recentWrites(sessionId: string): readonly ProductionWriteLogEntry[] {
    return (productionRepository.getWriteLog?.(sessionId) ?? []).slice(-RECENT_WRITES_COUNT);
}

function findMissing(
    state: ProductionState,
    sessionId: string,
    fields: ContractField[],
): StageVerification["missing"] {
    return describeFields(fields.filter(f => !FIELD_CHECKS[f].check(state, sessionId)));
}

/**
 * Check that a stage's prerequisites exist before delegating to it.
 * Distinguishes "session does not exist" (hallucinated/missing sessionId)
 * from "session exists but a prior stage's output is missing".
 */
export function verifyStagePreconditions(
    sessionId: string | null | undefined,
    subagent: SubagentName,
): StageVerification {
    const contract = STAGE_CONTRACTS[subagent];
    if (contract.requires.length === 0) {
        return { ok: true, missing: [] };
    }

    if (!sessionId) {
        return {
            ok: false,
            missing: describeFields(contract.requires),
            sessionError: "no sessionId was provided — pass the exact sessionId returned by the previous stage",
        };
    }

    const state = productionRepository.getState(sessionId);
    if (!state) {
        return {
            ok: false,
            missing: describeFields(contract.requires),
            sessionError: `session "${sessionId}" does not exist — use the exact sessionId returned by the previous stage`,
        };
    }

    const missing = findMissing(state, sessionId, contract.requires);
    if (missing.length > 0) {
        return { ok: false, missing, recentWrites: recentWrites(sessionId) };
    }
    return { ok: true, missing: [] };
}

/**
 * Check that a stage actually wrote its contracted output after reporting
 * success. Catches subagent runs whose LLM emitted a completion message
 * without the underlying tools having written state.
 */
export function verifyStageOutput(
    sessionId: string,
    subagent: SubagentName,
): StageVerification {
    const contract = STAGE_CONTRACTS[subagent];

    const state = sessionId ? productionRepository.getState(sessionId) : null;
    if (!state) {
        return {
            ok: false,
            missing: describeFields(contract.produces),
            sessionError: sessionId
                ? `session "${sessionId}" does not exist after stage completion`
                : "stage completed without a sessionId",
        };
    }

    const missing = findMissing(state, sessionId, contract.produces);
    if (missing.length > 0) {
        return { ok: false, missing, recentWrites: recentWrites(sessionId) };
    }
    return { ok: true, missing: [] };
}
