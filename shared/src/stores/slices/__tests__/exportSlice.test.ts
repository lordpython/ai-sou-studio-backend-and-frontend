/**
 * Phase 5 step 3 — exportSlice (machine-backed) behavioural tests.
 *
 * Asserts that `isExporting`, `exportProgress`, and `exportedUrl` cannot
 * disagree with each other (the field-synchronisation hazard the manual slice
 * had) — every read path goes through the actor snapshot.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { create } from 'zustand';
import type { StateCreator } from 'zustand';

import { createExportSlice, type ExportSlice } from '../exportSlice';

type Store = ExportSlice;
const buildStore = () =>
    create<Store>()((createExportSlice as unknown) as StateCreator<Store, [], [], Store>);

let store: ReturnType<typeof buildStore>;

beforeEach(() => {
    store = buildStore();
});

afterEach(() => {
    store.getState()._getExportActor().stop();
});

describe('exportSlice — initial state', () => {
    it('starts idle with mp4/standard defaults and isExporting=false', () => {
        const s = store.getState();
        expect(s.isExporting).toBe(false);
        expect(s.exportProgress).toBe(0);
        expect(s.exportedUrl).toBeNull();
        expect(s.exportFormat).toBe('mp4');
        expect(s.exportQuality).toBe('standard');
        expect(s.exportAspectRatio).toBe('16:9');
        expect(s.includeAudio).toBe(true);
    });
});

describe('exportSlice — configuration', () => {
    it('setExportFormat / setExportQuality / setExportAspectRatio / setIncludeAudio update fields without entering exporting', () => {
        const { setExportFormat, setExportQuality, setExportAspectRatio, setIncludeAudio } = store.getState();
        setExportFormat('webm');
        setExportQuality('high');
        setExportAspectRatio('9:16');
        setIncludeAudio(false);

        const s = store.getState();
        expect(s.exportFormat).toBe('webm');
        expect(s.exportQuality).toBe('high');
        expect(s.exportAspectRatio).toBe('9:16');
        expect(s.includeAudio).toBe(false);
        expect(s.isExporting).toBe(false);
    });
});

describe('exportSlice — happy export path', () => {
    it('walks startExport → progress → completeExport with consistent fields', () => {
        const { startExport, setExportProgress, completeExport } = store.getState();

        startExport('job_42');
        expect(store.getState().isExporting).toBe(true);

        setExportProgress(50);
        const mid = store.getState();
        expect(mid.isExporting).toBe(true);
        // The machine maps the caller's 0-100 encoding progress into a
        // phased pipeline percentage (45 + p*0.5 for the encoding leg). We
        // only assert that progress advanced past the upload phase ceiling.
        expect(mid.exportProgress).toBeGreaterThan(40);
        expect(mid.exportedUrl).toBeNull();

        // completeExport fast-forwards through any intermediate substates.
        completeExport('https://cdn.example.com/out.mp4');

        const final = store.getState();
        expect(final.isExporting).toBe(false);
        expect(final.exportProgress).toBe(100);
        expect(final.exportedUrl).toBe('https://cdn.example.com/out.mp4');
    });
});

describe('exportSlice — cancel cannot leave a stale "in flight" flag', () => {
    it('cancelling mid-export drops to cancelled; further progress events do not resurrect isExporting', () => {
        const { startExport, setExportProgress, cancelExport } = store.getState();
        startExport();
        setExportProgress(40);
        expect(store.getState().isExporting).toBe(true);

        cancelExport();
        const afterCancel = store.getState();
        expect(afterCancel.isExporting).toBe(false);

        // Late progress event should be a no-op — the cancelled state has no
        // ENCODING_PROGRESS handler, so the actor stays put and the field
        // stays false.
        store.getState()._getExportActor().send({ type: 'ENCODING_PROGRESS', progress: 99 });
        expect(store.getState().isExporting).toBe(false);
    });
});

describe('exportSlice — invariants', () => {
    it('isExporting=false implies exportedUrl is either null or a completed URL, never a stale half-written value', () => {
        const { startExport, completeExport, cancelExport } = store.getState();

        // After cancel, exportedUrl is whatever the context held — the
        // machine resetExport doesn't fire on CANCEL alone (CANCEL → cancelled),
        // so the URL is null because we never set it. This pins the
        // invariant: cancel never produces a phantom URL.
        startExport();
        cancelExport();
        expect(store.getState().exportedUrl).toBeNull();

        // After complete, isExporting is false AND exportedUrl is set.
        store = buildStore();
        store.getState().startExport();
        store.getState().completeExport('https://done.example.com/v.mp4');
        expect(store.getState().isExporting).toBe(false);
        expect(store.getState().exportedUrl).toBe('https://done.example.com/v.mp4');
    });
});

describe('exportSlice — actor escape hatch', () => {
    it('_getExportActor returns the same actor that drives the slice', () => {
        const actor = store.getState()._getExportActor();
        actor.send({ type: 'CONFIGURE', format: 'gif' });
        expect(store.getState().exportFormat).toBe('gif');
    });
});
