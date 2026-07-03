/**
 * In-Memory Repository Implementations
 *
 * Adapts the existing Map-based store to the ProductionRepository interface.
 * This is the first implementation — a PersistentProductionRepository can be
 * added later for IndexedDB + cloud autosave.
 */

import {
    type ProductionRepository,
    type StoryModeRepository,
} from "./interfaces";
import { type ProductionState, type StoryModeState } from "./types";
import {
    productionStore,
    storyModeStore,
    initializeProductionSession,
    updateProductionSession,
    recordProductionWrite,
    getProductionWriteLog,
    type ProductionWriteLogEntry,
} from "./store";

export class InMemoryProductionRepository implements ProductionRepository {
    getState(sessionId: string): ProductionState | null {
        return productionStore.get(sessionId) ?? null;
    }

    getRequiredState(sessionId: string): ProductionState {
        const state = productionStore.get(sessionId);
        if (!state) {
            throw new Error(`Production state not found for sessionId: ${sessionId}`);
        }
        return state;
    }

    updateState(sessionId: string, updates: Partial<ProductionState>, source?: string): void {
        updateProductionSession(sessionId, updates, source ?? "repository");
    }

    setState(sessionId: string, state: ProductionState, source?: string): void {
        // Full replacement, no merge. Intentionally does NOT schedule persistence
        // (preserves existing behavior); still recorded in the audit log.
        productionStore.set(sessionId, state);
        recordProductionWrite(sessionId, source ?? "setState", Object.keys(state));
    }

    hasState(sessionId: string): boolean {
        return productionStore.has(sessionId);
    }

    async createSession(sessionId: string, initial?: Partial<ProductionState>): Promise<void> {
        await initializeProductionSession(sessionId, initial);
    }

    deleteSession(sessionId: string): void {
        productionStore.delete(sessionId);
    }

    getWriteLog(sessionId: string): readonly ProductionWriteLogEntry[] {
        return getProductionWriteLog(sessionId);
    }
}

export class InMemoryStoryModeRepository implements StoryModeRepository {
    getState(sessionId: string): StoryModeState | null {
        return storyModeStore.get(sessionId) ?? null;
    }

    setState(sessionId: string, state: StoryModeState): void {
        storyModeStore.set(sessionId, state);
    }
}

export const productionRepository = new InMemoryProductionRepository();
export const storyModeRepository = new InMemoryStoryModeRepository();
