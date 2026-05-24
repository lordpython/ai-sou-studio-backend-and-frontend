/**
 * useExportMachineSnapshot — Subscribe to the export slice's underlying
 * XState actor. Pair with `useAppStore` for the flat mirrored fields.
 */

import { useSyncExternalStore } from 'react';
import type { Actor, SnapshotFrom } from 'xstate';

import { useAppStore } from '@studio/shared/src/stores';
import type { exportMachine } from '@studio/shared/src/machines/exportMachine';

type ExportActor = Actor<typeof exportMachine>;
type ExportSnapshot = SnapshotFrom<typeof exportMachine>;

export function useExportMachineSnapshot(): {
    snapshot: ExportSnapshot;
    send: ExportActor['send'];
} {
    const actor = useAppStore((s: { _getExportActor: () => ExportActor }) =>
        s._getExportActor(),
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
