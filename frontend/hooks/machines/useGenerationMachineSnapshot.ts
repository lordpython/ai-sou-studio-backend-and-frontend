/**
 * useGenerationMachineSnapshot — Subscribe to the generation slice's underlying
 * XState actor and re-render on snapshot change.
 *
 * The slice already mirrors the actor into flat Zustand fields, so most
 * components can keep reading those. Use this hook only when you need:
 *   - the full state value (`snapshot.value` for nested/parallel state)
 *   - the actor's context (`snapshot.context`)
 *   - direct `send()` access for events the slice setter API doesn't expose
 */

import { useSyncExternalStore } from 'react';
import type { Actor, SnapshotFrom } from 'xstate';

import { useAppStore } from '@studio/shared/src/stores';
import type { generationMachine } from '@studio/shared/src/machines/generationMachine';

type GenerationActor = Actor<typeof generationMachine>;
type GenerationSnapshot = SnapshotFrom<typeof generationMachine>;

export function useGenerationMachineSnapshot(): {
    snapshot: GenerationSnapshot;
    send: GenerationActor['send'];
} {
    const actor = useAppStore((s: { _getGenerationActor: () => GenerationActor }) =>
        s._getGenerationActor(),
    );
    const snapshot = useSyncExternalStore(
        (cb) => {
            const sub = actor.subscribe(() => cb());
            return () => sub.unsubscribe();
        },
        () => actor.getSnapshot(),
        () => actor.getSnapshot(),
    );

    return { snapshot, send: actor.send };
}
