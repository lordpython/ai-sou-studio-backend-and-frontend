import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IdeaView } from './IdeaView';

// Same passthrough pattern as StoryWorkspace.test.tsx, extended with
// motion.button (used by IdeaView genre chips) and useInView (used by BlurFade;
// jsdom lacks IntersectionObserver).
vi.mock('framer-motion', () => ({
    motion: {
        div: ({ children, className, initial, animate, exit, transition, layout, layoutId, variants, whileHover, whileTap, ...props }: any) => (
            <div className={className} {...props}>{children}</div>
        ),
        span: ({ children, className, initial, animate, exit, transition, layout, layoutId, variants, whileHover, whileTap, ...props }: any) => (
            <span className={className} {...props}>{children}</span>
        ),
        button: ({ children, className, initial, animate, exit, transition, layout, layoutId, variants, whileHover, whileTap, ...props }: any) => (
            <button className={className} {...props}>{children}</button>
        ),
    },
    AnimatePresence: ({ children }: any) => <>{children}</>,
    useInView: () => true,
    useReducedMotion: () => false,
}));

vi.mock('@/i18n/useLanguage', () => ({
    useLanguage: () => ({ t: (key: string) => key, isRTL: false }),
}));

describe('IdeaView pre-flight style selection', () => {
    it('submits topic, genre, and default CINEMATIC style', () => {
        const onGenerate = vi.fn();
        render(<IdeaView onGenerate={onGenerate} />);
        fireEvent.change(screen.getByPlaceholderText('story.placeholderStory'), {
            target: { value: 'A robot learns to paint' },
        });
        fireEvent.submit(screen.getByRole('button', { name: /story.beginStory/i }));
        expect(onGenerate).toHaveBeenCalledWith('A robot learns to paint', 'Drama', 'CINEMATIC');
    });

    it('submits the picked style', () => {
        const onGenerate = vi.fn();
        render(<IdeaView onGenerate={onGenerate} />);
        fireEvent.change(screen.getByPlaceholderText('story.placeholderStory'), {
            target: { value: 'A noir detective tale' },
        });
        fireEvent.click(screen.getByRole('button', { name: /film noir/i }));
        fireEvent.submit(screen.getByRole('button', { name: /story.beginStory/i }));
        expect(onGenerate).toHaveBeenCalledWith('A noir detective tale', 'Drama', 'NOIR');
    });
});
