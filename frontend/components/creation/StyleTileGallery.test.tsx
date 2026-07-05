import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { StyleTileGallery } from './StyleTileGallery';
import { VISUAL_STYLES } from '@/constants/visualStyles';

describe('StyleTileGallery', () => {
    it('renders one tile per visual style', () => {
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={() => {}} />);
        for (const style of Object.values(VISUAL_STYLES)) {
            expect(screen.getByText(style.name)).toBeInTheDocument();
        }
    });

    it('marks the selected tile pressed and fires onSelectStyle on click', () => {
        const onSelect = vi.fn();
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={onSelect} />);
        const anime = screen.getByRole('button', { name: /anime/i });
        expect(anime).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(anime);
        expect(onSelect).toHaveBeenCalledWith('ANIME');
        const cinematic = screen.getByRole('button', { name: /^cinematic$/i });
        expect(cinematic).toHaveAttribute('aria-pressed', 'true');
    });

    it('does not fire when disabled', () => {
        const onSelect = vi.fn();
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={onSelect} disabled />);
        fireEvent.click(screen.getByRole('button', { name: /anime/i }));
        expect(onSelect).not.toHaveBeenCalled();
    });
});
