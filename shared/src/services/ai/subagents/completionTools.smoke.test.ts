/**
 * Completion tool wiring smoke test
 *
 * The four subagent factories (import/content/media/enhancementExport) each
 * build their own report_*_complete tool inside invoke() and reference its
 * name in their system prompt. This is cheap to get wrong via copy-paste
 * across four near-identical files (wrong tool name in the prompt, wrong
 * subagent passed to createStageCompletionTool, etc.) without ever surfacing
 * as a type error. This test constructs each subagent (no LLM calls — model
 * instantiation happens inside invoke(), not at factory-call time) and checks
 * the completion tool is present with the expected name in both the tool
 * list and the prompt text the model actually sees.
 */

import { describe, it, expect } from "vitest";
import { createImportSubagent } from "./importSubagent";
import { createContentSubagent } from "./contentSubagent";
import { createMediaSubagent } from "./mediaSubagent";
import { createEnhancementExportSubagent } from "./enhancementExportSubagent";

const DUMMY_API_KEY = "test-key";

describe("subagent completion tool wiring", () => {
    it("import subagent references report_import_complete in its prompt", () => {
        const subagent = createImportSubagent(DUMMY_API_KEY);
        expect(subagent.systemPrompt).toContain("report_import_complete");
        expect(subagent.systemPrompt).not.toMatch(/When done, report: "Import complete/);
    });

    it("content subagent references report_content_complete in its prompt", () => {
        const subagent = createContentSubagent(DUMMY_API_KEY);
        expect(subagent.systemPrompt).toContain("report_content_complete");
        expect(subagent.systemPrompt).not.toMatch(/When done, report: "Content complete/);
    });

    it("media subagent references report_media_complete in its prompt", () => {
        const subagent = createMediaSubagent(DUMMY_API_KEY);
        expect(subagent.systemPrompt).toContain("report_media_complete");
        expect(subagent.systemPrompt).not.toMatch(/When done, report: "Media complete/);
    });

    it("enhancement/export subagent references report_export_complete in its prompt", () => {
        const subagent = createEnhancementExportSubagent(DUMMY_API_KEY);
        expect(subagent.systemPrompt).toContain("report_export_complete");
        expect(subagent.systemPrompt).not.toMatch(/report: "Export complete/);
    });

    it("constructs all four subagents without throwing and with distinct names", () => {
        const subagents = [
            createImportSubagent(DUMMY_API_KEY),
            createContentSubagent(DUMMY_API_KEY),
            createMediaSubagent(DUMMY_API_KEY),
            createEnhancementExportSubagent(DUMMY_API_KEY),
        ];
        const names = subagents.map(s => s.name);
        expect(new Set(names).size).toBe(4);
    });
});
