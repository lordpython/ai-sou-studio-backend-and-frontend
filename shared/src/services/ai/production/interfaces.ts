/**
 * Production Agent Interfaces
 *
 * Abstract interfaces for decoupling business logic from side effects.
 * These enable XState migration, testability with mocks, and clean
 * dependency injection.
 */

import { type ProductionState, type ProductionProgress, type StoryModeState } from "./types";
import { type ProductionWriteLogEntry } from "./store";
import { type ToolError } from "../../agent/errorRecovery";

// ---------------------------------------------------------------------------
// Step 1.2: ToolExecutionContext — replaces global progress callback
// ---------------------------------------------------------------------------

export interface ToolExecutionContext {
    sessionId: string;
    onProgress?: (p: ProductionProgress) => void;
    signal?: AbortSignal;
}

// ---------------------------------------------------------------------------
// Step 1.3: ProductionRepository — abstracts store access
// ---------------------------------------------------------------------------

export interface ProductionRepository {
    getState(sessionId: string): ProductionState | null;
    getRequiredState(sessionId: string): ProductionState;
    updateState(sessionId: string, updates: Partial<ProductionState>, source?: string): void;
    setState(sessionId: string, state: ProductionState, source?: string): void;
    hasState(sessionId: string): boolean;
    createSession(sessionId: string, initial?: Partial<ProductionState>): Promise<void>;
    deleteSession(sessionId: string): void;
    /** Audit log of writes for a session. Optional until all implementations support it. */
    getWriteLog?(sessionId: string): readonly ProductionWriteLogEntry[];
}

export interface StoryModeRepository {
    getState(sessionId: string): StoryModeState | null;
    setState(sessionId: string, state: StoryModeState): void;
}

// ---------------------------------------------------------------------------
// Step 1.4: LLMService — abstracts LLM calls
// ---------------------------------------------------------------------------

export interface LLMMessage {
    role: 'system' | 'human' | 'ai' | 'tool';
    content: string;
    toolCallId?: string;
}

export interface LLMToolCall {
    id: string;
    name: string;
    args: Record<string, unknown>;
}

export interface LLMResponse {
    content: string;
    toolCalls: LLMToolCall[];
}

export interface LLMToolDefinition {
    name: string;
    description: string;
    schema: Record<string, unknown>;
}

export interface LLMService {
    invoke(messages: LLMMessage[], tools?: LLMToolDefinition[]): Promise<LLMResponse>;
}

// ---------------------------------------------------------------------------
// Pure logic result types (Step 1.1)
// ---------------------------------------------------------------------------

export interface ToolResult<T = Record<string, unknown>> {
    success: boolean;
    data?: T;
    error?: string;
}
