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
import { type ProductionState, type StoryModeState, createInitialState } from "./types";
import { productionStore, storyModeStore, initializeProductionSession, updateProductionSession } from "./store";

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

    updateState(sessionId: string, updates: Partial<ProductionState>): void {
        updateProductionSession(sessionId, updates);
    }

    setState(sessionId: string, state: ProductionState): void {
        productionStore.set(sessionId, state);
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
