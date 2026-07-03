/**
 * Subagent names.
 *
 * Deliberately a zero-dependency leaf module: SubagentName is referenced at
 * module-evaluation time (e.g. STAGE_CONTRACTS in stageContracts.ts), and the
 * subagent/production module graph contains import cycles. A leaf module is
 * always fully evaluated before any importer, so the enum can never be
 * observed uninitialized.
 */
export enum SubagentName {
  IMPORT = "import",
  CONTENT = "content",
  MEDIA = "media",
  ENHANCEMENT_EXPORT = "enhancement_export",
}
