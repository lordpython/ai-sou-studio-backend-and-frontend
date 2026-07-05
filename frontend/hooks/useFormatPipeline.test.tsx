import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const dispatchMock = vi.fn().mockResolvedValue({ success: true });

vi.mock('@/services/pipelines/formatRouter', () => ({
    formatRouter: { dispatch: (...args: unknown[]) => dispatchMock(...args) },
}));
vi.mock('@/services/pipelines/registerFormatPipelines', () => ({
    registerAllFormatPipelines: vi.fn(),
}));

import { useFormatPipeline } from './useFormatPipeline';

describe('useFormatPipeline visual style', () => {
    beforeEach(() => dispatchMock.mockClear());

    it('defaults to CINEMATIC and dispatches the converted art style', async () => {
        const { result } = renderHook(() => useFormatPipeline());
        expect(result.current.visualStyle).toBe('CINEMATIC');

        act(() => {
            result.current.setFormat('documentary');
            result.current.setIdea('The hidden life of spiders');
            result.current.setVisualStyle('ANIME');
        });
        await act(async () => {
            await result.current.execute('user-1', 'proj-1');
        });

        expect(dispatchMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock.mock.calls[0]![0]).toMatchObject({
            formatId: 'documentary',
            idea: 'The hidden life of spiders',
            visualStyle: 'Anime / Manga',
        });
    });

    it('reset restores the default style', () => {
        const { result } = renderHook(() => useFormatPipeline());
        act(() => result.current.setVisualStyle('NOIR'));
        expect(result.current.visualStyle).toBe('NOIR');
        act(() => result.current.reset());
        expect(result.current.visualStyle).toBe('CINEMATIC');
    });
});
