/**
 * Shared vitest mock for '../infrastructure/logger'.
 *
 * Tests that mock the logger module must provide EVERY named export, because
 * transitively imported services use different scoped loggers (contentLogger,
 * mediaLogger, ...). A partial mock breaks as soon as any dependency pulls in
 * a logger the factory forgot. Use:
 *
 *   vi.mock('../infrastructure/logger', async () =>
 *     (await import('../infrastructure/loggerTestMock')).createLoggerModuleMock()
 *   );
 */

import { vi } from 'vitest';

export interface StubLogger {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
    child: ReturnType<typeof vi.fn>;
    withRun: ReturnType<typeof vi.fn>;
    setLevel: ReturnType<typeof vi.fn>;
    addCallback: ReturnType<typeof vi.fn>;
    removeCallback: ReturnType<typeof vi.fn>;
}

export function createStubLogger(): StubLogger {
    const stub = {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
        setLevel: vi.fn(),
        addCallback: vi.fn(),
        removeCallback: vi.fn(),
    } as StubLogger;
    stub.child = vi.fn(() => createStubLogger());
    stub.withRun = vi.fn(() => createStubLogger());
    return stub;
}

/** Complete module-shaped mock matching every export of logger.ts. */
export function createLoggerModuleMock() {
    const logger = createStubLogger();
    return {
        LogLevel: { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3, SILENT: 4 },
        Logger: vi.fn(() => createStubLogger()),
        createLogger: vi.fn(() => createStubLogger()),
        logger,
        default: logger,
        agentLogger: createStubLogger(),
        serverLogger: createStubLogger(),
        exportLogger: createStubLogger(),
        ffmpegLogger: createStubLogger(),
        sunoLogger: createStubLogger(),
        geminiLogger: createStubLogger(),
        mediaLogger: createStubLogger(),
        contentLogger: createStubLogger(),
        musicLogger: createStubLogger(),
        cloudLogger: createStubLogger(),
        storyLogger: createStubLogger(),
        uiLogger: createStubLogger(),
        firebaseLogger: createStubLogger(),
        projectLogger: createStubLogger(),
    };
}
