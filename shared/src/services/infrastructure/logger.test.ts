/**
 * Logger correlation-id tests.
 *
 * Locks in the withRun contract: run-scoped loggers stamp a short id into
 * the console prefix and the full id into LogEntry.runId for callbacks,
 * children inherit the run id, and loggers without a run behave exactly
 * as before (no runId field, plain prefix).
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { Logger, LogLevel } from './logger';

describe('Logger.withRun', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('includes the short run id in the console prefix', () => {
        const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
        const log = new Logger('Story', LogLevel.DEBUG).withRun('prod_1769364025193_ch60ee8c1');

        log.info('narrating scene');

        expect(spy).toHaveBeenCalledWith('[Story](run:0ee8c1)', 'narrating scene');
    });

    it('stamps the full runId into LogEntry for callbacks', () => {
        vi.spyOn(console, 'info').mockImplementation(() => {});
        const log = new Logger('Story', LogLevel.DEBUG);
        const entries: unknown[] = [];
        log.addCallback(e => entries.push(e));

        log.withRun('session-abc123').info('hello');

        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ context: 'Story', message: 'hello', runId: 'session-abc123' });
    });

    it('propagates the run id to child loggers', () => {
        const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
        const log = new Logger('Story', LogLevel.DEBUG).withRun('abc123').child('TTS');

        log.info('synthesizing');

        expect(spy).toHaveBeenCalledWith('[Story:TTS](run:abc123)', 'synthesizing');
    });

    it('leaves loggers without a run unchanged', () => {
        const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
        const log = new Logger('Story', LogLevel.DEBUG);
        const entries: Array<Record<string, unknown>> = [];
        log.addCallback(e => entries.push(e as unknown as Record<string, unknown>));

        log.info('plain');

        expect(spy).toHaveBeenCalledWith('[Story]', 'plain');
        expect(entries[0]).not.toHaveProperty('runId');
    });
});
