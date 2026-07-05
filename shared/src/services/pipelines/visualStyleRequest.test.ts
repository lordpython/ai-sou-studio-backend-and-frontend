/**
 * PipelineRequest.visualStyle override resolution.
 *
 * getVisualStyle is protected and only reads ctx.request, so we call it
 * through an `any` cast with a stub context — no pipeline execution needed.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../infrastructure/logger', async () =>
  (await import('../infrastructure/loggerTestMock')).createLoggerModuleMock()
);
vi.mock('../ai/apiClient', () => ({
  GEMINI_API_KEY: 'test-key',
  MODELS: { TEXT: 'gemini-test' },
  ai: {},
}));

import { ShortsPipeline } from './shorts';
import { MusicVideoPipeline } from './musicVideo';

const ctxWith = (request: Record<string, unknown>) => ({ request }) as never;

describe('PipelineRequest.visualStyle override', () => {
  it('BasePipeline prefers request.visualStyle over the format default', () => {
    const p = new ShortsPipeline();
    expect((p as any).getVisualStyle(ctxWith({ visualStyle: 'Anime / Manga' }), 0)).toBe('Anime / Manga');
  });

  it('BasePipeline falls back to the format default when absent', () => {
    const p = new ShortsPipeline();
    expect((p as any).getVisualStyle(ctxWith({}), 0)).toBe('Fast-Paced Vertical');
  });

  it('MusicVideoPipeline prefers explicit style over genre-derived style', () => {
    const p = new MusicVideoPipeline();
    expect((p as any).getVisualStyle(ctxWith({ visualStyle: 'Film Noir', genre: 'Rock' }), 0)).toBe('Film Noir');
    expect((p as any).getVisualStyle(ctxWith({ genre: 'Rock' }), 0)).toBe('Rock Music Video');
  });
});
