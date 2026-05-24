/**
 * MachinesProvider — Shares a single production-run actor tree across the
 * app so panels mounted under different routes can observe the same run.
 *
 * The slice actors (generation, export) auto-start at module load — they don't
 * need a provider. This wrapper is only for the production-run lifecycle
 * because that one is per-user-action and has to live above the router.
 */

import { createContext, useContext, type ReactNode } from 'react';

import { useProductionRun, type UseProductionRunReturn } from './useProductionRun';

const ProductionRunContext = createContext<UseProductionRunReturn | null>(null);

export function MachinesProvider({ children }: { children: ReactNode }) {
    const productionRun = useProductionRun();
    return (
        <ProductionRunContext.Provider value={productionRun}>
            {children}
        </ProductionRunContext.Provider>
    );
}

/**
 * Read the app-wide production run. Returns `null` outside the provider so
 * isolated tests don't need to mount the provider.
 */
export function useSharedProductionRun(): UseProductionRunReturn | null {
    return useContext(ProductionRunContext);
}

/**
 * Same as `useSharedProductionRun` but throws if used outside the provider —
 * use this in components that absolutely require the shared run.
 */
export function useRequiredProductionRun(): UseProductionRunReturn {
    const ctx = useContext(ProductionRunContext);
    if (!ctx) {
        throw new Error('useRequiredProductionRun must be used inside <MachinesProvider>');
    }
    return ctx;
}
